/**
 * 项目页 · 生意的网址测试：从应用入口发真实请求，走真实的登录与认证流程。
 *
 * 这一份守着三件事：
 *   一、空项目进来给两个口子：套用已有模型、自己从零搭。建项目那一步推迟的选择落在这里。
 *   二、套用是复制：抄完之后项目自己有了参数和角色，而且留下了操作记录和项目动态。
 *   三、看得到和改得了是两件事：项目里的人看得到这门生意怎么算，只有发起方改得了（R13）；
 *      只看得到摘要的人连这一页都打不开（R12）。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addParameter,
  addRole,
  createBusinessUnit,
  createDraft,
  createSbu,
  createSector,
  publishDraft
} from '../../../src/features/library'
import {
  addParameter as addProjectParameter,
  addQuantity,
  addRole as addRoleToProject,
  getModel,
  setParameterAmount,
  setQuantity
} from '../../../src/features/model'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff, signInVerifiedPerson, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staff: Viewer
let staffCookie: string
let templateVersionId: string
/** 一版没发布的草稿。用来验证草稿套不进项目。 */
let draftVersionId: string

let tick = 0
function operation(): Operation {
  tick += 1
  return { requestId: `model-route-req-${tick}`, now: new Date(Date.UTC(2026, 11, 18, 0, tick, 0)) }
}

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `138${String(phoneCounter).padStart(8, '0')}`
}

/** 注册、登录、并走完个人实名。发起项目要求“已实名”。 */
async function verifiedPerson(): Promise<{ cookie: string; viewer: Viewer }> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName: '测试用户',
    idNumber: sampleIdNumber()
  })
  return { cookie, viewer: await viewerFor(env, cookie) }
}

/** 经由真实网址建一个空项目，返回项目编号。 */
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
  return id
}

