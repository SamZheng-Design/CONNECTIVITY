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
  addQuantity as addTemplateQuantity,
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
      amountCents: null,
      perMille: null,
      base: null,
      weight: null,
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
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
      flow: 'cost',
      driver: null,
      period: null,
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

  it('这一页只说每项多少钱，不出现人名；要看人去「各方」那一页', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '角色还没有人')
    expect((await postForm(env, `/p/${projectId}/model/apply`, { templateVersionId }, cookie)).status).toBe(
      303
    )
    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    // 一个角色就是这门生意里的一项：房租这一项总共多少钱，由这门生意决定，
    // 和「有几个房东」无关。所以这张表没有「谁承担」这一列。
    expect(page).toContain('这一项多少')
    expect(page).not.toContain('谁承担')
    // 人在另一页，这里只给一个入口。
    expect(page).toContain(`/p/${projectId}/roles`)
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

describe('自己从零搭：加量', () => {
  it('加好之后量出现在页面上，而且留下操作记录', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '自己加量')
    const response = await postForm(
      env,
      `/p/${projectId}/model/quantities`,
      { key: 'courts', label: '场地数', unit: '片', value: '4' },
      cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('quantity_added')

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('场地数')

    const audit = await database
      .prepare(`SELECT COUNT(*) AS n FROM audit_logs WHERE target_id = ? AND action = 'project.quantity.add'`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(audit?.n).toBe(1)
  })

  it('标识不合规时原页重显，写明哪里不对，填过的内容还在', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '标识不合规')
    const response = await postForm(
      env,
      `/p/${projectId}/model/quantities`,
      { key: '场地数', label: '场地数', unit: '片', value: '4' },
      cookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('标识只能用小写字母和数字')
    // 填过的内容放回表单里，不让人重打一遍。
    expect(page).toContain('value="场地数"')
  })

  it('取值不是整数时报错，不写进去', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '取值不是整数')
    const response = await postForm(
      env,
      `/p/${projectId}/model/quantities`,
      { key: 'courts', label: '场地数', unit: '片', value: '4.5' },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请填 0 到 999999 的整数。')

    const row = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_quantities WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(row?.n).toBe(0)
  })

  it('不是发起方的人加不了量', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '成员加不了量')
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)).status).toBe(303)
    const row = await database
      .prepare(`SELECT code FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ code: string }>()
    const { cookie: memberCookie } = await verifiedPerson()
    expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, memberCookie)).status).toBe(
      303
    )

    const response = await postForm(
      env,
      `/p/${projectId}/model/quantities`,
      { key: 'courts', label: '场地数', unit: '片', value: '4' },
      memberCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你改不了这个项目的模型')
  })

  it('没登录的人被带去登录', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '没登录加不了量')
    const response = await postForm(env, `/p/${projectId}/model/quantities`, {
      key: 'courts',
      label: '场地数',
      unit: '片',
      value: '4'
    })
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('/login')
  })
})

describe('自己从零搭：加参数', () => {
  /** 先加一个量，好让参数有东西可以跟着变。 */
  async function projectWithCourts(cookie: string, name: string): Promise<string> {
    const projectId = await newProject(cookie, name)
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/quantities`,
          { key: 'courts', label: '场地数', unit: '片', value: '4' },
          cookie
        )
      ).status
    ).toBe(303)
    return projectId
  }

  it('加一条跟着量变的成本，页面上算进经营账', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await projectWithCourts(cookie, '加一条成本')
    const response = await postForm(
      env,
      `/p/${projectId}/model/parameters`,
      {
        label: '月租金',
        flow: 'cost',
        amount: '129600',
        unit: '元 / 月',
        source: 'fact',
        driver: 'courts',
        period: ''
      },
      cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('parameter_added')

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('月租金')
    expect(page).toContain('随场地数变')
    // 自己加的标成「本项目新增」，不是「沿用模型」。
    expect(page).toContain('本项目新增')
  })

  it('来源选「待补」时可以不填金额：待补不当作零（R10）', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await projectWithCourts(cookie, '待补可以不填')
    const response = await postForm(
      env,
      `/p/${projectId}/model/parameters`,
      { label: '水电费', flow: 'cost', amount: '', unit: '', source: 'todo', driver: '', period: '' },
      cookie
    )
    expect(response.status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('水电费')
    expect(page).toContain('待补')
  })

  it('不是待补却没填金额时报错', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await projectWithCourts(cookie, '没填金额')
    const response = await postForm(
      env,
      `/p/${projectId}/model/parameters`,
      { label: '月租金', flow: 'cost', amount: '', unit: '', source: 'fact', driver: '', period: '' },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('金额请填数字')
  })

  it('指一个本项目没有的量，拦住：不然算账时会被悄悄当成不随规模变', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await projectWithCourts(cookie, '量不存在')
    const response = await postForm(
      env,
      `/p/${projectId}/model/parameters`,
      {
        label: '艺人费',
        flow: 'cost',
        amount: '1000',
        unit: '',
        source: 'fact',
        driver: 'shows',
        period: ''
      },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这个量不在本项目里')
  })

  it('没选「算在哪」时报错', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await projectWithCourts(cookie, '没选算在哪')
    const response = await postForm(
      env,
      `/p/${projectId}/model/parameters`,
      { label: '月租金', flow: '', amount: '100', unit: '', source: 'fact', driver: '', period: '' },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择这一项算在哪。')
  })

  it('期数填得不对时报错', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await projectWithCourts(cookie, '期数不对')
    const response = await postForm(
      env,
      `/p/${projectId}/model/parameters`,
      {
        label: '装修',
        flow: 'investment',
        amount: '500000',
        unit: '',
        source: 'fact',
        driver: '',
        period: 'x'
      },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('期数请填 0 到 999 的整数')
  })
})

