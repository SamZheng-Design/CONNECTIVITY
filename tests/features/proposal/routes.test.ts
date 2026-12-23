/**
 * 项目页 · 方案的网址测试：从应用入口发真实请求，走真实的登录、实名、建项目、加入流程。
 *
 * 这一份守着四件事：
 *
 *   一、**R5 的全部内容。** 发布那一刻抄一份快照，之后不可修改；
 *      确认记录绑定版本号，所以出新版本不需要清任何东西——新版本天然带零条确认。
 *      最要紧的一条：发布之后发起方改了项目的数，**已发布那一版不跟着变**。
 *
 *   二、**双确认是两件事，不是一个「同意」按钮。** 认可事看经营账，认可利看参与账。
 *      它们会分开出问题，所以分开记。
 *
 *   三、R13  发布只有发起方能做；确认是项目里每个人的权利，不是发起方的特权。
 *
 *   四、R12  项目内的人看得到全部，只看得到摘要的路人连这一页都打不开。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  insertParameterStatement,
  insertQuantityStatement,
  insertRoleStatement
} from '../../../src/features/model/repo'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff, signInVerifiedPerson } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string

let phoneCounter = 0
/**
 * 每个测试用户一个号码。
 * 前缀和下面运营人员那个号段分开：撞号的话后一次登录会顶掉前一次的会话，
 * 表现成莫名其妙的 403，很难查。
 */
function nextPhone(): string {
  phoneCounter += 1
  return `136${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

/** 注册、登录、并走完个人实名。发起项目要求「已实名」。 */
async function verifiedPerson(legalName: string): Promise<string> {
  return await signInVerifiedPerson(env, nextPhone(), staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
}

/** 经由真实网址建一个项目并公开发布，返回项目编号。 */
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

/**
 * 给项目摆一个最小的模型：一笔收入、一个角色。
 *
 * 直接写库而不走界面：条款归「生意」那一页管，那一页自己有测试。
 * 这一份测的是「把它定格成一版」，所以模型当作前置条件摆好就行。
 */
async function addRole(
  projectId: string,
  input: { name: string; amountCents: number; priority?: number }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: 'resource',
      stage: 'cost',
      reward: 'fixed',
      amountCents: input.amountCents,
      perMille: null,
      base: null,
      weight: null,
      priority: input.priority ?? 10,
      contribution: '线下谈定',
      benefit: '按约定拿',
      basis: '线下谈定的条款',
      origin: 'added',
      position: 0,
      lends: false,
      shareUnits: 0,
      // 权益没填齐的项目发不了方案，所以这个角色拿费用、同时持 1 股。
      equityUnits: 1
    })
  ])
  const row = await database
    .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
    .bind(projectId, input.name)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error(`没有建成角色：${input.name}`)
  }
  return row.id
}

/** 加一条收入或成本。 */
async function addParameter(
  projectId: string,
  input: { label: string; flow: 'revenue' | 'cost'; amountCents: number; source?: string }
): Promise<void> {
  await database.batch([
    insertParameterStatement(database, projectId, {
      label: input.label,
      flow: input.flow,
      amountCents: input.amountCents,
      unit: '元',
      source: input.source ?? 'fact',
      driver: null,
      period: null,
      origin: 'added',
      originAmountCents: null,
      note: '',
      position: 0
    })
  ])
}

/** 发一个邀请让另一个人加入，返回他在项目里的主体编号。 */
async function invite(projectId: string, ownerCookie: string, guestCookie: string): Promise<string> {
  expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)).status).toBe(303)
  const row = await database
    .prepare(
      `SELECT code FROM project_invites
        WHERE project_id = ? AND revoked_at IS NULL
        ORDER BY created_at DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ code: string }>()
  expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, guestCookie)).status).toBe(303)

  const member = await database
    .prepare(
      `SELECT subject_id AS id FROM project_members
        WHERE project_id = ? AND role = 'member'
        ORDER BY joined_at DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ id: string }>()
  if (member === null) {
    throw new Error('加入之后没有成为成员')
  }
  return member.id
}

/** 发布一版方案。 */
async function publish(projectId: string, cookie: string, summary = ''): Promise<Response> {
  return await postForm(env, `/p/${projectId}/proposal/versions`, { summary }, cookie)
}

/** 当前那一版的编号。 */
async function currentVersionId(projectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT id FROM proposal_versions WHERE project_id = ? AND status = 'published'`)
    .bind(projectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('没有当前版本')
  }
  return row.id
}

