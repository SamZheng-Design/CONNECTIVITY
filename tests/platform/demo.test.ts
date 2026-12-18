/**
 * 演示标记的实测（migrations/0020_demo.sql，docs/PRE-SETTING.md 第 1.6 节）。
 *
 * 平台要对外演示，库里就得有人、有项目、有分账。这一份守的是：
 * 这些东西**从建出来的那一刻起**就带着演示标记，而且摘不掉。
 *
 *   一、源头只有一个：演示手机号的名单。名单上的号码注册出来的账户，
 *      它建的主体是演示主体；演示主体发起的项目是演示项目。
 *   二、标记由插入语句算出来，数据库负责核对。绕过业务代码硬插一条标记对不上的，
 *      数据库不收——所以新写一条插入路径而漏算标记，结果是报错，不是悄悄混进真实数据。
 *   三、标记定下来就不能改，两个方向都不行。
 *   四、打标不能把正常的写入弄坏：演示账户添加企业、发起项目，照常成功。
 *   五、页面上看得见：项目卡片、广场帖子、公开名片都带着 Demo。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sampleIdNumber } from '../../src/features/verification/samples'
import { createMigratedDatabase } from '../support/database'
import type { TestDatabase } from '../support/database'
import { getPage, postForm, signIn } from '../support/session'
import type { TestEnv } from '../support/session'
import { addCompanyAndSwitch, signInStaff, signInVerifiedPerson } from '../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string

const NOW = '2026-12-18T04:00:00.000Z'

/** 演示标记在页面上的写法。页脚另有一个 data-demo-notice，不能只查前缀。 */
const DEMO_TAG = 'data-demo="tag"'

/** 把一个手机号登记成演示号码。 */
async function registerDemoPhone(phone: string): Promise<void> {
  await database
    .prepare('INSERT INTO demo_phones (phone, note, created_at) VALUES (?, ?, ?)')
    .bind(phone, '测试用的演示号码', NOW)
    .run()
}

/** 这个手机号名下的个人主体。 */
async function personOf(phone: string): Promise<{ id: string; is_demo: number }> {
  const row = await database
    .prepare(
      `SELECT s.id AS id, s.is_demo AS is_demo FROM subjects AS s
         JOIN accounts AS a ON a.id = s.owner_account_id
        WHERE a.phone = ? AND s.kind = 'person'`
    )
    .bind(phone)
    .first<{ id: string; is_demo: number }>()
  if (row === null) {
    throw new Error(`找不到 ${phone} 的个人主体`)
  }
  return row
}

async function demoFlagOf(table: 'subjects' | 'projects', id: string): Promise<number | undefined> {
  const row = await database
    .prepare(`SELECT is_demo FROM ${table} WHERE id = ?`)
    .bind(id)
    .first<{ is_demo: number }>()
  return row?.is_demo
}

/** 注册并实名一个人。发起项目要求已实名。 */
async function verifiedPerson(phone: string, legalName: string): Promise<string> {
  return await signInVerifiedPerson(env, phone, staffCookie, { legalName, idNumber: sampleIdNumber() })
}

/** 建一个项目并公开。返回项目编号。 */
async function publicProject(cookie: string, name: string): Promise<string> {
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
  expect((await postForm(env, `/p/${id}/publish`, { visibility: 'public' }, cookie)).status).toBe(303)
  return id
}

/** 页面上某个标记开头的那一块，到它结束为止。 */
function blockOf(page: string, marker: string, end: string): string {
  const start = page.indexOf(marker)
  if (start === -1) {
    throw new Error(`页面上找不到 ${marker}`)
  }
  return page.slice(start, page.indexOf(end, start))
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000071')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('演示手机号的名单', () => {
  it('登记了就拿不掉，号码也改不了：拿掉只会让它之后建的东西混进真实数据', async () => {
    await registerDemoPhone('13700000001')
    await expect(
      database.prepare("DELETE FROM demo_phones WHERE phone = '13700000001'").run()
    ).rejects.toThrow(/never removed/)
    await expect(
      database.prepare("UPDATE demo_phones SET phone = '13700000002' WHERE phone = '13700000001'").run()
    ).rejects.toThrow(/cannot be changed/)
    // 备注可以改：它只是写给维护的人看的。
    await database.prepare("UPDATE demo_phones SET note = '改个备注' WHERE phone = '13700000001'").run()
  })

  it('号码必须是 11 位', async () => {
    await expect(
      database
        .prepare("INSERT INTO demo_phones (phone, note, created_at) VALUES ('123', '', ?)")
        .bind(NOW)
        .run()
    ).rejects.toThrow(/CHECK/)
  })
})