/** 建一个项目并公开发布。 */
async function publishedProject(cookie: string, name: string): Promise<string> {
  const projectId = await newProject(cookie, name)
  const response = await postForm(env, `/p/${projectId}/publish`, { visibility: 'public' }, cookie)
  expect(response.status).toBe(303)
  return projectId
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13600000003')
  staff = await viewerFor(env, staffCookie)

  const sector = await createSector(
    database,
    staff,
    { slug: 'entertainment', name: '文体娱乐', summary: '一句话', position: 0 },
    operation()
  )
  const sectorId = sector.status === 'done' ? sector.id : ''
  const bu = await createBusinessUnit(
    database,
    staff,
    { sectorId, slug: 'tennis', name: '网球', summary: '一句话', position: 0 },
    operation()
  )
  const buId = bu.status === 'done' ? bu.id : ''
  const sbu = await createSbu(
    database,
    staff,
    { buId, slug: 'indoor', name: '自建室内中心', summary: '一句话', position: 0 },
    operation()
  )
  const sbuId = sbu.status === 'done' ? sbu.id : ''

  const draft = await createDraft(
    database,
    staff,
    { sbuId, summary: '标准版', note: '', settlementMode: 'recurring' },
    operation()
  )
  templateVersionId = draft.status === 'done' ? draft.id : ''
  await addRole(
    database,
    staff,
    templateVersionId,
    {
      name: '房东',
      category: 'resource',
      reward: 'fixed',
      stage: 'cost',
      priority: 10,
      basis: '每月固定 129,600 元',
      contribution: '提供场地',
      benefit: '每月收租',
      position: 0
    },
    operation()
  )
  await addParameter(
    database,
    staff,
    templateVersionId,
    {
      label: '月租金',
      kind: 'money',
      amountCents: 12_960_000,
      valueText: null,
      unit: '元 / 月',
      source: 'fact',
      driver: 'area',
      position: 0
    },
    operation()
  )
  await publishDraft(database, staff, templateVersionId, operation())

  // 另起一版草稿，一直不发布。
  const second = await createDraft(
    database,
    staff,
    { sbuId, summary: '还没发布的一版', note: '', settlementMode: 'recurring' },
    operation()
  )
  draftVersionId = second.status === 'done' ? second.id : ''
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('GET /p/:projectId/model 空项目', () => {
  it('发起方进来看到两个口子：套用已有模型，或者自己从零搭', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '刚建的空项目')
    const response = await getPage(env, `/p/${projectId}/model`, cookie)
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('套用一个已有的模型')
    expect(page).toContain('自己从零搭')
    // 这正是建项目那一步推迟下来的选择，所以这里必须能选到具体哪一版。
    expect(page).toContain('文体娱乐 / 网球 / 自建室内中心 v1')
  })

  it('不是发起方的成员看得到这一页，但看到的是说明，不是两个口子', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '成员看得到')
    const invite = await postForm(env, `/p/${projectId}/invites`, { note: '给场地方' }, ownerCookie)
    expect(invite.status).toBe(303)

    const { cookie: memberCookie } = await verifiedPerson()
    const row = await database
      .prepare(`SELECT code FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ code: string }>()
    const joined = await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, memberCookie)
    expect(joined.status).toBe(303)

    const response = await getPage(env, `/p/${projectId}/model`, memberCookie)
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('发起方会把线下谈定的结果录进来')
    expect(page).not.toContain('抄一份进这个项目')
  })

  it('只看得到摘要的路人打不开这一页：这是项目内部的内容', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '路人看不到生意')
    const { cookie: strangerCookie } = await verifiedPerson()

    // 摘要看得到。
    expect((await getPage(env, `/p/${projectId}`, strangerCookie)).status).toBe(200)
    // 这门生意怎么算，看不到。
    expect((await getPage(env, `/p/${projectId}/model`, strangerCookie)).status).toBe(404)
  })

  it('草稿项目别人一律“页面不存在”，连这一页的存在都不透露', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await newProject(ownerCookie, '别人看不到的草稿')
    const { cookie: strangerCookie } = await verifiedPerson()
    expect((await getPage(env, `/p/${projectId}/model`, strangerCookie)).status).toBe(404)
    expect((await getPage(env, `/p/${projectId}/model`)).status).toBe(404)
  })

  it('项目不存在时也是“页面不存在”', async () => {
    const { cookie } = await verifiedPerson()
    expect((await getPage(env, '/p/00000000-0000-4000-8000-000000000000/model', cookie)).status).toBe(404)
  })
})

describe('POST /p/:projectId/model/apply 套用一个模型', () => {
  it('抄一份进来之后，项目自己有了参数和角色', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '抄一份进来')
    const response = await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('applied')

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('月租金')
    expect(page).toContain('房东')
    // 抄过来的标着出处。
    expect(page).toContain('沿用模型')
    // 两本账分开摆，不混成一张表。
    expect(page).toContain('经营账')
    expect(page).toContain('参与账')
  })

  it('套用会留下操作记录和项目动态：这是一次写入，不是只读', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '套用要留痕')
    expect((await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)).status).toBe(
      303
    )

    const audit = await database
      .prepare(`SELECT action FROM audit_logs WHERE target_id = ? AND action = 'project.model.apply'`)
      .bind(projectId)
      .all<{ action: string }>()
    expect(audit.results).toHaveLength(1)

    const events = await database
      .prepare(`SELECT kind FROM project_events WHERE project_id = ? AND kind = 'project.model.applied'`)
      .bind(projectId)
      .all<{ kind: string }>()
    expect(events.results).toHaveLength(1)
  })

  it('已经有内容的项目不给再套一次，免得悄悄盖掉填了一半的东西', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '不给套第二次')
    expect((await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)).status).toBe(
      303
    )

    const again = await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('套用模型只能在空项目上做一次')
  })

  it('套不了草稿：只能依据已发布的版本', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '草稿套不进来')
    const response = await postForm(
      env,
      `/p/${projectId}/model/apply`,
      { templateVersionId: draftVersionId },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只能套用已发布的版本')
  })

  it('没选版本时原页重显，写明要选一个', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '没选版本')
    const response = await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId: '' }, cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择一个版本。')
  })

  it('不是发起方的人套不了：条款由发起方录入（R13）', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '成员改不了模型')
    const invite = await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)
    expect(invite.status).toBe(303)
    const row = await database
      .prepare(`SELECT code FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ code: string }>()

    const { cookie: memberCookie } = await verifiedPerson()
    expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, memberCookie)).status).toBe(
      303
    )

    const response = await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, memberCookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你改不了这个项目的模型')
  })

  it('没登录的人被带去登录，不会写进任何东西', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '没登录套不了')
    const response = await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId })
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('/login')

    const count = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_parameters WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(count?.n).toBe(0)
  })

  it('项目不存在时是“页面不存在”，不是“你不能做这件事”', async () => {
    const { cookie } = await verifiedPerson()
    const response = await postForm(
      env,
      '/p/00000000-0000-4000-8000-000000000000/model/apply',
      { templateVersionId },
      cookie
    )
    expect(response.status).toBe(404)
  })
})