/** 确认一件事。 */
async function confirmOne(
  projectId: string,
  cookie: string,
  kind: 'work' | 'benefit',
  versionId?: string
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/proposal/confirmations`,
    { versionId: versionId ?? (await currentVersionId(projectId)), kind, note: '' },
    cookie
  )
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000009')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('发布：把谈定的条件定格成一版', () => {
  it('还没发布过时，这一页告诉发起方可以发第一版', async () => {
    const owner = await verifiedPerson('发起人甲')
    const projectId = await newProject(owner, '还没发布')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('还没有发布过方案')
    expect(page).toContain('定格成 v1')
  })

  it('一个角色都没有时发布不了：没什么可确认的', async () => {
    const owner = await verifiedPerson('发起人乙')
    const projectId = await newProject(owner, '空项目发布')

    const response = await publish(projectId, owner)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('还没有角色，没什么可确认的')
    // 要把人支回「生意」那一页，而不是只说一句「不行」。
    expect(page).toContain(`/p/${projectId}/model`)
  })

  it('发布 v1 之后，这一版的两本账和各方条款都看得到', async () => {
    const owner = await verifiedPerson('发起人丙')
    const projectId = await newProject(owner, '发布第一版')
    await addParameter(projectId, { label: '场地收入', flow: 'revenue', amountCents: yuan(200_000) })
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })

    const response = await publish(projectId, owner, '按线下 12 月 3 日谈定的条件')
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('published')

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('当前这一版：v1')
    expect(page).toContain('按线下 12 月 3 日谈定的条件')
    expect(page).toContain('房租')
    expect(page).toContain(`data-money="${yuan(200_000)}"`)
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
  })

  it('发布会留下操作记录和项目动态：这是一次写入，不是只读', async () => {
    const owner = await verifiedPerson('发起人丁')
    const projectId = await newProject(owner, '发布要留痕')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    const audit = await database
      .prepare(
        `SELECT COUNT(*) AS n FROM audit_logs
          WHERE target_id = ? AND action = 'project.proposal.publish'`
      )
      .bind(projectId)
      .first<{ n: number }>()
    expect(audit?.n).toBe(1)

    const event = await database
      .prepare(`SELECT summary FROM project_events WHERE project_id = ? AND kind = 'proposal.published'`)
      .bind(projectId)
      .first<{ summary: string }>()
    expect(event?.summary).toContain('v1')
  })

  it('只有发起方能发布：成员提交会被挡回来，并说清为什么', async () => {
    const owner = await verifiedPerson('发起人戊')
    const projectId = await newProject(owner, '成员不能发布')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    const member = await verifiedPerson('普通成员')
    await invite(projectId, owner, member)

    const response = await publish(projectId, member)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你发布不了方案版本')
  })

  it('改动说明超过 500 字不收', async () => {
    const owner = await verifiedPerson('说明太长')
    const projectId = await newProject(owner, '说明太长的项目')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    const response = await publish(projectId, owner, '长'.repeat(501))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('最多 500 字')
  })
})

describe('一经发布不可修改（R5）', () => {
  it('发布之后发起方改了项目的数，已发布那一版不跟着变', async () => {
    const owner = await verifiedPerson('改数的发起人')
    const projectId = await newProject(owner, '快照冻住')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    // 发布之后把房租从 8 万改成 12 万：直接改项目的角色表，就像在「生意」那一页改一样。
    await database
      .prepare(`UPDATE project_roles SET amount_cents = ? WHERE project_id = ?`)
      .bind(yuan(120_000), projectId)
      .run()

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    // 这一页显示的还是 8 万——各方当时点头的就是这个数。
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    expect(page).not.toContain(`data-money="${yuan(120_000)}"`)
  })

  it('数据库层面也改不动：直接改快照会被触发器挡住', async () => {
    const owner = await verifiedPerson('想改快照的人')
    const projectId = await newProject(owner, '快照改不动')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    await expect(
      database
        .prepare(`UPDATE proposal_versions SET content = '{}' WHERE project_id = ?`)
        .bind(projectId)
        .run()
    ).rejects.toThrow()
  })

  it('发布过的版本删不掉：当时确认的是什么必须一直查得到', async () => {
    const owner = await verifiedPerson('想删版本的人')
    const projectId = await newProject(owner, '版本删不掉')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    await expect(
      database.prepare(`DELETE FROM proposal_versions WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow()
  })
})