describe('标记从源头自己传下去', () => {
  it('演示号码注册出来的人是演示主体；普通号码的不是', async () => {
    await registerDemoPhone('13700000011')
    await signIn(env, '13700000011')
    await signIn(env, '13700000012')

    expect((await personOf('13700000011')).is_demo).toBe(1)
    expect((await personOf('13700000012')).is_demo).toBe(0)
  })

  it('演示账户添加的企业也是演示主体，而且添加照常成功', async () => {
    await registerDemoPhone('13700000021')
    const cookie = await signIn(env, '13700000021')
    // 走真实的添加企业。业务代码靠「这条插入改了几行」判断成没成：
    // 第一版让触发器在插入之后补标记，一条插入报告改了两行，这里就被误判成「重复」。
    // 现在标记由插入语句自己算，这一条守着它不再回退。
    const companyId = await addCompanyAndSwitch(env, '13700000021', cookie, '演示测试企业')
    expect(await demoFlagOf('subjects', companyId)).toBe(1)

    const plain = await signIn(env, '13700000022')
    const realCompany = await addCompanyAndSwitch(env, '13700000022', plain, '真实测试企业')
    expect(await demoFlagOf('subjects', realCompany)).toBe(0)
  })

  it('演示主体发起的项目是演示项目；普通人发起的不是', async () => {
    await registerDemoPhone('13700000031')
    const demoCookie = await verifiedPerson('13700000031', '演示发起人')
    const realCookie = await verifiedPerson('13700000032', '真实发起人')

    const demoProject = await publicProject(demoCookie, '演示出来的项目')
    const realProject = await publicProject(realCookie, '真实发生的项目')

    expect(await demoFlagOf('projects', demoProject)).toBe(1)
    expect(await demoFlagOf('projects', realProject)).toBe(0)
  })

  it('先注册、后登记不算数：标记是在主体建出来的那一刻打的，不会回头去改', async () => {
    await signIn(env, '13700000041')
    await registerDemoPhone('13700000041')
    expect((await personOf('13700000041')).is_demo).toBe(0)
  })
})

describe('数据库核对标记：对不上的不收', () => {
  const insertSubject = (id: string, accountId: string, isDemo: number): Promise<D1Result> =>
    database
      .prepare(
        `INSERT INTO subjects
           (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at, is_demo)
         VALUES (?, 'company', ?, 'registered', NULL, ?, ?, ?, ?)`
      )
      .bind(id, `硬插的企业 ${id}`, accountId, NOW, NOW, isDemo)
      .run()

  const accountIdOf = async (phone: string): Promise<string> => {
    const row = await database.prepare('SELECT id FROM accounts WHERE phone = ?').bind(phone).first<{
      id: string
    }>()
    return row?.id ?? ''
  }

  it('演示账户名下硬插一个「真实」主体：不收', async () => {
    await registerDemoPhone('13700000101')
    await signIn(env, '13700000101')
    const accountId = await accountIdOf('13700000101')
    await expect(insertSubject('forged-real', accountId, 0)).rejects.toThrow(/demo exactly when/)
    // 标记对得上的照常收。
    await insertSubject('honest-demo', accountId, 1)
  })

  it('普通账户名下硬插一个「演示」主体：不收', async () => {
    await signIn(env, '13700000102')
    const accountId = await accountIdOf('13700000102')
    await expect(insertSubject('forged-demo', accountId, 1)).rejects.toThrow(/demo exactly when/)
    await insertSubject('honest-real', accountId, 0)
  })

  it('项目的标记和发起方对不上：不收', async () => {
    await registerDemoPhone('13700000103')
    await signIn(env, '13700000103')
    const demoPerson = await personOf('13700000103')
    const accountId = await accountIdOf('13700000103')
    const insertProject = (id: string, isDemo: number): Promise<D1Result> =>
      database
        .prepare(
          `INSERT INTO projects
             (id, code, name, summary, background, initiator_subject_id, stage, visibility,
              created_by_account_id, created_at, updated_at, is_demo)
           VALUES (?, ?, '硬插的项目', '', '', ?, 'draft', 'invite_only', ?, ?, ?, ?)`
        )
        .bind(id, `P-${id}`, demoPerson.id, accountId, NOW, NOW, isDemo)
        .run()
    await expect(insertProject('FORGED1', 0)).rejects.toThrow(/demo exactly when/)
    await insertProject('HONEST1', 1)
  })
})

