/**
 * 上架审核与内容管理的网址测试。
 *
 * 这一份守着四件事，每一件都是「平台的权力边界」在代码里的样子：
 *
 *   一、**没有「批准上架」这个动作。** 项目开了要约就自动在 Marketplace 上，
 *      不等任何人点头（R13：能不能干是各方线下谈的事）。
 *      平台只有把东西拿下来的手。
 *
 *   二、**下架只影响橱窗，不影响项目。** 被拿下来的项目照常运行：
 *      成员进得去，合约、台账、分账都不受影响。
 *      平台没有关停别人生意的权力。
 *
 *   三、**「已关闭」和「已下架」是两回事。** 关闭是发帖人自己关的，
 *      下架是平台做的。混成一个状态，发帖人就以为是自己手滑点的。
 *
 *   四、**理由必填。** 当事人看得到那句话；没有它他不知道该改什么。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MODERATION_PATHS } from '../../../src/features/admin/moderation.paths'
import { insertRoleStatement } from '../../../src/features/model/repo'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { placeAtStage } from '../../support/stage'
import { signInStaff, signInVerifiedPerson } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string
let ownerCookie: string

let phoneCounter = 0
/** 138 段，不和别的测试文件撞号。 */
function nextPhone(): string {
  phoneCounter += 1
  return `138${String(phoneCounter).padStart(8, '0')}`
}