describe('双确认：认可事和认可利分开问', () => {
  it('两件事分开记，认了一件另一件还在等', async () => {
    const owner = await verifiedPerson('双确认发起人')
    const projectId = await newProject(owner, '分开确认')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    expect((await confirmOne(projectId, owner, 'work')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    // 认可事已认，认可利还在等——这正是分开问的意义：
    // 看得出他是「觉得生意能做但自己这份不合理」，还是反过来。
    expect(page).toContain('已认')
    expect(page).toContain('未认')
    expect(page).toContain('认可利')
  })

  it('两件都认了之后，页面说清下一步是等别人', async () => {
    const owner = await verifiedPerson('全认了的人')
    const projectId = await newProject(owner, '两件都认')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'work')).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'benefit')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('这一版你两件都认了')
    expect(page).toContain('1 / 1 人两件都认了')
  })

  it('同一件事认两次会被挡住', async () => {
    const owner = await verifiedPerson('重复确认的人')
    const projectId = await newProject(owner, '不许认两次')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'work')).status).toBe(303)

    const again = await confirmOne(projectId, owner, 'work')
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('这一件你已经认过了')
  })

  it('确认撤不回：记下就不能改也不能删', async () => {
    const owner = await verifiedPerson('想撤回的人')
    const projectId = await newProject(owner, '确认撤不回')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'work')).status).toBe(303)

    await expect(
      database.prepare(`DELETE FROM proposal_confirmations WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow()
    await expect(
      database
        .prepare(`UPDATE proposal_confirmations SET kind = 'benefit' WHERE project_id = ?`)
        .bind(projectId)
        .run()
    ).rejects.toThrow()
  })

  it('确认是项目里每个人的权利，不是发起方的特权', async () => {
    const owner = await verifiedPerson('发起人己')
    const projectId = await newProject(owner, '成员也能确认')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    const member = await verifiedPerson('要确认的成员')
    await invite(projectId, owner, member)
    expect((await publish(projectId, owner)).status).toBe(303)

    expect((await confirmOne(projectId, member, 'work')).status).toBe(303)
    expect((await confirmOne(projectId, member, 'benefit')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    // 应确认的是全体成员（发起方 + 这位成员），所以是 1 / 2。
    expect(page).toContain('1 / 2 人两件都认了')
  })

  it('认一件不存在的事会被挡住', async () => {
    const owner = await verifiedPerson('乱填的人')
    const projectId = await newProject(owner, '乱填确认')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    const versionId = await currentVersionId(projectId)
    const response = await postForm(
      env,
      `/p/${projectId}/proposal/confirmations`,
      { versionId, kind: '随便认一下', note: '' },
      owner
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('有几栏还没填对')
  })

  it('确认附言超过 200 字不收', async () => {
    const owner = await verifiedPerson('附言太长的人')
    const projectId = await newProject(owner, '附言太长')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    const response = await postForm(
      env,
      `/p/${projectId}/proposal/confirmations`,
      { versionId: await currentVersionId(projectId), kind: 'work', note: '长'.repeat(201) },
      owner
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('最多 200 字')
  })
})

describe('出新版本：确认绑定版本号，所以不用清任何东西', () => {
  it('发布 v2 之后，v1 上的确认不再算数，所有人重新开始', async () => {
    const owner = await verifiedPerson('出新版的人')
    const projectId = await newProject(owner, '出新版本')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'work')).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'benefit')).status).toBe(303)

    expect((await publish(projectId, owner, '房租谈到了 7 万')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('当前这一版：v2')
    // 新版本天然带零条确认——旧确认绑在 v1 上，没有被删，只是不算在 v2 头上。
    expect(page).toContain('0 / 1 人两件都认了')

    const kept = await database
      .prepare(`SELECT COUNT(*) AS n FROM proposal_confirmations WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    // 「他当时确认过 v1」这个事实留着，是凭据。
    expect(kept?.n).toBe(2)
  })

  it('旧版本进历史清单，标明已被顶掉', async () => {
    const owner = await verifiedPerson('看历史的人')
    const projectId = await newProject(owner, '历史版本')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner, '第一版')).status).toBe(303)
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('历史版本')
    expect(page).toContain('第一版')
    expect(page).toContain('已被新版本顶掉')
  })

  it('已经被顶掉的那一版不再接受确认', async () => {
    const owner = await verifiedPerson('认旧版的人')
    const projectId = await newProject(owner, '旧版不能认')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    const oldVersionId = await currentVersionId(projectId)
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)

    const response = await confirmOne(projectId, owner, 'work', oldVersionId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到要操作的那一版')
  })

  it('发布新版本前，页面提醒已经认过的人要重新表态', async () => {
    const owner = await verifiedPerson('要再发一版的人')
    const projectId = await newProject(owner, '提醒重新确认')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'work')).status).toBe(303)
    expect((await confirmOne(projectId, owner, 'benefit')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('发布新版本会让所有人重新确认')
    expect(page).toContain('发布 v2')
  })
})

