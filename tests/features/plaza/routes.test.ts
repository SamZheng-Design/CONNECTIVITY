/**
 * 广场的网址测试。
 *
 * 这一份守着五件事：
 *
 *   一、**浏览不拦任何人。** 项目页只对项目里的人开放（R12），
 *      Marketplace 只列在募资的项目。广场是还没进来的人唯一看得见的地方——
 *      拦住它，路过的人连「这里有没有人」都不知道。
 *
 *   二、**发帖要登录。** 看帖不用，发帖要——得知道是谁发的。
 *
 *   三、**只能关联公开项目。** 仅邀请的项目连存在都不该让外人知道，
 *      发帖人自己是成员也不行：一发帖它就泄露给整个广场了。
 *
 *   四、**帖子删不掉，只能关闭。** 别人可能是看了它才找上你的。
 *
 *   五、**J8：帖子通向角色。** 这是广场存在的理由。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement } from '../../../src/features/model/repo'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff, signInVerifiedPerson } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string

let phoneCounter = 0
/** 每个测试用户一个号码。135 段，不和别的测试文件撞号。 */
function nextPhone(): string {
  phoneCounter += 1
  return `135${String(phoneCounter).padStart(8, '0')}`
}

type Person = { cookie: string; subjectId: string }

async function subjectIdOf(phone: string): Promise<string> {
  const row = await database
    .prepare(
      `SELECT s.id AS id FROM subjects AS s
         JOIN accounts AS a ON a.id = s.owner_account_id
        WHERE a.phone = ? AND s.kind = 'person'`
    )
    .bind(phone)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这个人的主体')
  }
  return row.id
}

/** 只注册、没实名的人。发帖只要这一级。 */
async function registeredPerson(): Promise<Person> {
  const phone = nextPhone()
  const cookie = await signIn(env, phone)
  return { cookie, subjectId: await subjectIdOf(phone) }
}

/** 已实名的人。发起项目要这一级。 */
async function verifiedPerson(legalName: string): Promise<Person> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
  return { cookie, subjectId: await subjectIdOf(phone) }
}

async function newProject(
  cookie: string,
  name: string,
  visibility: 'public' | 'invite_only' = 'public'
): Promise<string> {
  const response = await postForm(
    env,
    '/projects/new',
    { name, summary: `${name} 的一句话简介`, background: '' },
    cookie
  )
  expect(response.status).toBe(303)
  const id = /^\/p\/([^/?]+)/.exec(response.headers.get('location') ?? '')?.[1]
  if (id === undefined) {
    throw new Error('建项目之后没有跳到项目页')
  }
  expect((await postForm(env, `/p/${id}/publish`, { visibility }, cookie)).status).toBe(303)
  return id
}

async function addRole(projectId: string, name: string): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name,
      category: 'resource',
      stage: 'cost',
      reward: 'fixed',
      amountCents: 100000,
      perMille: null,
      base: null,
      weight: null,
      priority: 10,
      contribution: '线下谈定',
      benefit: '按约定拿',
      basis: '线下谈定的条款',
      origin: 'added',
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
    })
  ])
  const row = await database
    .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
    .bind(projectId, name)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error(`没有建成角色：${name}`)
  }
  return row.id
}

async function post(
  cookie: string | undefined,
  input: { kind?: string; title?: string; body?: string; projectId?: string; roleId?: string }
): Promise<Response> {
  return await postForm(
    env,
    '/plaza/posts',
    {
      kind: input.kind ?? 'supply',
      title: input.title ?? '城西有一块空地',
      body: input.body ?? '',
      projectId: input.projectId ?? '',
      roleId: input.roleId ?? ''
    },
    cookie
  )
}

/** 刚发的那一条的编号。 */
async function latestPostId(): Promise<string> {
  const row = await database
    .prepare(`SELECT id FROM plaza_posts ORDER BY created_at DESC, rowid DESC LIMIT 1`)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('广场上一条帖子都没有')
  }
  return row.id
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000061')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('浏览不拦任何人，发帖要登录', () => {
  it('没登录也打得开广场', async () => {
    const response = await getPage(env, '/plaza')
    expect(response.status).toBe(200)
    // 拦住浏览的话，路过的人连「这里有没有人」都看不到，广场就立不起来。
    expect(await response.text()).toContain('谁手上有什么')
  })

  it('没登录时给一句说明，而不是一个发帖表单', async () => {
    const page = await (await getPage(env, '/plaza')).text()
    expect(page).toContain('发帖要先登录')
    expect(page).not.toContain('data-post-form="true"')
  })

  it('没登录就发帖，被带去登录', async () => {
    const response = await post(undefined, { title: '偷偷发一条' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('/login')
  })

  it('只注册、没实名也能发帖——实名要等发起项目那几步', async () => {
    const person = await registeredPerson()
    const response = await post(person.cookie, { title: '我有一间闲置门面' })
    expect(response.status).toBe(303)

    const page = await (await getPage(env, '/plaza')).text()
    expect(page).toContain('我有一间闲置门面')
  })
})