describe('GET /p/:projectId/model 套用之后', () => {
  it('同一份经营账上，收入、成本、净利润、可分配现金四个数都在', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '四个数都在')
    expect((await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)).status).toBe(
      303
    )
    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('营业收入')
    expect(page).toContain('成本')
    expect(page).toContain('净利润')
    expect(page).toContain('可分配现金')
  })

  it('角色还没有人承担时明说一句：条款先于人存在，不影响算账', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '角色还没有人')
    expect((await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)).status).toBe(
      303
    )
    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('有角色还没有人承担')
    expect(page).toContain('条款先于人存在')
  })
})

describe('页面把该让人看见的都显示出来', () => {
  it('待补的参数、改过的量和参数、分成和剩余分配、多期的周期数字，都显示得出来', async () => {
    const { cookie, viewer } = await verifiedPerson()
    const projectId = await newProject(cookie, '显示得全')
    expect((await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)).status).toBe(
      303
    )

    // 自己加一个量，再改掉它：页面上要看得出「改过」和基准值。
    expect(
      (
        await addQuantity(
          database,
          viewer,
          projectId,
          { key: 'courts', label: '场地数', unit: '片', value: 4 },
          operation()
        )
      ).status
    ).toBe('done')
    expect((await setQuantity(database, viewer, projectId, 'courts', 6, operation())).status).toBe('done')

    // 一条标着「待补」的参数：不当作零，页面上要提醒（R10）。
    expect(
      (
        await addProjectParameter(
          database,
          viewer,
          projectId,
          {
            label: '水电费',
            flow: 'cost',
            amountCents: 0,
            unit: '元 / 月',
            source: 'todo',
            driver: null,
            period: null
          },
          operation()
        )
      ).status
    ).toBe('done')

    // 一条第 2 期才发生的投入：让经营账有多期，周期那几个数字才显示。
    expect(
      (
        await addProjectParameter(
          database,
          viewer,
          projectId,
          {
            label: '装修投入',
            flow: 'investment',
            amountCents: 50_000_00,
            unit: '元',
            source: 'fact',
            driver: 'courts',
            period: 2
          },
          operation()
        )
      ).status
    ).toBe('done')

    // 改掉抄来那条租金：页面上要显示「标准假设 → 本案」。
    const before = await getModel(database, projectId)
    const rentId = before.parameters.find((item) => item.label === '月租金')?.id ?? ''
    expect(
      (await setParameterAmount(database, viewer, projectId, rentId, 8_000_00, operation())).status
    ).toBe('done')

    // 一个按收入分成的角色、一个分剩下的角色：三种收益形式都显示得出来。
    for (const role of [
      {
        name: '投资人',
        category: 'capital',
        stage: 'distribution' as const,
        reward: 'share_of_base' as const,
        amountCents: null,
        perMille: 200,
        base: 'revenue',
        weight: null,
        priority: 20,
        contribution: '出钱',
        benefit: '按收入分成',
        basis: '营业收入的 20%'
      },
      {
        name: '发起方',
        category: 'coordination' as const,
        stage: 'distribution' as const,
        reward: 'residual' as const,
        amountCents: null,
        perMille: null,
        base: null,
        weight: 1,
        priority: 30,
        contribution: '牵头',
        benefit: '分剩下的',
        basis: '剩余'
      }
    ]) {
      expect((await addRoleToProject(database, viewer, projectId, role, operation())).status).toBe('done')
    }

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('待补')
    expect(page).toContain('水电费')
    expect(page).toContain('改过')
    expect(page).toContain('基准 4')
    expect(page).toContain('已改')
    expect(page).toContain('最多要垫多少')
    expect(page).toContain('20.0%')
    expect(page).toContain('按权重 1 分剩下的')
  })

  it('生意库里一版已发布的模型都没有时，空项目只剩「自己从零搭」这一条路', async () => {
    const empty = await createMigratedDatabase()
    try {
      const bare: TestEnv = { DB: empty.database }
      const bareStaffCookie = await signInStaff(bare, '13600000004')
      const cookie = await signInVerifiedPerson(bare, '13900000001', bareStaffCookie, {
        legalName: '测试用户',
        idNumber: sampleIdNumber()
      })
      const created = await postForm(
        bare,
        '/projects/new',
        { name: '没有模型可套', summary: '一句话', background: '' },
        cookie
      )
      const id = /^\/p\/([^/?]+)/.exec(created.headers.get('location') ?? '')?.[1] ?? ''
      const page = await (await getPage(bare, `/p/${id}/model`, cookie)).text()
      expect(page).toContain('生意库里还没有已发布的模型')
      expect(page).toContain('自己从零搭')
    } finally {
      await empty.dispose()
    }
  })
})