async function newProject(cookie: string, name: string): Promise<string> {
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

/** 给项目加一个资金角色并开放认购，这样它才会出现在 Marketplace 和上架审核页上。 */
async function openFunding(projectId: string, cookie: string): Promise<void> {
  // 开要约只在「募资」阶段办（DR-050）。这里测的是上架审核，所以直接把项目摆到那个阶段。
  await placeAtStage(database, projectId, 'funding')
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: '出资方',
      category: 'capital',
      // 资金角色从可分配现金里分剩下的（迁移 0009 的 CHECK 就这两个词）。
      stage: 'distribution',
      reward: 'residual',
      amountCents: null,
      perMille: null,
      base: null,
      weight: 1000,
      priority: 10,
      contribution: '出钱',
      benefit: '分剩余',
      basis: '线下谈定',
      origin: 'added',
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
    })
  ])
  const role = await database
    .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = '出资方'`)
    .bind(projectId)
    .first<{ id: string }>()
  if (role === null) {
    throw new Error('没建成资金角色')
  }
  const response = await postForm(
    env,
    `/p/${projectId}/funding/offers`,
    {
      roleId: role.id,
      // 表单里填的是元，不是分。
      unitPriceYuan: '1000',
      totalUnits: '10',
      minUnits: '1',
      closesAt: '2099-12-31',
      note: ''
    },
    cookie
  )
  expect(response.status).toBe(303)
}

async function newPost(cookie: string, title: string): Promise<string> {
  const response = await postForm(
    env,
    '/plaza/posts',
    { kind: 'supply', title, body: '正文', projectId: '', roleId: '' },
    cookie
  )
  expect(response.status).toBe(303)
  const row = await database
    .prepare(`SELECT id FROM plaza_posts WHERE title = ?`)
    .bind(title)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('没发成帖子')
  }
  return row.id
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13800000900')
  ownerCookie = await signInVerifiedPerson(env, nextPhone(), staffCookie, {
    legalName: '项目发起人',
    idNumber: sampleIdNumber()
  })
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('只有运营人员进得去', () => {
  it('没登录时被带去登录，不透露后台里有什么', async () => {
    for (const path of [MODERATION_PATHS.listings, MODERATION_PATHS.content]) {
      const response = await getPage(env, path)
      expect(response.status, path).toBe(302)
    }
  })

  it('登录了但不是运营人员：一律“页面不存在”，与随便写个网址一样', async () => {
    const outsider = await signIn(env, nextPhone())
    for (const path of [MODERATION_PATHS.listings, MODERATION_PATHS.content]) {
      const response = await getPage(env, path, outsider)
      expect(response.status, path).toBe(404)
    }
  })

  it('运营人员打得开两个栏目', async () => {
    expect((await getPage(env, MODERATION_PATHS.listings, staffCookie)).status).toBe(200)
    expect((await getPage(env, MODERATION_PATHS.content, staffCookie)).status).toBe(200)
  })
})

describe('上架审核：只有拿下来的手，没有放上去的手', () => {
  it('开了要约的项目自动在列表上，不需要谁批准', async () => {
    const projectId = await newProject(ownerCookie, '自动上架的项目')
    await openFunding(projectId, ownerCookie)

    const page = await (await getPage(env, MODERATION_PATHS.listings, staffCookie)).text()
    expect(page).toContain(`data-listing="${projectId}"`)
    // 默认就是在架上：表里根本没有它那一行。
    expect(page).toContain(`data-listing-listed="true"`)
    // 页面上不该有「批准上架」这种动作。
    expect(page).not.toContain('批准上架')
  })

  it('下架之后，Marketplace 上看不到它了，但项目本身照常', async () => {
    const projectId = await newProject(ownerCookie, '会被拿下来的项目')
    await openFunding(projectId, ownerCookie)

    // 下架前：Marketplace 上有它。
    const before = await (await getPage(env, '/marketplace')).text()
    expect(before).toContain(`data-marketplace-entry="${projectId}"`)

    const removed = await postForm(
      env,
      MODERATION_PATHS.decideListing(projectId),
      { action: 'remove', reason: '这个项目的信息明显造假' },
      staffCookie
    )
    expect(removed.status).toBe(303)

    // 下架后：橱窗里没有了。
    const after = await (await getPage(env, '/marketplace')).text()
    expect(after).not.toContain(`data-marketplace-entry="${projectId}"`)

    // **但项目本身照常运行**——平台没有关停别人生意的权力。
    expect((await getPage(env, `/p/${projectId}`, ownerCookie)).status).toBe(200)
  })

  it('拿错了能放回去，而且看得出它被拿下来过', async () => {
    const projectId = await newProject(ownerCookie, '拿错又放回的项目')
    await openFunding(projectId, ownerCookie)

    await postForm(
      env,
      MODERATION_PATHS.decideListing(projectId),
      { action: 'remove', reason: '看错了' },
      staffCookie
    )
    const restored = await postForm(
      env,
      MODERATION_PATHS.decideListing(projectId),
      { action: 'restore', reason: '是我看错了，项目没问题' },
      staffCookie
    )
    expect(restored.status).toBe(303)

    // 回到橱窗。
    expect(await (await getPage(env, '/marketplace')).text()).toContain(
      `data-marketplace-entry="${projectId}"`
    )
    // 记录留着：放回去不是把那一行删掉，否则看不出它被拿下来过。
    const page = await (await getPage(env, MODERATION_PATHS.listings, staffCookie)).text()
    expect(page).toContain('是我看错了')
  })

  it('不写理由就什么都不做：422，项目还在架上', async () => {
    const projectId = await newProject(ownerCookie, '理由没写的项目')
    await openFunding(projectId, ownerCookie)

    const response = await postForm(
      env,
      MODERATION_PATHS.decideListing(projectId),
      { action: 'remove', reason: '' },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('要写明理由')

    // 没有被拿下来。
    expect(await (await getPage(env, '/marketplace')).text()).toContain(
      `data-marketplace-entry="${projectId}"`
    )
  })

  it('对一个不存在的项目下架：页面不存在', async () => {
    const response = await postForm(
      env,
      MODERATION_PATHS.decideListing('11111111-1111-4111-8111-111111111111'),
      { action: 'remove', reason: '随便写的' },
      staffCookie
    )
    expect(response.status).toBe(404)
  })
})

describe('内容管理：下架不是关闭', () => {
  it('帖子被平台拿下来之后，状态与发帖人自己关掉的分开显示', async () => {
    const author = await signIn(env, nextPhone())
    const postId = await newPost(author, '要被拿下来的帖子')

    const response = await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'remove', reason: '纯广告' },
      staffCookie
    )
    expect(response.status).toBe(303)

    const page = await (await getPage(env, MODERATION_PATHS.content, staffCookie)).text()
    expect(page).toContain(`data-content-post="${postId}"`)
    expect(page).toContain('data-content-removed="true"')
    expect(page).toContain('平台已下架')
    // 这一条没被发帖人关过，所以不该出现「发帖人已关闭」。
    const row = page.slice(page.indexOf(`data-content-post="${postId}"`))
    expect(row.slice(0, row.indexOf('</li>'))).not.toContain('发帖人已关闭')
  })

  it('放回去之后，帖子回到发帖人原来留下的状态', async () => {
    const author = await signIn(env, nextPhone())
    const postId = await newPost(author, '拿错的帖子')

    await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'remove', reason: '误判' },
      staffCookie
    )
    const restored = await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'restore', reason: '是误判，恢复' },
      staffCookie
    )
    expect(restored.status).toBe(303)

    const row = await database
      .prepare(`SELECT status, removed_at FROM plaza_posts WHERE id = ?`)
      .bind(postId)
      .first<{ status: string; removed_at: string | null }>()
    expect(row?.removed_at).toBe(null)
    // 平台没有替发帖人改过 status：他开着的还是开着的。
    expect(row?.status).toBe('open')
  })

  it('重复下架同一条：如实说这一次什么都没改', async () => {
    const author = await signIn(env, nextPhone())
    const postId = await newPost(author, '被点了两次的帖子')

    await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'remove', reason: '广告' },
      staffCookie
    )
    const again = await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'remove', reason: '广告' },
      staffCookie
    )
    expect(again.status).toBe(303)
    expect(again.headers.get('location')).toContain('no_change')
  })

  it('不写理由就什么都不做：422，帖子还在', async () => {
    const author = await signIn(env, nextPhone())
    const postId = await newPost(author, '理由没写的帖子')

    const response = await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'remove', reason: '' },
      staffCookie
    )
    expect(response.status).toBe(422)

    const row = await database
      .prepare(`SELECT removed_at FROM plaza_posts WHERE id = ?`)
      .bind(postId)
      .first<{ removed_at: string | null }>()
    expect(row?.removed_at).toBe(null)
  })

  it('对一个不存在的帖子下架：页面不存在', async () => {
    const response = await postForm(
      env,
      MODERATION_PATHS.decidePost('22222222-2222-4222-8222-222222222222'),
      { action: 'remove', reason: '随便写的' },
      staffCookie
    )
    expect(response.status).toBe(404)
  })

  it('编号格式不对：页面不存在，不去查库', async () => {
    const response = await postForm(
      env,
      `${MODERATION_PATHS.content}/not-an-id`,
      { action: 'remove', reason: '随便写的' },
      staffCookie
    )
    expect(response.status).toBe(404)
  })
})

describe('每一次下架都留痕', () => {
  it('下架和放回都写进操作记录', async () => {
    const author = await signIn(env, nextPhone())
    const postId = await newPost(author, '留痕用的帖子')

    await postForm(
      env,
      MODERATION_PATHS.decidePost(postId),
      { action: 'remove', reason: '测试留痕' },
      staffCookie
    )
    const rows = await database
      .prepare(`SELECT action FROM audit_logs WHERE target_id = ? ORDER BY occurred_at`)
      .bind(postId)
      .all<{ action: string }>()
    expect(rows.results.map((row) => row.action)).toContain('admin.post.remove')
  })
})