describe('发帖、关帖', () => {
  it('发出来的帖子带着类型、发帖人和正文', async () => {
    const person = await registeredPerson()
    expect(
      (
        await post(person.cookie, {
          kind: 'demand',
          title: '想在城南开一家球馆，缺场地',
          body: '预算有限，希望找能长租的。'
        })
      ).status
    ).toBe(303)

    const page = await (await getPage(env, '/plaza')).text()
    expect(page).toContain('想在城南开一家球馆')
    expect(page).toContain('data-post-kind="demand"')
    expect(page).toContain('预算有限')
  })

  it('标题空着发不出去', async () => {
    const person = await registeredPerson()
    const response = await post(person.cookie, { title: '   ' })
    expect(response.status).toBe(303)
    // 说的是「标题不对」，不是「没找到这个帖子」——帖子还没发出去（DR-050）。
    expect(response.headers.get('location')).toContain('post_bad_title')
    const page = await (await getPage(env, response.headers.get('location') ?? '', person.cookie)).text()
    expect(page).toContain('帖子没发出去：标题不对。')
    expect(page).not.toContain('没找到这个帖子')
  })

  it('标题超过 60 个字发不出去，说的是标题不对', async () => {
    const person = await registeredPerson()
    const before = await database
      .prepare('SELECT COUNT(*) AS total FROM plaza_posts')
      .first<{ total: number }>()
    const response = await post(person.cookie, { title: '长'.repeat(61) })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_bad_title')
    const after = await database
      .prepare('SELECT COUNT(*) AS total FROM plaza_posts')
      .first<{ total: number }>()
    expect(after?.total).toBe(before?.total)
  })

  it('正文超过 2000 字发不出去，说的是正文太长', async () => {
    const person = await registeredPerson()
    const response = await post(person.cookie, { title: '正文太长的帖子', body: '字'.repeat(2001) })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_bad_body')
    const page = await (await getPage(env, response.headers.get('location') ?? '', person.cookie)).text()
    expect(page).toContain('帖子没发出去：正文太长了。')
  })

  it('类型不在那三种里，发不出去', async () => {
    const person = await registeredPerson()
    const response = await post(person.cookie, { kind: 'whatever', title: '乱填类型' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_bad_kind')
    const page = await (await getPage(env, response.headers.get('location') ?? '', person.cookie)).text()
    expect(page).toContain('帖子没发出去：没选是哪一类。')
  })

  it('自己能关掉自己的帖子，关掉之后内容还在', async () => {
    const person = await registeredPerson()
    expect((await post(person.cookie, { title: '谈成就关掉' })).status).toBe(303)
    const postId = await latestPostId()

    const response = await postForm(env, '/plaza/close', { postId }, person.cookie)
    expect(response.status).toBe(303)

    const page = await (await getPage(env, '/plaza')).text()
    expect(page).toContain('data-plaza-closed="true"')
    // 关掉只是不再找人：别人可能是看了它才找上你的，那条线索不该断。
    expect(page).toContain('谈成就关掉')
  })

  it('别人的帖子关不掉', async () => {
    const owner = await registeredPerson()
    const other = await registeredPerson()
    expect((await post(owner.cookie, { title: '别人关不掉这条' })).status).toBe(303)
    const postId = await latestPostId()

    const response = await postForm(env, '/plaza/close', { postId }, other.cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_not_allowed')

    const row = await database
      .prepare(`SELECT status FROM plaza_posts WHERE id = ?`)
      .bind(postId)
      .first<{ status: string }>()
    expect(row?.status).toBe('open')
  })

  it('帖子删不掉，数据库那一层也拦着', async () => {
    const person = await registeredPerson()
    expect((await post(person.cookie, { title: '删不掉' })).status).toBe(303)
    const postId = await latestPostId()

    await expect(database.prepare(`DELETE FROM plaza_posts WHERE id = ?`).bind(postId).run()).rejects.toThrow(
      /cannot be deleted/i
    )
  })
})

describe('J8：帖子通向项目里的那一个角色', () => {
  it('关联公开项目的角色，帖子上给出一条明路', async () => {
    const owner = await verifiedPerson('发起人')
    const projectId = await newProject(owner.cookie, '城南球馆')
    const roleId = await addRole(projectId, '房东')

    const person = await registeredPerson()
    expect((await post(person.cookie, { title: '我这块地可以做球馆', projectId, roleId })).status).toBe(303)

    const postId = await latestPostId()
    const page = await (await getPage(env, `/plaza/${postId}`)).text()
    // 一个帖子不只是「我有块地」，而是「我这块地可以去承担那个项目的房东」。
    expect(page).toContain('城南球馆')
    expect(page).toContain('房东')
    expect(page).toContain(`/p/${projectId}/roles`)
  })

  it('仅邀请的项目关联不了——发帖人自己是发起方也不行', async () => {
    const owner = await verifiedPerson('私密项目发起人')
    const projectId = await newProject(owner.cookie, '不公开的项目', 'invite_only')
    const roleId = await addRole(projectId, '房东')

    // 发帖的就是发起方本人。他一发帖，项目就泄露给整个广场了（R12）。
    const response = await post(owner.cookie, { title: '想拉人进我的私密项目', projectId, roleId })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_role_not_public')

    const count = await database
      .prepare(`SELECT COUNT(*) AS n FROM plaza_posts WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(count?.n).toBe(0)
  })

  it('角色不属于那个项目，关联不了', async () => {
    const owner = await verifiedPerson('两个项目的发起人')
    const one = await newProject(owner.cookie, '第一个项目')
    const two = await newProject(owner.cookie, '第二个项目')
    const roleOfTwo = await addRole(two, '第二个项目的房东')

    const person = await registeredPerson()
    const response = await post(person.cookie, {
      title: '张冠李戴',
      projectId: one,
      roleId: roleOfTwo
    })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_role_not_public')
  })

  it('不关联任何项目的帖子也合法——那才是大多数', async () => {
    const person = await registeredPerson()
    expect((await post(person.cookie, { title: '手上有一笔闲钱，看看有什么机会' })).status).toBe(303)

    const postId = await latestPostId()
    const page = await (await getPage(env, `/plaza/${postId}`)).text()
    expect(page).toContain('手上有一笔闲钱')
    expect(page).not.toContain('data-post-target="true"')
  })

  it('不存在的帖子是「页面不存在」', async () => {
    const response = await getPage(env, '/plaza/00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(404)
  })
})

describe('版面上的几处分寸', () => {
  it('长正文在列表里截断，在详情页给全文', async () => {
    const person = await registeredPerson()
    const long = '这块地的情况比较复杂，'.repeat(30)
    expect((await post(person.cookie, { title: '很长的一条', body: long })).status).toBe(303)
    const postId = await latestPostId()

    // 列表里截断：一条帖子霸占整屏，后面的就没人看了。
    const list = await (await getPage(env, '/plaza')).text()
    expect(list).toContain('…')
    expect(list).not.toContain(long)

    // 详情页给全文：点进来就是为了看全的。
    const detail = await (await getPage(env, `/plaza/${postId}`)).text()
    expect(detail).toContain(long)
  })

  it('发完帖跳回来，页面上有一条「发出去了」的提示', async () => {
    const person = await registeredPerson()
    const response = await post(person.cookie, { title: '看提示' })
    const location = response.headers.get('location') ?? ''
    expect(location).toContain('notice=posted')

    const page = await (await getPage(env, location, person.cookie)).text()
    expect(page).toContain('帖子发出去了')
  })

  it('只关联项目、不指定角色，链接落在项目页而不是角色页', async () => {
    const owner = await verifiedPerson('只关联项目的发起人')
    const projectId = await newProject(owner.cookie, '整个项目都有兴趣')

    const person = await registeredPerson()
    expect((await post(person.cookie, { title: '这个项目我想参与', projectId })).status).toBe(303)
    const postId = await latestPostId()

    const page = await (await getPage(env, `/plaza/${postId}`)).text()
    // 没指定角色就不知道该打开哪一项，落到项目页让他自己看。
    expect(page).toContain(`/p/${projectId}`)
    expect(page).not.toContain(`/p/${projectId}/roles`)
  })

  it('别人的帖子上没有「关掉它」的按钮', async () => {
    const owner = await registeredPerson()
    const other = await registeredPerson()
    expect((await post(owner.cookie, { title: '只有我能关' })).status).toBe(303)

    const mine = await (await getPage(env, '/plaza', owner.cookie)).text()
    expect(mine).toContain('谈成了，关掉它')

    const theirs = await (await getPage(env, '/plaza', other.cookie)).text()
    expect(theirs).not.toContain('谈成了，关掉它')
  })

  it('关帖时编号格式不对，当成「没找到」', async () => {
    const person = await registeredPerson()
    const response = await postForm(env, '/plaza/close', { postId: 'not-an-id' }, person.cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_not_found')
  })

  it('关一个不存在的帖子（编号合法），也当成「没找到」', async () => {
    const person = await registeredPerson()
    const response = await postForm(
      env,
      '/plaza/close',
      { postId: '00000000-0000-4000-8000-000000000000' },
      person.cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_not_found')
  })

  it('关联的项目编号格式不对，发不出去', async () => {
    const person = await registeredPerson()
    const response = await post(person.cookie, { title: '编号乱填', projectId: 'not-an-id' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('post_role_not_public')
  })

  it('没登录时关帖，被带去登录', async () => {
    const response = await postForm(env, '/plaza/close', { postId: 'whatever' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('/login')
  })
})