describe('自己从零搭：加角色', () => {
  it('加一个固定金额的成本段角色，页面上出现在成本段', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '加房东')
    const response = await postForm(
      env,
      `/p/${projectId}/model/roles`,
      {
        name: '房东',
        category: 'resource',
        stage: 'cost',
        reward: 'fixed',
        amount: '129600',
        percent: '',
        base: '',
        priority: '10',
        basis: '每月固定 129,600 元',
        contribution: '提供场地',
        benefit: '每月收租'
      },
      cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('role_added')

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('房东')
    expect(page).toContain('每月固定 129,600 元')
  })

  it('加一个按比例分成的角色，比例和基数都显示得出来', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '加投资人')
    const response = await postForm(
      env,
      `/p/${projectId}/model/roles`,
      {
        name: '投资人',
        category: 'capital',
        stage: 'distribution',
        reward: 'share_of_base',
        amount: '',
        percent: '20',
        base: 'revenue',
        priority: '20',
        basis: '',
        contribution: '',
        benefit: ''
      },
      cookie
    )
    expect(response.status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('投资人')
    expect(page).toContain('20.0%')
    expect(page).toContain('营业收入')
  })

  it('选了「固定金额」却没填数，拦在这里，而不是让数据库报错', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '固定金额没填数')
    const response = await postForm(
      env,
      `/p/${projectId}/model/roles`,
      {
        name: '房东',
        category: 'resource',
        stage: 'cost',
        reward: 'fixed',
        amount: '',
        percent: '',
        base: '',
        priority: '10',
        basis: '',
        contribution: '',
        benefit: ''
      },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('金额请填数字')
  })

  it('选了「按比例分成」却没选基数，报错说明要选哪个数', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '没选基数')
    const response = await postForm(
      env,
      `/p/${projectId}/model/roles`,
      {
        name: '投资人',
        category: 'capital',
        stage: 'distribution',
        reward: 'share_of_base',
        amount: '',
        percent: '20',
        base: '',
        priority: '20',
        basis: '',
        contribution: '',
        benefit: ''
      },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择按哪个数分成。')
  })

  it('角色名空着、类别和段都没选时，几处错误一起说出来', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '多处都没填')
    const response = await postForm(
      env,
      `/p/${projectId}/model/roles`,
      {
        name: '  ',
        category: '',
        stage: '',
        reward: '',
        amount: '',
        percent: '',
        base: '',
        priority: 'x',
        basis: '',
        contribution: '',
        benefit: ''
      },
      cookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('请填写角色叫什么。')
    expect(page).toContain('请选择这一方出的是什么。')
    expect(page).toContain('请选择在哪一段结算。')
    expect(page).toContain('请选择怎么拿钱。')
    expect(page).toContain('顺序请填 0 到 999 的整数。')
  })
})