describe('快照里的内容显示得全', () => {
  it('规模、多方分担、没人承担的角色，都在这一版里看得到', async () => {
    const owner = await verifiedPerson('内容显示齐全')
    const projectId = await newProject(owner, '快照内容')
    // 一个量：发布之后要能看出「这一版是按什么体量算的」。
    await database.batch([
      insertQuantityStatement(database, projectId, {
        key: 'courts',
        label: '场地数',
        unit: '片',
        baseValue: 6,
        currentValue: 6,
        position: 0
      })
    ])
    await addParameter(projectId, { label: '场地收入', flow: 'revenue', amountCents: yuan(200_000) })
    // 一个由两方分担的角色，一个没人承担的角色。
    const shared = await addRole(projectId, { name: '房租', amountCents: yuan(80_000), priority: 10 })
    await addRole(projectId, { name: '教练', amountCents: yuan(20_000), priority: 20 })

    const first = await invite(projectId, owner, await verifiedPerson('房东老张'))
    const second = await invite(projectId, owner, await verifiedPerson('房东老李'))
    for (const [subjectId, units] of [
      [first, '6'],
      [second, '4']
    ] as const) {
      expect(
        (
          await postForm(
            env,
            `/p/${projectId}/roles/participations`,
            { roleId: shared, subjectId, units, note: '' },
            owner
          )
        ).status
      ).toBe(303)
    }

    expect((await publish(projectId, owner)).status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    // 规模。
    expect(page).toContain('场地数')
    expect(page).toContain('片')
    // 两方分担时写明各自几份；一方独占时只写名字。
    expect(page).toContain('房东老张 6 份')
    expect(page).toContain('房东老李 4 份')
    // 没人承担的那一项也要如实写出来，不能悄悄略过。
    expect(page).toContain('还没有人承担')
  })
})

describe('分配段照三类投资权益写进这一版（DR-061）', () => {
  /** 加一个分配段的角色，每一份带 equityUnits 股。 */
  async function addHolder(projectId: string, name: string, equityUnits: number): Promise<string> {
    await database.batch([
      insertRoleStatement(database, projectId, {
        name,
        category: 'coordination',
        stage: 'distribution',
        reward: 'residual',
        amountCents: null,
        perMille: null,
        base: null,
        weight: 1,
        priority: 30,
        contribution: '牵头',
        benefit: '持股',
        basis: '持股',
        origin: 'added',
        position: 1,
        lends: false,
        shareUnits: 0,
        equityUnits
      })
    ])
    const row = await database
      .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
      .bind(projectId, name)
      .first<{ id: string }>()
    return row?.id ?? ''
  }

  it('持股的一方：这一期付 0，写明按持股对应多少、留在项目里；合计和结算是同一个算法', async () => {
    const owner = await verifiedPerson('持股的发起人')
    const projectId = await newProject(owner, '快照里的股东')
    await addParameter(projectId, { label: '场地收入', flow: 'revenue', amountCents: yuan(200_000) })
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000), priority: 10 })
    const holder = await addHolder(projectId, '发起方', 1)
    const guest = await invite(projectId, owner, await verifiedPerson('股东老王'))
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/roles/participations`,
          { roleId: holder, subjectId: guest, units: '1', note: '' },
          owner
        )
      ).status
    ).toBe(303)

    expect((await publish(projectId, owner)).status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    // 手算：收入 20 万 − 房租 8 万 = 12 万。没有债务和收入分成，12 万全归股东，留在项目里。
    expect(page).toContain('data-snapshot-share="0"')
    expect(page).toContain(`data-snapshot-equity="${yuan(120_000)}"`)
    expect(page).toContain('股东老王（持股对应 ¥120,000.00，留在项目里）')
    expect(page).toContain('持 1 股（共 1 股）：这一期不付，归股东的钱留在项目里')
  })

  it('投资权益没填齐：这一版发不出去，逐条说清差什么；补齐之后发得出去', async () => {
    const owner = await verifiedPerson('权益没填的发起人')
    const projectId = await newProject(owner, '权益没填齐发不了')
    await addParameter(projectId, { label: '场地收入', flow: 'revenue', amountCents: yuan(200_000) })
    const holder = await addHolder(projectId, '发起方', 0)

    const blocked = await publish(projectId, owner)
    expect(blocked.status).toBe(422)
    const page = await blocked.text()
    expect(page).toContain('投资权益还没有填齐，这一版先发不了。')
    expect(page).toContain('还没有哪个角色持股：项目的资产和剩余利益没有归属。')
    expect(page).toContain('「发起方」在分配段，但一份不带任何投资权益。')
    // 一版都没有发出去。往后每个阶段都要有一版生效的方案，所以项目也推不过去。
    const versions = await database
      .prepare(`SELECT COUNT(*) AS n FROM proposal_versions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(versions?.n).toBe(0)

    // 走「生意」那一页的真实入口补上权益，就发得出去了。
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/model/roles/rights`,
          { roleId: holder, shareUnits: '0', equityUnits: '1' },
          owner
        )
      ).status
    ).toBe(303)
    expect((await publish(projectId, owner)).status).toBe(303)
  })
})

describe('待补的参数带着窟窿发布时要让人看见（R10）', () => {
  it('这一版里有待补的参数，确认之前会被提醒', async () => {
    const owner = await verifiedPerson('带窟窿发布的人')
    const projectId = await newProject(owner, '有待补的方案')
    await addParameter(projectId, { label: '水电费', flow: 'cost', amountCents: 0, source: 'todo' })
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, owner)).text()
    expect(page).toContain('有「待补」的参数')
    expect(page).toContain('待补不当作零')
  })
})

describe('看得到和改得了是两件事（R12、R13）', () => {
  it('只看得到摘要的路人打不开这一页', async () => {
    const owner = await verifiedPerson('发起方防路人')
    const projectId = await newProject(owner, '路人看不到方案')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    expect((await publish(projectId, owner)).status).toBe(303)
    const stranger = await verifiedPerson('路过的人')

    // 摘要看得到。
    expect((await getPage(env, `/p/${projectId}`, stranger)).status).toBe(200)
    // 方案看不到。
    expect((await getPage(env, `/p/${projectId}/proposal`, stranger)).status).toBe(404)
  })

  it('成员看得到全部内容，但没有发布入口', async () => {
    const owner = await verifiedPerson('发起方配成员')
    const projectId = await newProject(owner, '成员只能看和认')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    const member = await verifiedPerson('只看的成员')
    await invite(projectId, owner, member)
    expect((await publish(projectId, owner)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/proposal`, member)).text()
    // 全透明：这一版的数他全看得到（R12）。
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    // 但发布不了（R13）。
    expect(page).not.toContain('发布方案版本')
    // 确认得了——这是他的权利。
    expect(page).toContain('对 v1 表态')
  })

  it('项目不存在、没登录，一律「页面不存在」', async () => {
    const gone = '00000000-0000-4000-8000-000000000000'
    const someone = await verifiedPerson('随便一个人')
    expect((await getPage(env, `/p/${gone}/proposal`, someone)).status).toBe(404)
    expect((await getPage(env, `/p/${gone}/proposal`)).status).toBe(404)
  })

  it('没登录就提交，跳到登录页（表单用 303，不让浏览器重发一次）', async () => {
    const owner = await verifiedPerson('发起方测未登录')
    const projectId = await newProject(owner, '未登录提交方案')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    const published = await postForm(env, `/p/${projectId}/proposal/versions`, { summary: '' })
    expect(published.status).toBe(303)
    expect(published.headers.get('location') ?? '').toContain('/login')

    const confirmed = await postForm(env, `/p/${projectId}/proposal/confirmations`, {
      versionId: '00000000-0000-4000-8000-000000000000',
      kind: 'work',
      note: ''
    })
    expect(confirmed.status).toBe(303)
    expect(confirmed.headers.get('location') ?? '').toContain('/login')
  })
})