describe('标记定下来就不能改', () => {
  it('演示主体改不回真实的', async () => {
    await registerDemoPhone('13700000051')
    await signIn(env, '13700000051')
    const person = await personOf('13700000051')
    await expect(
      database.prepare('UPDATE subjects SET is_demo = 0 WHERE id = ?').bind(person.id).run()
    ).rejects.toThrow(/is final/)
    // 别的列照常能改：标记不该把主体冻住。
    await database.prepare("UPDATE subjects SET name = '改了称呼' WHERE id = ?").bind(person.id).run()
  })

  it('演示项目改不回真实的', async () => {
    await registerDemoPhone('13700000061')
    const cookie = await verifiedPerson('13700000061', '另一位演示发起人')
    const projectId = await publicProject(cookie, '摘不掉标记的项目')
    await expect(
      database.prepare('UPDATE projects SET is_demo = 0 WHERE id = ?').bind(projectId).run()
    ).rejects.toThrow(/is final/)
  })

  it('真实的也改不成演示的：那等于把一笔真实的分账从累计里抹掉', async () => {
    const cookie = await verifiedPerson('13700000062', '真实的发起人')
    const person = await personOf('13700000062')
    const projectId = await publicProject(cookie, '真实的项目')
    await expect(
      database.prepare('UPDATE subjects SET is_demo = 1 WHERE id = ?').bind(person.id).run()
    ).rejects.toThrow(/is final/)
    await expect(
      database.prepare('UPDATE projects SET is_demo = 1 WHERE id = ?').bind(projectId).run()
    ).rejects.toThrow(/is final/)
  })
})

describe('页面上看得见', () => {
  it('首页的项目流：演示项目的卡片带 Demo，真实项目的不带', async () => {
    await registerDemoPhone('13700000071')
    const demoCookie = await verifiedPerson('13700000071', '首页演示发起人')
    const realCookie = await verifiedPerson('13700000072', '首页真实发起人')
    const demoProject = await publicProject(demoCookie, '首页上的演示项目')
    const realProject = await publicProject(realCookie, '首页上的真实项目')

    const page = await (await getPage(env, '/')).text()
    expect(blockOf(page, `data-project-card="${demoProject}"`, '</article>')).toContain(DEMO_TAG)
    expect(blockOf(page, `data-project-card="${realProject}"`, '</article>')).not.toContain(DEMO_TAG)

    // 项目页自己也带着。
    expect(await (await getPage(env, `/p/${demoProject}`, demoCookie)).text()).toContain(DEMO_TAG)
    expect(await (await getPage(env, `/p/${realProject}`, realCookie)).text()).not.toContain(DEMO_TAG)
  })

  it('广场和首页的最新供需：演示主体发的帖子带 Demo，别人发的不带', async () => {
    await registerDemoPhone('13700000081')
    const demoCookie = await signIn(env, '13700000081')
    const realCookie = await signIn(env, '13700000082')
    const send = (cookie: string, title: string): Promise<Response> =>
      postForm(env, '/plaza/posts', { kind: 'supply', title, body: '', projectId: '', roleId: '' }, cookie)
    expect((await send(demoCookie, '演示出来的一块空地')).status).toBe(303)
    expect((await send(realCookie, '真实存在的一块空地')).status).toBe(303)

    const idOf = async (title: string): Promise<string> => {
      const row = await database
        .prepare('SELECT id FROM plaza_posts WHERE title = ?')
        .bind(title)
        .first<{ id: string }>()
      return row?.id ?? ''
    }
    const demoPost = await idOf('演示出来的一块空地')
    const realPost = await idOf('真实存在的一块空地')

    const plaza = await (await getPage(env, '/plaza')).text()
    expect(blockOf(plaza, `data-post="${demoPost}"`, '</article>')).toContain(DEMO_TAG)
    expect(blockOf(plaza, `data-post="${realPost}"`, '</article>')).not.toContain(DEMO_TAG)

    const home = await (await getPage(env, '/')).text()
    expect(blockOf(home, `data-home-post="${demoPost}"`, '</li>')).toContain(DEMO_TAG)
    expect(blockOf(home, `data-home-post="${realPost}"`, '</li>')).not.toContain(DEMO_TAG)
  })

  it('公开名片：演示主体的名片带 Demo', async () => {
    await registerDemoPhone('13700000091')
    await signIn(env, '13700000091')
    await signIn(env, '13700000092')
    const demoPerson = await personOf('13700000091')
    const realPerson = await personOf('13700000092')

    expect(await (await getPage(env, `/u/${demoPerson.id}`)).text()).toContain(DEMO_TAG)
    expect(await (await getPage(env, `/u/${realPerson.id}`)).text()).not.toContain(DEMO_TAG)
  })
})