describe('从零搭出一门全新的生意：不改一行代码', () => {
  it('一个演唱会项目，量、参数、角色全部自己填，两本账算得出来', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await newProject(cookie, '成都站演唱会')

    // 一、这门生意用什么描述规模。引擎不认识「场次」这个词。
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/quantities`,
          { key: 'shows', label: '场次', unit: '场', value: '2' },
          cookie
        )
      ).status
    ).toBe(303)

    // 二、收入和成本，都跟着场次走。
    //
    // 这里填的是**当前规模下的合计**，不是单场的数：
    // driver 的作用是「改了场次之后按比例跟着动」，不是「拿这个数乘以场次」。
    // 两场合计票房 6000 万、艺人费 2400 万。
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/parameters`,
          {
            label: '票房收入',
            flow: 'revenue',
            amount: '60000000',
            unit: '元',
            source: 'assumption',
            driver: 'shows',
            period: ''
          },
          cookie
        )
      ).status
    ).toBe(303)
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/parameters`,
          {
            label: '艺人费',
            flow: 'cost',
            amount: '24000000',
            unit: '元',
            source: 'fact',
            driver: 'shows',
            period: ''
          },
          cookie
        )
      ).status
    ).toBe(303)

    // 三、有哪几方。
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/roles`,
          {
            name: '投资人',
            category: 'capital',
            stage: 'distribution',
            reward: 'share_of_base',
            amount: '',
            percent: '80',
            base: 'distributable',
            priority: '10',
            basis: '可分配现金的 80%',
            contribution: '出资',
            benefit: '分成'
          },
          cookie
        )
      ).status
    ).toBe(303)
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/roles`,
          {
            name: '主办方',
            category: 'coordination',
            stage: 'distribution',
            reward: 'residual',
            amount: '',
            percent: '',
            base: '',
            priority: '20',
            basis: '剩下的',
            contribution: '牵头',
            benefit: '剩余'
          },
          cookie
        )
      ).status
    ).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('场次')
    expect(page).toContain('票房收入')
    expect(page).toContain('投资人')
    expect(page).toContain('主办方')
    expect(page).toContain('经营账')
    expect(page).toContain('参与账')

    // 四、分配段的角色只按投资权益拿钱：定收入分成的条款，投资人带收入分成，主办方持股。
    const roleId = async (name: string): Promise<string> =>
      (
        await database
          .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
          .bind(projectId, name)
          .first<{ id: string }>()
      )?.id ?? ''
    const steps: [string, Record<string, string>][] = [
      ['capital/share', { sharePercent: '80', shareTotalUnits: '1' }],
      ['roles/rights', { roleId: await roleId('投资人'), shareUnits: '1', equityUnits: '0' }],
      ['roles/rights', { roleId: await roleId('主办方'), shareUnits: '0', equityUnits: '1' }]
    ]
    for (const [suffix, fields] of steps) {
      expect((await postForm(env, `/p/${projectId}/model/${suffix}`, fields, cookie)).status).toBe(303)
    }

    // 真正要守的那一条：两本账的数对得上。
    const model = await getModel(database, projectId)
    expect(model.account.revenueCents).toBe(6_000_000_000)
    expect(model.account.costCents).toBe(2_400_000_000)
    expect(model.account.distributableCents).toBe(3_600_000_000)
    // 手算：可分配收入 3600 万，收入分成认满时分 80% = 2880 万，剩下 720 万归股东，合计不多不少（R7）。
    expect(model.participation.blockers).toEqual([])
    expect(model.participation.capital).toEqual({
      distributableCents: 3_600_000_000,
      shareCents: 2_880_000_000,
      toEquityCents: 720_000_000
    })
    // 人还没到：两项各有一行，标着带的是哪一类权益，这一期付的数是 0。
    const investor = model.participation.lines.find((line) => line.roleName === '投资人')
    const host = model.participation.lines.find((line) => line.roleName === '主办方')
    expect(investor).toMatchObject({ claim: 'share', subjectId: null, amountCents: 0 })
    expect(host).toMatchObject({ claim: 'equity', subjectId: null, amountCents: 0 })

    const after = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(after).toContain('data-preview-share')
    expect(after).toContain('data-preview-equity')
    expect(after).not.toContain('data-preview-blocked')
  })
})

describe('套用之后能改能删：抄过来就是这个项目自己的（DR-049）', () => {
  /** 一版一次性结清的演唱会模型：带规模项、收入、待补的成本，以及三种收益形式的角色。 */
  let concertVersionId = ''

  beforeAll(async () => {
    const sector = await createSector(
      database,
      staff,
      { slug: 'live', name: '现场演出', summary: '一句话', position: 1 },
      operation()
    )
    const bu = await createBusinessUnit(
      database,
      staff,
      {
        sectorId: sector.status === 'done' ? sector.id : '',
        slug: 'concert',
        name: '演唱会',
        summary: '一句话',
        position: 0
      },
      operation()
    )
    const sbu = await createSbu(
      database,
      staff,
      {
        buId: bu.status === 'done' ? bu.id : '',
        slug: 'fixed-fee',
        name: '固定秀费',
        summary: '一句话',
        position: 0
      },
      operation()
    )
    const draft = await createDraft(
      database,
      staff,
      { sbuId: sbu.status === 'done' ? sbu.id : '', summary: '标准版', note: '', settlementMode: 'one_off' },
      operation()
    )
    concertVersionId = draft.status === 'done' ? draft.id : ''
    await addTemplateQuantity(
      database,
      staff,
      concertVersionId,
      { key: 'shows', label: '场次', unit: '场', value: 1, position: 0 },
      operation()
    )
    await addParameter(
      database,
      staff,
      concertVersionId,
      {
        label: '票房收入',
        kind: 'money',
        amountCents: 300_000_000,
        valueText: null,
        unit: '元 / 场',
        source: 'assumption',
        flow: 'revenue',
        driver: 'shows',
        period: null,
        position: 0
      },
      operation()
    )
    await addParameter(
      database,
      staff,
      concertVersionId,
      {
        label: '场馆租金',
        kind: 'money',
        amountCents: 0,
        valueText: null,
        unit: '元 / 场',
        source: 'todo',
        flow: 'cost',
        driver: null,
        period: null,
        position: 1
      },
      operation()
    )
    const role = { basis: '', contribution: '按约定', benefit: '按约定' }
    await addRole(
      database,
      staff,
      concertVersionId,
      {
        ...role,
        name: '艺人',
        category: 'labor',
        reward: 'fixed',
        stage: 'cost',
        priority: 10,
        amountCents: 50_000_000,
        perMille: null,
        base: null,
        weight: null,
        position: 0,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      },
      operation()
    )
    await addRole(
      database,
      staff,
      concertVersionId,
      {
        ...role,
        name: '投资人',
        category: 'capital',
        reward: 'revenue_share',
        stage: 'distribution',
        priority: 20,
        amountCents: null,
        perMille: 200,
        base: 'distributable',
        weight: null,
        position: 1,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      },
      operation()
    )
    await addRole(
      database,
      staff,
      concertVersionId,
      {
        ...role,
        name: '发起方',
        category: 'coordination',
        reward: 'equity',
        stage: 'distribution',
        priority: 30,
        amountCents: null,
        perMille: null,
        base: null,
        weight: 3,
        position: 2,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      },
      operation()
    )
    expect((await publishDraft(database, staff, concertVersionId, operation())).status).toBe('done')
  })

  /** 建一个项目并套用演唱会那一版。 */
  async function concertProject(cookie: string, name: string, publish = false): Promise<string> {
    const projectId = publish ? await publishedProject(cookie, name) : await newProject(cookie, name)
    const response = await postForm(
      env,
      `/p/${projectId}/model/apply`,
      { templateVersionId: concertVersionId },
      cookie
    )
    expect(response.status).toBe(303)
    return projectId
  }

  async function parameterOf(projectId: string, label: string) {
    return await database
      .prepare(
        `SELECT id, flow, amount_cents, driver, source, origin FROM project_parameters
          WHERE project_id = ? AND label = ?`
      )
      .bind(projectId, label)
      .first<{
        id: string
        flow: string
        amount_cents: number
        driver: string | null
        source: string
        origin: string
      }>()
  }

  async function roleOf(projectId: string, name: string) {
    return await database
      .prepare(
        `SELECT id, reward, amount_cents, per_mille, base, weight, origin FROM project_roles
          WHERE project_id = ? AND name = ?`
      )
      .bind(projectId, name)
      .first<{
        id: string
        reward: string
        amount_cents: number | null
        per_mille: number | null
        base: string | null
        weight: number | null
        origin: string
      }>()
  }

  /** 让另一个人加入项目，返回他的登录凭证。 */
  async function joinedMember(projectId: string, ownerCookie: string): Promise<string> {
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)).status).toBe(303)
    const row = await database
      .prepare(`SELECT code FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ code: string }>()
    const { cookie } = await verifiedPerson()
    expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, cookie)).status).toBe(303)
    return cookie
  }

  it('套用把规模项、归类和角色的数一起抄过来，并记下出处和结算方式', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '演唱会套用')

    // 出处和结算方式记在项目上：原先套用之后这两样都是空的、错的。
    const project = await database
      .prepare(`SELECT template_version_id, settlement_mode FROM projects WHERE id = ?`)
      .bind(projectId)
      .first<{ template_version_id: string | null; settlement_mode: string }>()
    expect(project).toEqual({ template_version_id: concertVersionId, settlement_mode: 'one_off' })

    // 票房是收入，不再被一律当成成本；它跟着「场次」变。
    const ticket = await parameterOf(projectId, '票房收入')
    expect(ticket?.flow).toBe('revenue')
    expect(ticket?.driver).toBe('shows')

    // 角色的数跟过来了：固定报酬不再是 0 元。
    expect((await roleOf(projectId, '艺人'))?.amount_cents).toBe(50_000_000)
    const investor = await roleOf(projectId, '投资人')
    expect(investor?.per_mille).toBe(200)
    expect(investor?.base).toBe('distributable')
    expect((await roleOf(projectId, '发起方'))?.weight).toBe(3)

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('data-quantity="shows"')
    expect(page).toContain('随场次变')
    // 发起方看得到改和删。
    expect(page).toContain('data-quantity-edit="shows"')

    // 项目页上写着它是照哪一版建的。
    const overview = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(overview).toContain('固定秀费')
  })

  it('改规模：跟着它变的收入一起动；填得不对时那一行写明哪里不对', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '改场次')
    const path = `/p/${projectId}/model/quantities/set`

    const done = await postForm(env, path, { key: 'shows', value: '3' }, cookie)
    expect(done.status).toBe(303)
    expect(done.headers.get('location') ?? '').toContain('quantity_set')
    const model = await getModel(database, projectId)
    expect(model.account.revenueCents).toBe(900_000_000)

    const bad = await postForm(env, path, { key: 'shows', value: '很多' }, cookie)
    expect(bad.status).toBe(422)
    expect(await bad.text()).toContain('aria-invalid="true"')

    // 标识的格式不对是「页面不存在」；格式对但项目里没有，是「没有找到」。
    expect((await postForm(env, path, { key: '场次', value: '3' }, cookie)).status).toBe(404)
    expect((await postForm(env, path, { key: 'courts', value: '3' }, cookie)).status).toBe(422)
  })

  it('还有参数跟着它变的量删不掉；参数删了之后才删得掉', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '删场次')
    const path = `/p/${projectId}/model/quantities/remove`

    const blocked = await postForm(env, path, { key: 'shows' }, cookie)
    expect(blocked.status).toBe(422)
    expect(await blocked.text()).toContain('还有参数跟着这个量变，删不掉。')

    const ticket = await parameterOf(projectId, '票房收入')
    const removed = await postForm(
      env,
      `/p/${projectId}/model/parameters/remove`,
      { parameterId: ticket?.id ?? '' },
      cookie
    )
    expect(removed.status).toBe(303)
    expect(removed.headers.get('location') ?? '').toContain('parameter_removed')

    const done = await postForm(env, path, { key: 'shows' }, cookie)
    expect(done.status).toBe(303)
    expect(done.headers.get('location') ?? '').toContain('quantity_removed')
    // 再删一次：已经不在了。
    expect((await postForm(env, path, { key: 'shows' }, cookie)).status).toBe(422)
    expect((await postForm(env, path, { key: '不是标识' }, cookie)).status).toBe(404)
  })

  it('改参数的金额：标成「已改」；待补的填上数之后不再是待补', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '改参数')
    const path = `/p/${projectId}/model/parameters/set`

    const before = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(before).toContain('有参数还没填。')

    const ticket = await parameterOf(projectId, '票房收入')
    const done = await postForm(env, path, { parameterId: ticket?.id ?? '', amount: '2500000' }, cookie)
    expect(done.status).toBe(303)
    expect(done.headers.get('location') ?? '').toContain('parameter_set')
    const changed = await parameterOf(projectId, '票房收入')
    expect(changed?.amount_cents).toBe(250_000_000)
    expect(changed?.origin).toBe('modified')

    const venue = await parameterOf(projectId, '场馆租金')
    expect(venue?.source).toBe('todo')
    expect(
      (await postForm(env, path, { parameterId: venue?.id ?? '', amount: '400000' }, cookie)).status
    ).toBe(303)
    // 发起方自己填的数没有核实过，所以记成「假设」，不记成「事实」。
    expect((await parameterOf(projectId, '场馆租金'))?.source).toBe('assumption')
    const after = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(after).not.toContain('有参数还没填。')

    const bad = await postForm(env, path, { parameterId: ticket?.id ?? '', amount: '两百万' }, cookie)
    expect(bad.status).toBe(422)
    expect(await bad.text()).toContain('金额请填数字')
    expect((await postForm(env, path, { parameterId: '不是编号', amount: '1' }, cookie)).status).toBe(404)
    expect(
      (
        await postForm(
          env,
          path,
          { parameterId: '00000000-0000-4000-8000-000000000000', amount: '1' },
          cookie
        )
      ).status
    ).toBe(422)
    expect(
      (await postForm(env, `/p/${projectId}/model/parameters/remove`, { parameterId: 'x' }, cookie)).status
    ).toBe(404)
  })

  it('改角色拿多少：固定金额按元、分成按百分比、分剩下的按权重', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '改角色')
    const path = `/p/${projectId}/model/roles/set`
    const artist = await roleOf(projectId, '艺人')
    const investor = await roleOf(projectId, '投资人')
    const owner = await roleOf(projectId, '发起方')

    const fixed = await postForm(
      env,
      path,
      { roleId: artist?.id ?? '', reward: 'fixed', value: '600000' },
      cookie
    )
    expect(fixed.status).toBe(303)
    expect(fixed.headers.get('location') ?? '').toContain('role_set')
    const changed = await roleOf(projectId, '艺人')
    expect(changed?.amount_cents).toBe(60_000_000)
    expect(changed?.origin).toBe('modified')

    expect(
      (
        await postForm(
          env,
          path,
          { roleId: investor?.id ?? '', reward: 'share_of_base', value: '25' },
          cookie
        )
      ).status
    ).toBe(303)
    expect((await roleOf(projectId, '投资人'))?.per_mille).toBe(250)

    expect(
      (await postForm(env, path, { roleId: owner?.id ?? '', reward: 'residual', value: '5' }, cookie)).status
    ).toBe(303)
    expect((await roleOf(projectId, '发起方'))?.weight).toBe(5)

    // 填得不对：那一行写明哪里不对，库里的数不动。
    const bad = await postForm(
      env,
      path,
      { roleId: investor?.id ?? '', reward: 'share_of_base', value: '150' },
      cookie
    )
    expect(bad.status).toBe(422)
    expect((await roleOf(projectId, '投资人'))?.per_mille).toBe(250)

    // 页面上看到的收益形式和库里的对不上：这一次不生效，不会把金额写进权重那一列。
    const mismatch = await postForm(
      env,
      path,
      { roleId: artist?.id ?? '', reward: 'residual', value: '9' },
      cookie
    )
    expect(mismatch.status).toBe(422)
    expect((await roleOf(projectId, '艺人'))?.weight).toBeNull()

    expect(
      (await postForm(env, path, { roleId: artist?.id ?? '', reward: '白拿', value: '1' }, cookie)).status
    ).toBe(404)
    expect((await postForm(env, path, { roleId: 'x', reward: 'fixed', value: '1' }, cookie)).status).toBe(404)
  })

  it('删角色：没人用的删得掉；已经为它发过邀请的删不掉，说得清原因', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '删角色', true)
    const path = `/p/${projectId}/model/roles/remove`
    const artist = await roleOf(projectId, '艺人')
    const investor = await roleOf(projectId, '投资人')

    const done = await postForm(env, path, { roleId: artist?.id ?? '' }, cookie)
    expect(done.status).toBe(303)
    expect(done.headers.get('location') ?? '').toContain('role_removed')
    expect(await roleOf(projectId, '艺人')).toBeNull()

    // 给「投资人」这个角色挂一张定向邀请：数据库的外键从此拦着它。
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, cookie)).status).toBe(303)
    await database
      .prepare(`UPDATE project_invites SET role_id = ? WHERE project_id = ?`)
      .bind(investor?.id ?? '', projectId)
      .run()
    const blocked = await postForm(env, path, { roleId: investor?.id ?? '' }, cookie)
    expect(blocked.status).toBe(422)
    expect(await blocked.text()).toContain('这个角色已经在用了，删不掉。')
    expect(await roleOf(projectId, '投资人')).not.toBeNull()

    expect((await postForm(env, path, { roleId: 'x' }, cookie)).status).toBe(404)
    expect((await postForm(env, path, { roleId: artist?.id ?? '' }, cookie)).status).toBe(422)
  })

  it('不是发起方的人看得到数，看不到改和删，提交了也不生效（R13）', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await concertProject(ownerCookie, '成员改不了数', true)
    const memberCookie = await joinedMember(projectId, ownerCookie)

    const page = await (await getPage(env, `/p/${projectId}/model`, memberCookie)).text()
    expect(page).toContain('票房收入')
    expect(page).not.toContain('data-quantity-edit')
    expect(page).not.toContain('/model/roles/remove')

    const artist = await roleOf(projectId, '艺人')
    const ticket = await parameterOf(projectId, '票房收入')
    const attempts: [string, Record<string, string>][] = [
      ['quantities/set', { key: 'shows', value: '9' }],
      ['quantities/remove', { key: 'shows' }],
      ['parameters/set', { parameterId: ticket?.id ?? '', amount: '1' }],
      ['parameters/remove', { parameterId: ticket?.id ?? '' }],
      ['roles/set', { roleId: artist?.id ?? '', reward: 'fixed', value: '1' }],
      ['roles/remove', { roleId: artist?.id ?? '' }]
    ]
    for (const [suffix, fields] of attempts) {
      const response = await postForm(env, `/p/${projectId}/model/${suffix}`, fields, memberCookie)
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('你改不了这个项目的模型')
      // 没登录的人被带去登录。
      const anonymous = await postForm(env, `/p/${projectId}/model/${suffix}`, fields)
      expect(anonymous.headers.get('location') ?? '').toContain('/login')
    }
    // 一个数都没动。
    expect((await roleOf(projectId, '艺人'))?.amount_cents).toBe(50_000_000)
    expect((await parameterOf(projectId, '票房收入'))?.amount_cents).toBe(300_000_000)
  })

  // ---------------------------------------------------------------- 三类投资权益

  async function rightsOf(projectId: string, name: string) {
    return await database
      .prepare(
        `SELECT id, lends, share_units, equity_units FROM project_roles WHERE project_id = ? AND name = ?`
      )
      .bind(projectId, name)
      .first<{ id: string; lends: number; share_units: number; equity_units: number }>()
  }

  it('投资权益那一栏：写明试算和结算都照它算；权益没填齐时说清差什么，试算的分配段不硬算', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '看投资权益')
    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('data-block="model/CapitalPanel"')
    expect(page).toContain('试算、方案、合约和每一期的结算，照的都是这里的条款。')
    expect(page).toContain('data-capital-debt="none"')
    expect(page).toContain('data-capital-share="none"')
    // 和结算查的是同一张单子：没有人持股，加上分配段的两个角色（投资人、发起方）都不带权益。
    expect(page).toContain('data-capital-blockers="3"')
    expect(page).toContain('还没有哪个角色持股：项目的资产和剩余利益没有归属。')
    expect(page).toContain('「投资人」在分配段，但一份不带任何投资权益。')
    expect(page).toContain('「发起方」在分配段，但一份不带任何投资权益。')
    expect(page).toContain('data-preview-blocked="true"')
    expect(page).not.toContain('data-preview-share')
    // 套用来的角色不按模板的收益形式猜权益。
    expect(await rightsOf(projectId, '投资人')).toMatchObject({ lends: 0, share_units: 0, equity_units: 0 })
  })

  it('股东兼收入分成：定收入分成的条款，再让投资人的一份带 1 份分成、2 股', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '股东兼分成')
    const investor = await rightsOf(projectId, '投资人')

    const terms = await postForm(
      env,
      `/p/${projectId}/model/capital/share`,
      { sharePercent: '10', shareTotalUnits: '50' },
      cookie
    )
    expect(terms.status).toBe(303)
    expect(terms.headers.get('location') ?? '').toContain('share_terms_set')

    const rights = await postForm(
      env,
      `/p/${projectId}/model/roles/rights`,
      { roleId: investor?.id ?? '', shareUnits: '1', equityUnits: '2' },
      cookie
    )
    expect(rights.status).toBe(303)
    expect(rights.headers.get('location') ?? '').toContain('rights_set')
    expect(await rightsOf(projectId, '投资人')).toMatchObject({ lends: 0, share_units: 1, equity_units: 2 })
    // 分配段的另一个角色（发起方）也要带权益，不然它拿不到钱，单子上会一直列着。
    const sponsor = await rightsOf(projectId, '发起方')
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/roles/rights`,
          { roleId: sponsor?.id ?? '', shareUnits: '0', equityUnits: '1' },
          cookie
        )
      ).status
    ).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('data-capital-share="set"')
    expect(page).toContain('可分配收入的 10.0%')
    expect(page).toContain('50 份')
    expect(page).toContain('每一份带 1 份收入分成、2 股')
    // 有人持股了，条款也齐了：不再列「还差什么」。
    expect(page).not.toContain('data-capital-blockers')

    // 取消这一类之后，带着收入分成的角色被指出来。
    const cleared = await postForm(env, `/p/${projectId}/model/capital/share`, { clear: 'on' }, cookie)
    expect(cleared.status).toBe(303)
    expect(cleared.headers.get('location') ?? '').toContain('share_terms_cleared')
    const after = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(after).toContain('data-capital-share="none"')
    expect(after).toContain('「投资人」带收入分成，但项目还没有定收入分成的条款')
  })

  it('债权的条款：填得不对时逐栏说清，填的内容还在；定下、改、取消', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '债权条款')
    const path = `/p/${projectId}/model/capital/debt`

    const wrong = await postForm(
      env,
      path,
      { debtRate: 'abc', debtPeriodsPerYear: '0', debtPeriods: '', debtMethod: 'weird' },
      cookie
    )
    expect(wrong.status).toBe(422)
    const wrongPage = await wrong.text()
    expect(wrongPage).toContain('年利率请填数字，最多两位小数，单位是 %。')
    expect(wrongPage).toContain('期数至少是 1。')
    expect(wrongPage).toContain('期数请填 1 到 1200 的整数。')
    expect(wrongPage).toContain('请选择怎么还本。')
    expect(wrongPage).toContain('value="abc"')

    const tooBig = await postForm(
      env,
      path,
      { debtRate: '10001', debtPeriodsPerYear: '12', debtPeriods: '1201', debtMethod: 'bullet' },
      cookie
    )
    expect(tooBig.status).toBe(422)
    const tooBigPage = await tooBig.text()
    expect(tooBigPage).toContain('年利率不能超过 10000%。')
    expect(tooBigPage).toContain('期数不能超过 1200。')

    const set = await postForm(
      env,
      path,
      { debtRate: '8', debtPeriodsPerYear: '12', debtPeriods: '24', debtMethod: 'equal_principal' },
      cookie
    )
    expect(set.status).toBe(303)
    expect(set.headers.get('location') ?? '').toContain('debt_terms_set')
    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('data-capital-debt="set"')
    expect(page).toContain('8.00%')
    expect(page).toContain('24 期')
    expect(page).toContain('等额本金')

    // 再定一次是改这一组，不是另开一组。
    await postForm(
      env,
      path,
      { debtRate: '6.5', debtPeriodsPerYear: '12', debtPeriods: '12', debtMethod: 'bullet' },
      cookie
    )
    const row = await database
      .prepare(
        `SELECT debt_rate_bp, debt_periods, debt_method,
                (SELECT COUNT(*) FROM project_capital_terms WHERE project_id = ?) AS n
           FROM project_capital_terms WHERE project_id = ?`
      )
      .bind(projectId, projectId)
      .first<{ debt_rate_bp: number; debt_periods: number; debt_method: string; n: number }>()
    expect(row).toEqual({ debt_rate_bp: 650, debt_periods: 12, debt_method: 'bullet', n: 1 })

    const cleared = await postForm(env, path, { clear: 'on' }, cookie)
    expect(cleared.status).toBe(303)
    expect(cleared.headers.get('location') ?? '').toContain('debt_terms_cleared')
    expect(await (await getPage(env, `/p/${projectId}/model`, cookie)).text()).toContain(
      'data-capital-debt="none"'
    )
  })

  it('收入分成的条款填得不对：比例超过 100%、总份数是 0，都说清哪里不对', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '分成条款填错')
    const wrong = await postForm(
      env,
      `/p/${projectId}/model/capital/share`,
      { sharePercent: '120', shareTotalUnits: '0' },
      cookie
    )
    expect(wrong.status).toBe(422)
    const page = await wrong.text()
    expect(page).toContain('比例不能超过 100%。')
    expect(page).toContain('总份数至少是 1。')
    expect(page).toContain('value="120"')
    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_capital_terms WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(0)
  })

  it('债权不和收入分成、股权合在同一份里；只是借款的可以（DR-056）', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '债权单独成一类')
    const path = `/p/${projectId}/model/roles/rights`
    const investor = await rightsOf(projectId, '投资人')
    const roleId = investor?.id ?? ''

    const mixed = await postForm(
      env,
      path,
      { roleId, lends: 'on', shareUnits: '0', equityUnits: '1' },
      cookie
    )
    expect(mixed.status).toBe(422)
    expect(await mixed.text()).toContain('债权不能和收入分成、股权合在同一份投资里。')
    expect(await rightsOf(projectId, '投资人')).toMatchObject({ lends: 0, share_units: 0, equity_units: 0 })

    const lends = await postForm(
      env,
      path,
      { roleId, lends: 'on', shareUnits: '0', equityUnits: '0' },
      cookie
    )
    expect(lends.status).toBe(303)
    expect(await rightsOf(projectId, '投资人')).toMatchObject({ lends: 1, share_units: 0, equity_units: 0 })
    const page = await (await getPage(env, `/p/${projectId}/model`, cookie)).text()
    expect(page).toContain('借款：照债权的条款还本付息')
    expect(page).toContain('「投资人」是债权，但项目还没有定债权的条款（利率、期数、还法）。')
  })

  it('改角色带的权益：份数填得不对时那一行写明；角色不在时说没找到', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await concertProject(cookie, '权益填错')
    const path = `/p/${projectId}/model/roles/rights`
    const roleId = (await rightsOf(projectId, '投资人'))?.id ?? ''

    for (const fields of [
      { roleId, shareUnits: 'abc', equityUnits: '1' },
      { roleId, shareUnits: '1', equityUnits: '-1' }
    ]) {
      const wrong = await postForm(env, path, fields, cookie)
      expect(wrong.status).toBe(422)
      expect(await wrong.text()).toContain('份数请填 0 到 9999 的整数，0 就是不带。')
    }
    expect(await rightsOf(projectId, '投资人')).toMatchObject({ share_units: 0, equity_units: 0 })

    expect(
      (await postForm(env, path, { roleId: 'x', shareUnits: '0', equityUnits: '1' }, cookie)).status
    ).toBe(404)
    const gone = await postForm(
      env,
      path,
      { roleId: '00000000-0000-4000-8000-000000000009', shareUnits: '0', equityUnits: '1' },
      cookie
    )
    expect(gone.status).toBe(422)
  })

  it('不是发起方的人看得到三类权益，看不到表单，提交了也不生效（R13）', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await concertProject(ownerCookie, '成员改不了权益', true)
    const roleId = (await rightsOf(projectId, '发起方'))?.id ?? ''
    for (const [suffix, fields] of [
      ['capital/debt', { debtRate: '8', debtPeriodsPerYear: '12', debtPeriods: '24', debtMethod: 'bullet' }],
      ['capital/share', { sharePercent: '20', shareTotalUnits: '100' }],
      ['roles/rights', { roleId, shareUnits: '0', equityUnits: '5' }]
    ] as [string, Record<string, string>][]) {
      expect((await postForm(env, `/p/${projectId}/model/${suffix}`, fields, ownerCookie)).status).toBe(303)
    }
    const memberCookie = await joinedMember(projectId, ownerCookie)

    const page = await (await getPage(env, `/p/${projectId}/model`, memberCookie)).text()
    expect(page).toContain('data-capital-debt="set"')
    expect(page).toContain('按期付息，到期还本')
    expect(page).toContain('可分配收入的 20.0%')
    expect(page).toContain('每一份带 5 股')
    expect(page).toContain('不带投资权益')
    expect(page).not.toContain('data-capital-form')

    const attempts: [string, Record<string, string>][] = [
      ['capital/debt', { clear: 'on' }],
      ['capital/share', { clear: 'on' }],
      ['roles/rights', { roleId, shareUnits: '0', equityUnits: '0' }]
    ]
    for (const [suffix, fields] of attempts) {
      const response = await postForm(env, `/p/${projectId}/model/${suffix}`, fields, memberCookie)
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('你改不了这个项目的模型')
      const anonymous = await postForm(env, `/p/${projectId}/model/${suffix}`, fields)
      expect(anonymous.headers.get('location') ?? '').toContain('/login')
    }
    expect(await rightsOf(projectId, '发起方')).toMatchObject({ equity_units: 5 })
    const terms = await database
      .prepare(`SELECT debt_rate_bp, share_per_mille FROM project_capital_terms WHERE project_id = ?`)
      .bind(projectId)
      .first<{ debt_rate_bp: number | null; share_per_mille: number | null }>()
    expect(terms).toEqual({ debt_rate_bp: 800, share_per_mille: 200 })
  })
})
