/**
 * 项目页 · 结算的网址测试：从应用入口发真实请求，走到分钱为止的完整一条路。
 *
 * 这一份守着六件事：
 *
 *   一、**和 B06 用的是同一个引擎。** 喂这一期真实的收入成本进去，
 *      算出来的各方应得，和当初按计划数算出来的口径完全一致。
 *
 *   二、R3 一行参与一行分账。一人两角就是两行，分开算、分开确认、分开付。
 *
 *   三、R7 各方之和严格等于分出去的总额；成本段先结，分配段只按投资权益拿钱（DR-059）。
 *
 *   四、**认不认只有本人说了算**；有一行提异议，整一期都分不了。
 *
 *   五、R8 **台账只追加**：改不了、删不掉，余额由流水加减算出来。
 *
 *   六、核算之后数就冻住；退回重算会把之前的确认一并作废。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  insertRoleStatement,
  setDebtTermsStatement,
  setShareTermsStatement
} from '../../../src/features/model/repo'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { placeAtStage } from '../../support/stage'
import { signInStaff, signInVerifiedPerson } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string

let phoneCounter = 0
/** 每个测试用户一个号码。运营人员用 139 段，不和这里撞号。 */
function nextPhone(): string {
  phoneCounter += 1
  return `132${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

type Person = { cookie: string; subjectId: string }

/** 注册一个已实名、已开户的人。收款要求「已开户」（payout.receive）。 */
async function onboardedPerson(legalName: string): Promise<Person> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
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
  await database.prepare(`UPDATE subjects SET level = 'onboarded' WHERE id = ?`).bind(row.id).run()
  return { cookie, subjectId: row.id }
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
  // 结算只在「运营」阶段办（DR-050）。这里测的是结算本身，所以直接把项目摆到那个阶段。
  await placeAtStage(database, id, 'operating')
  return id
}

/**
 * 加一个角色。
 * @param reward fixed 固定金额（房东，成本段）；residual 是分配段的投资人——结算时不看这个收益形式，
 *   只看它带的投资权益（DR-059）
 */
async function addRole(
  projectId: string,
  input: {
    name: string
    category: 'capital' | 'resource'
    reward: 'fixed' | 'residual'
    amountCents?: number
    weight?: number
    priority?: number
    /** 一份带什么投资权益。不给的话：分配段的角色带 1 份收入分成和 1 股，成本段的不带。 */
    lends?: boolean
    shareUnits?: number
    equityUnits?: number
    /** 收入分成合计分可分配收入的千分之几。不给就是 1000。 */
    sharePerMille?: number
    /** 收入分成的总份数。不给就是 1。 */
    shareTotalUnits?: number
  }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: input.category,
      stage: input.reward === 'fixed' ? 'cost' : 'distribution',
      reward: input.reward,
      amountCents: input.amountCents ?? null,
      perMille: null,
      base: null,
      weight: input.weight ?? null,
      priority: input.priority ?? 10,
      contribution: '线下谈定',
      benefit: '按约定拿',
      basis: '线下谈定的条款',
      origin: 'added',
      position: 0,
      lends: input.lends ?? false,
      // 分钱的角色只按投资权益拿钱（DR-059）：这里的投资人一份带 1 份收入分成和 1 股。
      shareUnits: input.shareUnits ?? (input.reward === 'residual' ? 1 : 0),
      equityUnits: input.equityUnits ?? (input.reward === 'residual' ? 1 : 0)
    }),
    // 收入分成定成可分配收入的 100%，总份数照这个项目里认掉的份数给。
    ...((input.shareUnits ?? (input.reward === 'residual' ? 1 : 0)) > 0
      ? [
          setShareTermsStatement(
            database,
            projectId,
            { perMille: input.sharePerMille ?? 1000, totalUnits: input.shareTotalUnits ?? 1 },
            new Date().toISOString()
          )
        ]
      : [])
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

async function invite(projectId: string, ownerCookie: string, guestCookie: string): Promise<void> {
  expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)).status).toBe(303)
  const row = await database
    .prepare(
      `SELECT code FROM project_invites
        WHERE project_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ code: string }>()
  expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, guestCookie)).status).toBe(303)
}

async function assign(
  projectId: string,
  ownerCookie: string,
  roleId: string,
  subjectId: string,
  units = '1'
): Promise<void> {
  const response = await postForm(
    env,
    `/p/${projectId}/roles/participations`,
    { roleId, subjectId, units, note: '' },
    ownerCookie
  )
  expect(response.status).toBe(303)
}

async function openPeriod(projectId: string, cookie: string, label: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/periods`, { label }, cookie)
}

async function record(
  projectId: string,
  cookie: string,
  periodId: string,
  revenueYuan: string,
  costYuan: string,
  source = '门店导出'
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/settlement/figures`,
    { periodId, revenueYuan, costYuan, source },
    cookie
  )
}

async function compute(projectId: string, cookie: string, periodId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/compute`, { periodId }, cookie)
}

async function respond(
  projectId: string,
  cookie: string,
  payoutId: string,
  agree: boolean,
  note = ''
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/settlement/respond`,
    { payoutId, agree: agree ? 'yes' : 'no', note },
    cookie
  )
}

async function settle(projectId: string, cookie: string, periodId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/settle`, { periodId }, cookie)
}

async function reopen(projectId: string, cookie: string, periodId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/reopen`, { periodId }, cookie)
}

/** 提出一次分红（填金额）或者清算（不填）。 */
async function propose(
  projectId: string,
  cookie: string | undefined,
  kind: 'dividend' | 'liquidation',
  amountYuan = '',
  note = ''
): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/resolutions`, { kind, amountYuan, note }, cookie)
}

/** 股东对分红或清算里自己那一行表态。 */
async function respondLine(
  projectId: string,
  cookie: string,
  lineId: string,
  agree: boolean,
  note = ''
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/settlement/resolutions/respond`,
    { lineId, agree: agree ? 'yes' : 'no', note },
    cookie
  )
}

async function withdrawResolution(projectId: string, cookie: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/resolutions/withdraw`, {}, cookie)
}

async function executeResolution(projectId: string, cookie: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/settlement/resolutions/execute`, {}, cookie)
}

type ResolutionLine = { id: string; claim: string; units: number; amount_cents: number; status: string }
/** 等着确认的那一次里，某个人的各行。 */
async function openLinesOf(projectId: string, subjectId: string): Promise<ResolutionLine[]> {
  const result = await database
    .prepare(
      `SELECT l.id, l.claim, l.units, l.amount_cents, l.status
         FROM equity_resolution_lines AS l
         JOIN equity_resolutions AS r ON r.id = l.resolution_id
        WHERE l.project_id = ? AND l.subject_id = ? AND r.status = 'proposed'
        ORDER BY l.claim`
    )
    .bind(projectId, subjectId)
    .all<ResolutionLine>()
  return result.results
}

type Resolution = { kind: string; amount_cents: number; status: string; void_reason: string }
/** 这个项目的全部决议，早的在前。 */
async function resolutionsOf(projectId: string): Promise<Resolution[]> {
  const result = await database
    .prepare(
      `SELECT kind, amount_cents, status, void_reason FROM equity_resolutions
        WHERE project_id = ? ORDER BY created_at, rowid`
    )
    .bind(projectId)
    .all<Resolution>()
  return result.results
}

/** 不属于哪一期的付款（分红、清算）：性质和金额，按性质排。 */
async function resolutionEntries(projectId: string): Promise<[string, number][]> {
  const result = await database
    .prepare(
      `SELECT nature, amount_cents FROM ledger_entries
        WHERE project_id = ? AND period_id IS NULL AND kind = 'payout' ORDER BY nature`
    )
    .bind(projectId)
    .all<{ nature: string; amount_cents: number }>()
  return result.results.map((row) => [row.nature, row.amount_cents])
}

async function stageOf(projectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT stage FROM projects WHERE id = ?`)
    .bind(projectId)
    .first<{ stage: string }>()
  return String(row?.stage)
}

/** 当前这一期的编号。 */
async function currentPeriod(projectId: string): Promise<string> {
  const row = await database
    .prepare(
      `SELECT id FROM settlement_periods
        WHERE project_id = ? AND status <> 'settled' ORDER BY sequence DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('现在没有进行中的结算期')
  }
  return row.id
}

/** 某个人在这一期那一行分账的编号。 */
async function payoutOf(periodId: string, subjectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT id FROM payout_lines WHERE period_id = ? AND subject_id = ? LIMIT 1`)
    .bind(periodId, subjectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这一行分账')
  }
  return row.id
}

/**
 * 摆好一个「可以结算」的项目：
 *   房东  固定金额 8 万，成本段，先结
 *   投资人 分配段，一份带 1 份收入分成（合计 100%）和 1 股
 * 一期开着，等着录数。
 */
async function readyProject(name: string): Promise<{
  projectId: string
  owner: Person
  landlord: Person
  investor: Person
  periodId: string
}> {
  const owner = await onboardedPerson('发起人')
  const projectId = await newProject(owner.cookie, name)
  const landlordRole = await addRole(projectId, {
    name: '房东',
    category: 'resource',
    reward: 'fixed',
    amountCents: yuan(80_000),
    priority: 10
  })
  const investorRole = await addRole(projectId, {
    name: '投资人',
    category: 'capital',
    reward: 'residual',
    weight: 1,
    priority: 20
  })

  const landlord = await onboardedPerson('出场地的人')
  await invite(projectId, owner.cookie, landlord.cookie)
  await assign(projectId, owner.cookie, landlordRole, landlord.subjectId)

  const investor = await onboardedPerson('出钱的人')
  await invite(projectId, owner.cookie, investor.cookie)
  await assign(projectId, owner.cookie, investorRole, investor.subjectId)

  expect((await openPeriod(projectId, owner.cookie, '2027 年 3 月')).status).toBe(303)
  return { projectId, owner, landlord, investor, periodId: await currentPeriod(projectId) }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000041')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('开期与录数', () => {
  it('开完一期之后页面上出现它，状态是「录数据」', async () => {
    const { projectId, owner } = await readyProject('开一期')
    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('2027 年 3 月')
    expect(page).toContain('这一期实际收入')
  })

  it('上一期没走完，开不了下一期', async () => {
    const { projectId, owner } = await readyProject('一次只开一期')
    const response = await openPeriod(projectId, owner.cookie, '2027 年 4 月')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('上一期还没结算完')
  })

  it('只有发起方能开期', async () => {
    const { projectId, investor } = await readyProject('成员开不了期')
    const response = await openPeriod(projectId, investor.cookie, '2027 年 4 月')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })

  it('期次名称是空的时候当场拦住', async () => {
    const owner = await onboardedPerson('没填名字的发起人')
    const projectId = await newProject(owner.cookie, '期次没名字')
    const response = await openPeriod(projectId, owner.cookie, '   ')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('给这一期起个名字')
  })

  it('录数之后页面显示收入、成本、经营结余三个数（R9）', async () => {
    const { projectId, owner, periodId } = await readyProject('录数')
    expect((await record(projectId, owner.cookie, periodId, '300000', '100000')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain(`data-money="${yuan(300_000)}"`)
    expect(page).toContain(`data-money="${yuan(100_000)}"`)
    // 经营结余 = 30 万 - 10 万 = 20 万。三个数分开显示。可分配收入和本期归股东要核算之后才有。
    expect(page).toContain(`data-money="${yuan(200_000)}"`)
    expect(page).toContain('门店导出')
  })

  it('一分钱没收到也录得进去——那也是事实', async () => {
    const { projectId, owner, periodId } = await readyProject('零收入')
    expect((await record(projectId, owner.cookie, periodId, '0', '0')).status).toBe(303)

    const row = await database
      .prepare(`SELECT revenue_cents FROM settlement_periods WHERE id = ?`)
      .bind(periodId)
      .first<{ revenue_cents: number }>()
    expect(row?.revenue_cents).toBe(0)
  })

  it('收入填负数时当场拦住，并说清该怎么办', async () => {
    const { projectId, owner, periodId } = await readyProject('负收入')
    const response = await record(projectId, owner.cookie, periodId, '-100', '0')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('记一笔冲正')
  })

  it('只有发起方能录数', async () => {
    const { projectId, investor, periodId } = await readyProject('成员录不了数')
    const response = await record(projectId, investor.cookie, periodId, '1000', '0')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })
})

describe('按合约核算：和签约时同一套算法', () => {
  it('成本段先结，分配段按投资权益分（R7、DR-059）', async () => {
    const { projectId, owner, landlord, investor, periodId } = await readyProject('正常核算')
    // 收入 30 万、成本 10 万 → 可分配收入 20 万。
    // 房东是成本段固定 8 万；投资人带全部的收入分成（100%），所以拿到全部 20 万。
    expect((await record(projectId, owner.cookie, periodId, '300000', '100000')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, periodId)).status).toBe(303)

    const rows = await database
      .prepare(`SELECT subject_id, stage, amount_cents, basis FROM payout_lines WHERE period_id = ?`)
      .bind(periodId)
      .all<{ subject_id: string; stage: string; amount_cents: number; basis: string }>()
    expect(rows.results).toHaveLength(2)

    const rent = rows.results.find((row) => row.subject_id === landlord.subjectId)
    expect(rent?.stage).toBe('cost')
    expect(rent?.amount_cents).toBe(yuan(80_000))

    const residual = rows.results.find((row) => row.subject_id === investor.subjectId)
    expect(residual?.stage).toBe('distribution')
    // 可分配收入 20 万，房东在成本段已经结掉了，收入分成是它的 100%。
    expect(residual?.amount_cents).toBe(yuan(200_000))
    // 每一行都写明凭什么——只给数字人没法核对。
    expect(residual?.basis).not.toBe('')
  })

  it('这一期没赚到钱时，房东照样拿租金，投资人分到零', async () => {
    const { projectId, owner, landlord, investor, periodId } = await readyProject('亏的一期')
    // 收入 5 万、成本 8 万 → 可分配是负的。
    expect((await record(projectId, owner.cookie, periodId, '50000', '80000')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, periodId)).status).toBe(303)

    const rent = await database
      .prepare(`SELECT amount_cents FROM payout_lines WHERE period_id = ? AND subject_id = ?`)
      .bind(periodId, landlord.subjectId)
      .first<{ amount_cents: number }>()
    // 房东不承担经营结果：这一期亏了，租金该是多少还是多少。
    expect(rent?.amount_cents).toBe(yuan(80_000))

    const residual = await database
      .prepare(`SELECT amount_cents FROM payout_lines WHERE period_id = ? AND subject_id = ?`)
      .bind(periodId, investor.subjectId)
      .first<{ amount_cents: number }>()
    // 收入分成「有就分，没有就不分」——这一期没有可分配收入，就是零。这正是他当初要看清楚的风险。
    expect(residual?.amount_cents).toBe(0)

    // 那一行仍然在：「这一期你分到 0」和「这一期没有你」是两件事。
    const page = await (await getPage(env, `/p/${projectId}/settlement`, investor.cookie)).text()
    expect(page).toContain('不是漏了你')
  })

  it('一个人既是房东又是投资人：两行，分开算（R3）', async () => {
    const owner = await onboardedPerson('一人两角的发起人')
    const projectId = await newProject(owner.cookie, '一人两角结算')
    const landlordRole = await addRole(projectId, {
      name: '房东',
      category: 'resource',
      reward: 'fixed',
      amountCents: yuan(80_000),
      priority: 10
    })
    const investorRole = await addRole(projectId, {
      name: '投资人',
      category: 'capital',
      reward: 'residual',
      weight: 1,
      priority: 20
    })
    const both = await onboardedPerson('又出场地又出钱的人')
    await invite(projectId, owner.cookie, both.cookie)
    await assign(projectId, owner.cookie, landlordRole, both.subjectId)
    await assign(projectId, owner.cookie, investorRole, both.subjectId)

    expect((await openPeriod(projectId, owner.cookie, '第一期')).status).toBe(303)
    const periodId = await currentPeriod(projectId)
    expect((await record(projectId, owner.cookie, periodId, '300000', '100000')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, periodId)).status).toBe(303)

    const rows = await database
      .prepare(
        `SELECT stage, amount_cents FROM payout_lines
          WHERE period_id = ? AND subject_id = ? ORDER BY stage`
      )
      .bind(periodId, both.subjectId)
      .all<{ stage: string; amount_cents: number }>()
    // 两行，不合并：一笔是有保障的租金，一笔随生意浮动，风险完全不同。
    expect(rows.results).toHaveLength(2)
    expect(rows.results.map((row) => row.stage)).toEqual(['cost', 'distribution'])
  })

  it('两个投资人按份数分（R2）', async () => {
    const owner = await onboardedPerson('两个投资人的发起人')
    const projectId = await newProject(owner.cookie, '六四分')
    const investorRole = await addRole(projectId, {
      name: '投资人',
      category: 'capital',
      reward: 'residual',
      weight: 1,
      priority: 20,
      shareTotalUnits: 10
    })
    const first = await onboardedPerson('占六份的人')
    const second = await onboardedPerson('占四份的人')
    await invite(projectId, owner.cookie, first.cookie)
    await invite(projectId, owner.cookie, second.cookie)
    await assign(projectId, owner.cookie, investorRole, first.subjectId, '6')
    await assign(projectId, owner.cookie, investorRole, second.subjectId, '4')

    expect((await openPeriod(projectId, owner.cookie, '第一期')).status).toBe(303)
    const periodId = await currentPeriod(projectId)
    expect((await record(projectId, owner.cookie, periodId, '100000', '0')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, periodId)).status).toBe(303)

    const rows = await database
      .prepare(`SELECT subject_id, amount_cents FROM payout_lines WHERE period_id = ?`)
      .bind(periodId)
      .all<{ subject_id: string; amount_cents: number }>()
    const a = rows.results.find((row) => row.subject_id === first.subjectId)
    const b = rows.results.find((row) => row.subject_id === second.subjectId)
    expect(a?.amount_cents).toBe(yuan(60_000))
    expect(b?.amount_cents).toBe(yuan(40_000))
    // R7：各方之和严格等于总额，一分不多一分不少。
    expect((a?.amount_cents ?? 0) + (b?.amount_cents ?? 0)).toBe(yuan(100_000))
  })

  it('还没有人承担角色时算不出分账单', async () => {
    const owner = await onboardedPerson('没人承担的发起人')
    const projectId = await newProject(owner.cookie, '没人承担')
    await addRole(projectId, {
      name: '房东',
      category: 'resource',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    expect((await openPeriod(projectId, owner.cookie, '第一期')).status).toBe(303)
    const periodId = await currentPeriod(projectId)

    const response = await compute(projectId, owner.cookie, periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('还没有人承担角色')
  })

  it('核算之后经营数据就冻住了', async () => {
    const { projectId, owner, periodId } = await readyProject('核算后冻住')
    expect((await record(projectId, owner.cookie, periodId, '300000', '100000')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, periodId)).status).toBe(303)

    const response = await record(projectId, owner.cookie, periodId, '999999', '0')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经核算过了')

    // 数据库层面也拦着。
    await expect(
      database.prepare(`UPDATE settlement_periods SET revenue_cents = 1 WHERE id = ?`).bind(periodId).run()
    ).rejects.toThrow(/frozen once the period has been computed/i)
  })

  it('只有发起方能核算', async () => {
    const { projectId, owner, investor, periodId } = await readyProject('成员核算不了')
    expect((await record(projectId, owner.cookie, periodId, '300000', '100000')).status).toBe(303)
    const response = await compute(projectId, investor.cookie, periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })
})

describe('认不认只有本人说了算', () => {
  async function computed(name: string) {
    const ready = await readyProject(name)
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    return ready
  }

  it('本人认可自己那一行', async () => {
    const { projectId, landlord, periodId } = await computed('本人认可')
    const payoutId = await payoutOf(periodId, landlord.subjectId)
    expect((await respond(projectId, landlord.cookie, payoutId, true)).status).toBe(303)

    const row = await database
      .prepare(`SELECT status FROM payout_lines WHERE id = ?`)
      .bind(payoutId)
      .first<{ status: string }>()
    expect(row?.status).toBe('confirmed')
  })

  it('发起方替不了别人认这笔账', async () => {
    const { projectId, owner, landlord, periodId } = await computed('发起方替不了')
    const payoutId = await payoutOf(periodId, landlord.subjectId)

    const response = await respond(projectId, owner.cookie, payoutId, true)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有本人说了算')

    const row = await database
      .prepare(`SELECT status FROM payout_lines WHERE id = ?`)
      .bind(payoutId)
      .first<{ status: string }>()
    expect(row?.status).toBe('pending')
  })

  it('提异议会把理由记下来', async () => {
    const { projectId, landlord, periodId } = await computed('提异议')
    const payoutId = await payoutOf(periodId, landlord.subjectId)
    expect(
      (await respond(projectId, landlord.cookie, payoutId, false, '这一期应该还有三天的滞纳金')).status
    ).toBe(303)

    const row = await database
      .prepare(`SELECT status, note FROM payout_lines WHERE id = ?`)
      .bind(payoutId)
      .first<{ status: string; note: string }>()
    expect(row?.status).toBe('disputed')
    expect(row?.note).toContain('滞纳金')
  })

  it('认可之后还能改成异议——钱没付之前都来得及', async () => {
    const { projectId, landlord, periodId } = await computed('改主意')
    const payoutId = await payoutOf(periodId, landlord.subjectId)
    expect((await respond(projectId, landlord.cookie, payoutId, true)).status).toBe(303)
    expect((await respond(projectId, landlord.cookie, payoutId, false, '再看了一遍，不对')).status).toBe(303)

    const row = await database
      .prepare(`SELECT status FROM payout_lines WHERE id = ?`)
      .bind(payoutId)
      .first<{ status: string }>()
    expect(row?.status).toBe('disputed')
  })

  it('异议理由太长时当场拦住', async () => {
    const { projectId, landlord, periodId } = await computed('理由太长')
    const payoutId = await payoutOf(periodId, landlord.subjectId)
    const response = await respond(projectId, landlord.cookie, payoutId, false, 'x'.repeat(501))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('最多 500 字')
  })

  it('编号格式不对时当场拦住', async () => {
    const { projectId, landlord } = await computed('编号不对')
    const response = await respond(projectId, landlord.cookie, '不是编号', true)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一期')
  })
})

describe('执行分配：有一个人有异议就全期付不了', () => {
  async function allConfirmed(name: string) {
    const ready = await readyProject(name)
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    for (const person of [ready.landlord, ready.investor]) {
      const payoutId = await payoutOf(ready.periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
    return ready
  }

  it('全都认可之后付得出去，并记进台账', async () => {
    const { projectId, owner, periodId } = await allConfirmed('全都认可')
    expect((await settle(projectId, owner.cookie, periodId)).status).toBe(303)

    const period = await database
      .prepare(`SELECT status FROM settlement_periods WHERE id = ?`)
      .bind(periodId)
      .first<{ status: string }>()
    expect(period?.status).toBe('settled')

    const paid = await database
      .prepare(`SELECT COUNT(*) AS n FROM payout_lines WHERE period_id = ? AND status = 'paid'`)
      .bind(periodId)
      .first<{ n: number }>()
    expect(paid?.n).toBe(2)

    // 台账：一笔收入进来，两笔分配出去。
    const entries = await database
      .prepare(`SELECT direction, kind, amount_cents FROM ledger_entries WHERE project_id = ?`)
      .bind(projectId)
      .all<{ direction: string; kind: string; amount_cents: number }>()
    const income = entries.results.filter((row) => row.kind === 'revenue')
    const payouts = entries.results.filter((row) => row.kind === 'payout')
    expect(income).toHaveLength(1)
    expect(income[0]?.amount_cents).toBe(yuan(300_000))
    expect(payouts).toHaveLength(2)
    expect(payouts.reduce((sum, row) => sum + row.amount_cents, 0)).toBe(yuan(280_000))
  })

  it('台账上每一笔带着钱的性质：房东的租金是经营成本，投资人拿的是收入分成，两样分开记', async () => {
    const { projectId, owner, periodId } = await allConfirmed('钱的性质')
    expect((await settle(projectId, owner.cookie, periodId)).status).toBe(303)

    const entries = await database
      .prepare(
        `SELECT kind, nature, amount_cents AS cents FROM ledger_entries WHERE project_id = ? ORDER BY nature`
      )
      .bind(projectId)
      .all<{ kind: string; nature: string; cents: number }>()
    expect(entries.results).toEqual([
      { kind: 'payout', nature: 'cost', cents: yuan(80_000) },
      { kind: 'expense', nature: 'expense', cents: yuan(20_000) },
      { kind: 'revenue', nature: 'revenue', cents: yuan(300_000) },
      { kind: 'payout', nature: 'share', cents: yuan(200_000) }
    ])

    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('data-entry-nature="cost"')
    expect(page).toContain('经营成本')
    expect(page).toContain('data-entry-nature="share"')
    expect(page).toContain('收入分成')
    expect(page).toContain('data-entry-nature="revenue"')
    expect(page).toContain('data-entry-nature="expense"')
    // 这个项目没有借款。
    expect(page).toContain('data-borrowed="0"')
  })

  it('余额由台账加减算出来：进 30 万，分给各方 28 万，付给项目外 2 万，剩 0', async () => {
    const { projectId, owner, periodId } = await allConfirmed('余额推算')
    expect((await settle(projectId, owner.cookie, periodId)).status).toBe(303)

    // 录的成本 10 万里，8 万是房东的租金（在分账单上），剩下 2 万是付给项目外的。
    // 这 2 万也是真的出去了，记一笔「经营支出」（DR-050）。以前不记，账上就凭空多出 2 万。
    const expense = await database
      .prepare(
        `SELECT direction, amount_cents AS cents, period_id FROM ledger_entries
          WHERE project_id = ? AND kind = 'expense'`
      )
      .bind(projectId)
      .all<{ direction: string; cents: number; period_id: string }>()
    expect(expense.results).toEqual([{ direction: 'out', cents: yuan(20_000), period_id: periodId }])

    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('data-balance="0"')
    expect(page).toContain('经营支出')
  })

  it('录的成本没超过成本段角色拿的钱时，不记经营支出', async () => {
    const ready = await readyProject('没有项目外支出')
    // 成本 8 万，正好是房东的租金：没有付给项目外的部分。
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '80000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    for (const person of [ready.landlord, ready.investor]) {
      const payoutId = await payoutOf(ready.periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const kinds = await database
      .prepare(`SELECT kind FROM ledger_entries WHERE project_id = ? ORDER BY kind`)
      .bind(ready.projectId)
      .all<{ kind: string }>()
    expect(kinds.results.map((row) => row.kind)).toEqual(['payout', 'payout', 'revenue'])
  })

  it('有一行提异议，整一期都分不了', async () => {
    const ready = await readyProject('有异议')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const landlordPayout = await payoutOf(ready.periodId, ready.landlord.subjectId)
    const investorPayout = await payoutOf(ready.periodId, ready.investor.subjectId)
    expect(
      (await respond(ready.projectId, ready.landlord.cookie, landlordPayout, false, '不对')).status
    ).toBe(303)
    expect((await respond(ready.projectId, ready.investor.cookie, investorPayout, true)).status).toBe(303)

    const response = await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('有人对分账有异议')

    // 一分钱都没动：分账是个整体。
    const entries = await database
      .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE project_id = ?`)
      .bind(ready.projectId)
      .first<{ n: number }>()
    expect(entries?.n).toBe(0)
  })

  it('还有人没表态时付不了', async () => {
    const ready = await readyProject('有人没表态')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const payoutId = await payoutOf(ready.periodId, ready.landlord.subjectId)
    expect((await respond(ready.projectId, ready.landlord.cookie, payoutId, true)).status).toBe(303)

    const response = await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('还有人没确认')
  })

  it('还没核算就执行分配，被挡住', async () => {
    const { projectId, owner, periodId } = await readyProject('还没核算就分')
    const response = await settle(projectId, owner.cookie, periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('不在确认中')
  })

  it('结算完的那一期改不动了', async () => {
    const { projectId, owner, periodId } = await allConfirmed('结算后锁死')
    expect((await settle(projectId, owner.cookie, periodId)).status).toBe(303)

    await expect(
      database.prepare(`UPDATE settlement_periods SET label = '改一下' WHERE id = ?`).bind(periodId).run()
    ).rejects.toThrow(/settled period cannot be modified/i)
  })

  it('付过的那一行改不动，也删不掉', async () => {
    const { projectId, owner, landlord, periodId } = await allConfirmed('付过就定了')
    expect((await settle(projectId, owner.cookie, periodId)).status).toBe(303)
    const payoutId = await payoutOf(periodId, landlord.subjectId)

    await expect(
      database.prepare(`UPDATE payout_lines SET status = 'pending' WHERE id = ?`).bind(payoutId).run()
    ).rejects.toThrow(/paid payout line cannot be modified/i)
    await expect(
      database.prepare(`DELETE FROM payout_lines WHERE id = ?`).bind(payoutId).run()
    ).rejects.toThrow(/cannot be deleted/i)
  })

  it('分完一期之后能开下一期', async () => {
    const { projectId, owner, periodId } = await allConfirmed('开第二期')
    expect((await settle(projectId, owner.cookie, periodId)).status).toBe(303)
    expect((await openPeriod(projectId, owner.cookie, '2027 年 4 月')).status).toBe(303)

    const row = await database
      .prepare(`SELECT sequence FROM settlement_periods WHERE project_id = ? ORDER BY sequence DESC LIMIT 1`)
      .bind(projectId)
      .first<{ sequence: number }>()
    expect(row?.sequence).toBe(2)
  })

  it('只有发起方能执行分配', async () => {
    const { projectId, investor, periodId } = await allConfirmed('成员分不了')
    const response = await settle(projectId, investor.cookie, periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })
})

describe('退回重算', () => {
  it('退回之后数能改了，之前的确认一并作废', async () => {
    const ready = await readyProject('退回重算')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const payoutId = await payoutOf(ready.periodId, ready.landlord.subjectId)
    expect((await respond(ready.projectId, ready.landlord.cookie, payoutId, true)).status).toBe(303)

    expect((await reopen(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const period = await database
      .prepare(`SELECT status, snapshot FROM settlement_periods WHERE id = ?`)
      .bind(ready.periodId)
      .first<{ status: string; snapshot: string }>()
    expect(period?.status).toBe('collecting')
    // 快照一并清掉：留着一份不作数的快照只会让人以为它还有效。
    expect(period?.snapshot).toBe('')

    // 之前的确认跟着分账行一起没了：数变了，之前认的就不是现在这一份。
    const lines = await database
      .prepare(`SELECT COUNT(*) AS n FROM payout_lines WHERE period_id = ?`)
      .bind(ready.periodId)
      .first<{ n: number }>()
    expect(lines?.n).toBe(0)

    // 现在数又能改了。
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '500000', '100000')).status
    ).toBe(303)
  })

  it('还在录数的那一期退不了', async () => {
    const { projectId, owner, periodId } = await readyProject('录数时退不了')
    const response = await reopen(projectId, owner.cookie, periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('不在确认中')
  })

  it('只有发起方能退回', async () => {
    const ready = await readyProject('成员退不了')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const response = await reopen(ready.projectId, ready.investor.cookie, ready.periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })
})

describe('台账只追加（R8）', () => {
  it('记进去的流水改不了也删不掉', async () => {
    const ready = await readyProject('台账不可改')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    for (const person of [ready.landlord, ready.investor]) {
      const payoutId = await payoutOf(ready.periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const entry = await database
      .prepare(`SELECT id FROM ledger_entries WHERE project_id = ? LIMIT 1`)
      .bind(ready.projectId)
      .first<{ id: string }>()

    await expect(
      database
        .prepare(`UPDATE ledger_entries SET amount_cents = 1 WHERE id = ?`)
        .bind(entry?.id ?? '')
        .run()
    ).rejects.toThrow(/append-only/i)
    await expect(
      database
        .prepare(`DELETE FROM ledger_entries WHERE id = ?`)
        .bind(entry?.id ?? '')
        .run()
    ).rejects.toThrow(/cannot be deleted/i)
  })

  it('还没有流水时，台账那一段说清下一步', async () => {
    const { projectId, owner } = await readyProject('空台账')
    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('台账上还没有流水')
    expect(page).toContain('再记一笔冲正')
  })
})

describe('看得到和改得了是两件事（R12、R13）', () => {
  it('只看得到摘要的路人打不开这一页', async () => {
    const { projectId } = await readyProject('路人看不到')
    const stranger = await onboardedPerson('路过的人')
    const response = await getPage(env, `/p/${projectId}/settlement`, stranger.cookie)
    expect(response.status).toBe(404)
  })

  it('成员看得到全部分账，但没有核算和执行的入口', async () => {
    const ready = await readyProject('成员看得到')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const page = await (await getPage(env, `/p/${ready.projectId}/settlement`, ready.investor.cookie)).text()
    expect(page).toContain('房东')
    expect(page).toContain('投资人')
    expect(page).not.toContain('执行分配')
    expect(page).not.toContain('退回重算')
  })

  it('没登录就提交，跳到登录页（表单用 303）', async () => {
    const { projectId } = await readyProject('没登录')
    const response = await postForm(env, `/p/${projectId}/settlement/periods`, { label: '偷偷开一期' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('/login')
  })

  it('还没开期时，页面说清下一步', async () => {
    const owner = await onboardedPerson('还没开期的发起人')
    const projectId = await newProject(owner.cookie, '还没开期')
    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('当前没有进行中的结算期')
  })
})

describe('填错了要说清是哪一项错了', () => {
  it('收入填的不是数，退回来并说明是收入那一项', async () => {
    const { projectId, owner, periodId } = await readyProject('收入填错')
    const response = await record(projectId, owner.cookie, periodId, '三十万', '100000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('收入填得不对')
  })

  it('成本填空，退回来并说明是成本那一项', async () => {
    const { projectId, owner, periodId } = await readyProject('成本填空')
    const response = await record(projectId, owner.cookie, periodId, '300000', '')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('成本填得不对')
  })

  it('来源说明太长，退回来并说明是来源那一项', async () => {
    const { projectId, owner, periodId } = await readyProject('来源太长')
    const response = await record(projectId, owner.cookie, periodId, '300000', '100000', 'x'.repeat(300))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('来源说明太长')
  })

  it('期号是假的，当成「没找到这一期」', async () => {
    const { projectId, owner } = await readyProject('假期号')
    const response = await record(projectId, owner.cookie, 'not-an-id', '300000', '100000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一期')
  })

  it('这一期的名字太长，开不了', async () => {
    const owner = await onboardedPerson('名字太长的发起人')
    const projectId = await newProject(owner.cookie, '名字太长')
    const response = await openPeriod(projectId, owner.cookie, 'x'.repeat(200))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这一期开不了')
  })

  it('核算、退回、执行分配传假期号，都当成「没找到这一期」', async () => {
    const { projectId, owner } = await readyProject('三处假期号')
    for (const response of [
      await compute(projectId, owner.cookie, 'not-an-id'),
      await reopen(projectId, owner.cookie, 'not-an-id'),
      await settle(projectId, owner.cookie, 'not-an-id')
    ]) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('没找到这一期')
    }
  })

  it('表态时分账行号是假的，当成「没找到」', async () => {
    const ready = await readyProject('假分账行号')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const response = await respond(ready.projectId, ready.investor.cookie, 'not-an-id', true)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到')
  })

  it('异议写得太长，退回来并说明', async () => {
    const ready = await readyProject('异议太长')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const payoutId = await payoutOf(ready.periodId, ready.investor.subjectId)

    const response = await respond(ready.projectId, ready.investor.cookie, payoutId, false, 'x'.repeat(600))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('说明太长')
  })

  it('零收入零成本也能核算，每一行都在；但账上没有钱，付不出去', async () => {
    const ready = await readyProject('零收入')
    expect((await record(ready.projectId, ready.owner.cookie, ready.periodId, '0', '0')).status).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM payout_lines WHERE period_id = ?`)
      .bind(ready.periodId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(2)

    // 一分钱没收，房东的固定租金照样欠着 8 万——固定就是固定，不随生意好坏浮动。
    // 投资人拿 0。这正是「风险等级就是角色那个 reward 字段」在最极端处的样子。
    const landlordLine = await database
      .prepare(`SELECT amount_cents AS cents FROM payout_lines WHERE period_id = ? AND subject_id = ?`)
      .bind(ready.periodId, ready.landlord.subjectId)
      .first<{ cents: number }>()
    expect(landlordLine?.cents).toBe(yuan(80_000))

    for (const person of [ready.landlord, ready.investor]) {
      const payoutId = await payoutOf(ready.periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }

    // 一分钱没收进来，账上付不出房东这 8 万：整期不付（DR-050）。
    // 以前这里照付，账上变成负 8 万——一个托管在第三方的账户，付不出它没有的钱。
    const response = await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    expect(response.status).toBe(422)
    const page = await response.text()
    // 差多少要说出来：只说「不够」，发起方没法去跟各方谈。
    expect(page).toContain('经营收款不够付这一期，还差 ¥80,000.00，没有执行分配。')
    expect(page).toContain('平台不替各方决定谁少拿')

    // 没付成就什么都没记：台账上一笔都没有，分账单上没有一行变成「已付」，这一期还等着处理。
    const entries = await database
      .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE project_id = ?`)
      .bind(ready.projectId)
      .first<{ n: number }>()
    expect(entries?.n).toBe(0)
    const paid = await database
      .prepare(`SELECT COUNT(*) AS n FROM payout_lines WHERE period_id = ? AND status = 'paid'`)
      .bind(ready.periodId)
      .first<{ n: number }>()
    expect(paid?.n).toBe(0)
    const period = await database
      .prepare(`SELECT status FROM settlement_periods WHERE id = ?`)
      .bind(ready.periodId)
      .first<{ status: string }>()
    expect(period?.status).toBe('confirming')
    expect(page).toContain('data-balance="0"')
  })
})

describe('分配段只按三类投资权益拿钱（DR-059、DR-060）', () => {
  type Capital = {
    projectId: string
    owner: Person
    landlord: Person
    lender: Person
    holder: Person
    periodId: string
  }

  /**
   * 摆一个三类都有的项目：
   *   房东    成本段，固定 8 万
   *   出借人  借给项目 10 万；年利率 12%，一年 12 期，分 2 期等额还本
   *           → 第 1 期利息 1,000、本金 5 万；第 2 期利息 500、本金 5 万
   *   股东    只持股，不带收入分成
   * 借款已经到位，记在台账上。一期开着，等着录数。
   */
  async function capitalProject(name: string): Promise<Capital> {
    const owner = await onboardedPerson('三类权益的发起人')
    const projectId = await newProject(owner.cookie, name)
    const landlordRole = await addRole(projectId, {
      name: '房东',
      category: 'resource',
      reward: 'fixed',
      amountCents: yuan(80_000),
      priority: 10
    })
    const lenderRole = await addRole(projectId, {
      name: '出借人',
      category: 'capital',
      reward: 'residual',
      priority: 20,
      lends: true,
      shareUnits: 0,
      equityUnits: 0
    })
    const holderRole = await addRole(projectId, {
      name: '股东',
      category: 'capital',
      reward: 'residual',
      priority: 30,
      shareUnits: 0,
      equityUnits: 1
    })
    await database.batch([
      setDebtTermsStatement(
        database,
        projectId,
        { annualRateBp: 1200, periodsPerYear: 12, periods: 2, method: 'equal_principal' },
        '2027-01-01T00:00:00.000Z'
      )
    ])

    const landlord = await onboardedPerson('三类权益的房东')
    const lender = await onboardedPerson('借钱给项目的人')
    const holder = await onboardedPerson('只持股的人')
    for (const [person, roleId] of [
      [landlord, landlordRole],
      [lender, lenderRole],
      [holder, holderRole]
    ] as const) {
      await invite(projectId, owner.cookie, person.cookie)
      await assign(projectId, owner.cookie, roleId, person.subjectId)
    }

    // 借款 10 万到位：开账户、一行已核验的出资、一笔性质是「借款」的流水。
    await database.batch([
      database
        .prepare(
          `INSERT INTO project_accounts (id, project_id, provider, external_id, opened_at, opened_by_account_id)
           SELECT 'acct-' || p.id, p.id, 'test', 'acct-' || p.id, '2027-01-01T00:00:00.000Z',
                  p.created_by_account_id
             FROM projects AS p WHERE p.id = ?`
        )
        .bind(projectId),
      database
        .prepare(
          `INSERT INTO contributions
             (id, project_id, participation_id, subject_id, role_name, kind, amount_cents, status,
              delivered_at, verified_at, verified_by_subject_id, created_at, created_by_account_id)
           SELECT 'loan-' || pp.id, pp.project_id, pp.id, pp.subject_id, '出借人', 'cash', ?, 'verified',
                  '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z', pp.subject_id,
                  '2027-01-01T00:00:00.000Z', pp.created_by_account_id
             FROM project_participations AS pp WHERE pp.project_id = ? AND pp.subject_id = ?`
        )
        .bind(yuan(100_000), projectId, lender.subjectId),
      database
        .prepare(
          `INSERT INTO ledger_entries
             (id, project_id, direction, kind, nature, amount_cents, summary, subject_id, contribution_id,
              occurred_at, created_by_account_id)
           SELECT 'in-' || c.id, c.project_id, 'in', 'contribution', 'loan', c.amount_cents, '借款到位',
                  c.subject_id, c.id, c.verified_at, c.created_by_account_id
             FROM contributions AS c WHERE c.project_id = ?`
        )
        .bind(projectId)
    ])

    expect((await openPeriod(projectId, owner.cookie, '第一期')).status).toBe(303)
    return { projectId, owner, landlord, lender, holder, periodId: await currentPeriod(projectId) }
  }

  type Line = {
    claim: string
    amount_cents: number
    principal_cents: number
    equity_cents: number | null
  }
  async function lineOf(periodId: string, subjectId: string): Promise<Line | null> {
    return await database
      .prepare(
        `SELECT claim, amount_cents, principal_cents, equity_cents FROM payout_lines
          WHERE period_id = ? AND subject_id = ?`
      )
      .bind(periodId, subjectId)
      .first<Line>()
  }

  async function confirmThree(ready: Capital, periodId: string): Promise<void> {
    for (const person of [ready.landlord, ready.lender, ready.holder]) {
      const payoutId = await payoutOf(periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
  }

  /** 这一期记进台账的付款：性质和金额，按性质排。 */
  async function paidIn(projectId: string, periodId: string, like: string): Promise<[string, number][]> {
    const result = await database
      .prepare(
        `SELECT nature, amount_cents FROM ledger_entries
          WHERE project_id = ? AND period_id = ? AND kind = 'payout' AND summary LIKE ? ORDER BY nature`
      )
      .bind(projectId, periodId, like)
      .all<{ nature: string; amount_cents: number }>()
    return result.results.map((row) => [row.nature, row.amount_cents])
  }

  it('分配段的角色一份不带任何权益、也没有人持股时算不了，并说清差什么', async () => {
    const owner = await onboardedPerson('权益没填的发起人')
    const projectId = await newProject(owner.cookie, '权益没填')
    const role = await addRole(projectId, {
      name: '投资人',
      category: 'capital',
      reward: 'residual',
      weight: 1,
      shareUnits: 0,
      equityUnits: 0
    })
    const investor = await onboardedPerson('权益没填的投资人')
    await invite(projectId, owner.cookie, investor.cookie)
    await assign(projectId, owner.cookie, role, investor.subjectId)
    expect((await openPeriod(projectId, owner.cookie, '第一期')).status).toBe(303)
    const periodId = await currentPeriod(projectId)
    expect((await record(projectId, owner.cookie, periodId, '100000', '0')).status).toBe(303)

    const response = await compute(projectId, owner.cookie, periodId)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('投资权益还没填齐，这一期算不了。')
    expect(page).toContain('还没有哪个角色持股')
    expect(page).toContain('「投资人」在分配段，但一份不带任何投资权益')
    // 没算出半份单子：一行都没有，这一期还停在录数。
    const lines = await database
      .prepare(`SELECT COUNT(*) AS n FROM payout_lines WHERE period_id = ?`)
      .bind(periodId)
      .first<{ n: number }>()
    expect(lines?.n).toBe(0)
  })

  it('成本、债权本息、股东各一行；股东到手是 0 也要本人确认，归他的数留在项目里', async () => {
    const ready = await capitalProject('三类都有')
    // 收入 30 万、成本 10 万 → 经营结余 20 万。这一期该还 5.1 万（利息 1,000 + 本金 5 万）。
    // 可分配收入 = 20 万 − 5.1 万 = 14.9 万；没有收入分成，全归股东，留在项目里。
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    expect(await lineOf(ready.periodId, ready.landlord.subjectId)).toEqual({
      claim: 'cost',
      amount_cents: yuan(80_000),
      principal_cents: 0,
      equity_cents: null
    })
    expect(await lineOf(ready.periodId, ready.lender.subjectId)).toEqual({
      claim: 'debt',
      amount_cents: yuan(51_000),
      principal_cents: yuan(50_000),
      equity_cents: null
    })
    expect(await lineOf(ready.periodId, ready.holder.subjectId)).toEqual({
      claim: 'equity',
      amount_cents: 0,
      principal_cents: 0,
      equity_cents: yuan(149_000)
    })
    const period = await database
      .prepare(`SELECT distributable_cents, to_equity_cents FROM settlement_periods WHERE id = ?`)
      .bind(ready.periodId)
      .first<{ distributable_cents: number; to_equity_cents: number }>()
    expect(period).toEqual({ distributable_cents: yuan(149_000), to_equity_cents: yuan(149_000) })

    const page = await (await getPage(env, `/p/${ready.projectId}/settlement`, ready.holder.cookie)).text()
    expect(page).toContain('可分配收入')
    expect(page).toContain('本期归股东')
    expect(page).toContain('债权本息')
    expect(page).toContain(`data-equity="${yuan(149_000)}"`)
    expect(page).toContain('留在项目里，不在这一期付')
    // 股东那一行不说「按条款算下来就是零」——他的数不是零，只是不付。
    expect(page).not.toContain('不是漏了你')
    // 算出来的那一行改不了凭什么拿钱、本金和归股东的数。
    await expect(
      database
        .prepare(`UPDATE payout_lines SET equity_cents = 1 WHERE period_id = ? AND subject_id = ?`)
        .bind(ready.periodId, ready.holder.subjectId)
        .run()
    ).rejects.toThrow(/payout claim cannot be changed/)

    // 房东和出借人认了，股东没认：付不了（DR-060）。
    for (const person of [ready.landlord, ready.lender]) {
      const payoutId = await payoutOf(ready.periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
    const early = await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    expect(early.status).toBe(422)
    expect(await early.text()).toContain('还有人没确认')

    const holderPayout = await payoutOf(ready.periodId, ready.holder.subjectId)
    expect((await respond(ready.projectId, ready.holder.cookie, holderPayout, true)).status).toBe(303)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    // 利息和本金分开记；股东那一行没有流水——没有钱出去。
    expect(await paidIn(ready.projectId, ready.periodId, '%')).toEqual([
      ['cost', yuan(80_000)],
      ['interest', yuan(1_000)],
      ['principal', yuan(50_000)]
    ])
    // 账上：借款 10 万 + 收入 30 万 − 房东 8 万 − 本息 5.1 万 − 项目外支出 2 万 = 24.9 万。
    const after = await (await getPage(env, `/p/${ready.projectId}/settlement`, ready.owner.cookie)).text()
    expect(after).toContain(`data-balance="${yuan(249_000)}"`)
    expect(after).toContain(`data-borrowed="${yuan(100_000)}"`)
    expect(after).toContain(`data-operating="${yuan(149_000)}"`)
  })

  it('债权人同意这一期少拿：欠下的下一期先补，补的时候接着先利息后本金；补它不再扣股东第二次', async () => {
    const ready = await capitalProject('本息欠一期')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    // 各方谈定：出借人这一期只拿 500，其余 5.05 万记欠款。
    const fields: Record<string, string> = { periodId: ready.periodId, note: '出借人同意这一期先拿 500。' }
    const ids: string[] = []
    for (const [person, pay] of [
      [ready.landlord, '80000'],
      [ready.lender, '500'],
      [ready.holder, '0']
    ] as const) {
      const id = await payoutOf(ready.periodId, person.subjectId)
      ids.push(id)
      fields[`pay_${id}`] = pay
      fields[`rest_${id}`] = 'deferred'
    }
    fields['payoutIds'] = ids.join(',')
    expect(
      (await postForm(env, `/p/${ready.projectId}/settlement/plan`, fields, ready.owner.cookie)).status
    ).toBe(303)
    await confirmThree(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    // 付的 500 全是利息：先还利息，再还本金。
    expect(await paidIn(ready.projectId, ready.periodId, '%')).toEqual([
      ['cost', yuan(80_000)],
      ['interest', yuan(500)]
    ])

    // 第二期：收入 30 万、成本 10 万 → 经营结余 20 万。
    // 旧欠 5.05 万；这一期该还 5.05 万（剩下 5 万本金的利息 500 + 本金 5 万）。
    // 可分配收入 = 20 万 − 5.05 万 − 5.05 万 = 9.9 万。
    // 本期归股东 = 20 万 − 这一期的 5.05 万 = 14.95 万：旧欠在第一期已经算在股东头上了。
    expect((await openPeriod(ready.projectId, ready.owner.cookie, '第二期')).status).toBe(303)
    const second = await currentPeriod(ready.projectId)
    expect((await record(ready.projectId, ready.owner.cookie, second, '300000', '100000')).status).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, second)).status).toBe(303)
    const period = await database
      .prepare(
        `SELECT repay_cents, distributable_cents, to_equity_cents FROM settlement_periods WHERE id = ?`
      )
      .bind(second)
      .first<{ repay_cents: number; distributable_cents: number; to_equity_cents: number }>()
    expect(period).toEqual({
      repay_cents: yuan(50_500),
      distributable_cents: yuan(99_000),
      to_equity_cents: yuan(149_500)
    })
    expect(await lineOf(second, ready.lender.subjectId)).toMatchObject({
      amount_cents: yuan(50_500),
      principal_cents: yuan(50_000)
    })

    await confirmThree(ready, second)
    expect((await settle(ready.projectId, ready.owner.cookie, second)).status).toBe(303)
    // 补付的 5.05 万：第一期那一行还差 500 利息，然后才是 5 万本金。
    expect(await paidIn(ready.projectId, second, '%补付%')).toEqual([
      ['interest', yuan(500)],
      ['principal', yuan(50_000)]
    ])
    // 两期下来：经营这一边留下 14.9 万 + 14.95 万 = 29.85 万，和每一期「本期归股东」加起来对得上。
    const after = await (await getPage(env, `/p/${ready.projectId}/settlement`, ready.owner.cookie)).text()
    expect(after).toContain(`data-operating="${yuan(298_500)}"`)
    expect(after).toContain('data-owed="0"')
  })

  // ---------------------------------------------------------------- 分红和清算（DR-058、DR-063）

  /**
   * 走完第一期：收入 30 万、成本 10 万，本息 5.1 万。
   * 分完之后账上 24.9 万；各方投进来的是那 10 万借款；留存 = 24.9 万 − 10 万 = 14.9 万。
   * 出借人还有 5 万本金没收回。
   */
  async function settledCapital(name: string): Promise<Capital> {
    const ready = await capitalProject(name)
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    await confirmThree(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    return ready
  }

  async function pageOf(projectId: string, cookie: string): Promise<string> {
    return await (await getPage(env, `/p/${projectId}/settlement`, cookie)).text()
  }

  it('分红：只能从留存里出；发起方提出、股东本人确认、发起方执行；台账记「分红」', async () => {
    const ready = await capitalProject('分红走一遍')
    // 有一期还开着：这一期归股东多少还没定，提不了。
    const tooEarly = await propose(ready.projectId, ready.owner.cookie, 'dividend', '1000')
    expect(tooEarly.status).toBe(422)
    expect(await tooEarly.text()).toContain('有一期结算还没分完。')
    expect(await pageOf(ready.projectId, ready.owner.cookie)).toContain('data-resolution-blocked="period"')

    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    await confirmThree(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const before = await pageOf(ready.projectId, ready.owner.cookie)
    expect(before).toContain(`data-retained="${yuan(149_000)}"`)
    expect(before).toContain(`data-dividendable="${yuan(149_000)}"`)
    expect(before).toContain('data-resolution-forms="true"')
    // 不是发起方的人看不到提出的表单；还没分过红时说清楚会发生什么。
    const holderBefore = await pageOf(ready.projectId, ready.holder.cookie)
    expect(holderBefore).not.toContain('data-resolution-forms')
    expect(holderBefore).toContain('还没有分过红。')

    // 填错的、越权的、分多了的，都拦住并说清原因。
    for (const amount of ['', '0', '一万']) {
      const wrong = await propose(ready.projectId, ready.owner.cookie, 'dividend', amount)
      expect(wrong.status).toBe(422)
      expect(await wrong.text()).toContain('分红的金额没填对。')
    }
    const long = await propose(ready.projectId, ready.owner.cookie, 'dividend', '1000', '字'.repeat(501))
    expect(long.status).toBe(422)
    expect(await long.text()).toContain('说明太长了。')
    const byHolder = await propose(ready.projectId, ready.holder.cookie, 'dividend', '1000')
    expect(byHolder.status).toBe(422)
    expect(await byHolder.text()).toContain('这件事你做不了。')
    expect((await propose(ready.projectId, undefined, 'dividend', '1000')).headers.get('location')).toContain(
      '/login'
    )
    const over = await propose(ready.projectId, ready.owner.cookie, 'dividend', '200000')
    expect(over.status).toBe(422)
    expect(await over.text()).toContain('现在最多能分红 ¥149,000.00，这一次没有提出。')
    expect(await resolutionsOf(ready.projectId)).toEqual([])
    // 还没有提出过：撤回和执行都找不到东西。
    for (const response of [
      await withdrawResolution(ready.projectId, ready.owner.cookie),
      await executeResolution(ready.projectId, ready.owner.cookie)
    ]) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('没找到等着确认的那一次分红或清算。')
    }

    // 提出 10 万。只有一个股东，10 万全是他的；这个数提出之后就定了。
    const proposed = await propose(ready.projectId, ready.owner.cookie, 'dividend', '100000', '年中分一次')
    expect(proposed.status).toBe(303)
    expect(proposed.headers.get('location')).toContain('resolution_proposed')
    const [line] = await openLinesOf(ready.projectId, ready.holder.subjectId)
    expect(line).toMatchObject({ claim: 'equity', units: 1, amount_cents: yuan(100_000), status: 'pending' })
    const lineId = String(line?.id)
    // 出借人不是股东，这一次没有他的行。
    expect(await openLinesOf(ready.projectId, ready.lender.subjectId)).toEqual([])
    const noticeOf = async () =>
      await database
        .prepare(
          `SELECT title, done_at FROM notifications
            WHERE project_id = ? AND subject_id = ? AND kind = 'payout.to_confirm'`
        )
        .bind(ready.projectId, ready.holder.subjectId)
        .first<{ title: string; done_at: string | null }>()
    expect(await noticeOf()).toEqual({ title: '这一次分红等你确认', done_at: null })

    // 同一时间只有一件事在等确认。
    const second = await propose(ready.projectId, ready.owner.cookie, 'dividend', '1000')
    expect(second.status).toBe(422)
    expect(await second.text()).toContain('已经有一次分红或清算等着股东确认。')
    const newPeriod = await openPeriod(ready.projectId, ready.owner.cookie, '第二期')
    expect(newPeriod.status).toBe(422)
    expect(await newPeriod.text()).toContain('有一次分红或清算还等着股东确认。')

    // 股东没点头之前执行不了；发起方不能替股东点头。
    const early = await executeResolution(ready.projectId, ready.owner.cookie)
    expect(early.status).toBe(422)
    expect(await early.text()).toContain('还有股东没有确认。')
    const byOwner = await respondLine(ready.projectId, ready.owner.cookie, lineId, true)
    expect(byOwner.status).toBe(422)
    expect(await byOwner.text()).toContain('这件事你做不了。')
    for (const wrong of ['不是编号', '00000000-0000-4000-8000-000000000009']) {
      const missing = await respondLine(ready.projectId, ready.holder.cookie, wrong, true)
      expect(missing.status).toBe(422)
      expect(await missing.text()).toContain('没找到等着确认的那一次分红或清算。')
    }
    const longNote = await respondLine(ready.projectId, ready.holder.cookie, lineId, true, '字'.repeat(501))
    expect(longNote.status).toBe(422)
    const waiting = await pageOf(ready.projectId, ready.owner.cookie)
    expect(waiting).toContain('data-resolution-waiting="1"')
    expect(waiting).toContain(`data-resolution-amount="${yuan(100_000)}"`)
    // 股东自己那一行有表态的入口，发起方那边没有。
    expect(await pageOf(ready.projectId, ready.holder.cookie)).toContain('我同意')
    expect(waiting).not.toContain('我同意')

    const agreed = await respondLine(ready.projectId, ready.holder.cookie, lineId, true)
    expect(agreed.status).toBe(303)
    expect(agreed.headers.get('location')).toContain('resolution_confirmed')
    expect((await noticeOf())?.done_at).not.toBeNull()
    expect(await pageOf(ready.projectId, ready.owner.cookie)).toContain('执行分红')

    const done = await executeResolution(ready.projectId, ready.owner.cookie)
    expect(done.status).toBe(303)
    expect(done.headers.get('location')).toContain('resolution_done')
    expect(await resolutionEntries(ready.projectId)).toEqual([['dividend', yuan(100_000)]])
    expect(await resolutionsOf(ready.projectId)).toEqual([
      { kind: 'dividend', amount_cents: yuan(100_000), status: 'done', void_reason: '' }
    ])
    // 账上少了 10 万，留存也少了 10 万；各方投进来的 10 万借款没有动。项目照常运营。
    const after = await pageOf(ready.projectId, ready.owner.cookie)
    expect(after).toContain(`data-balance="${yuan(149_000)}"`)
    expect(after).toContain(`data-invested="${yuan(100_000)}"`)
    expect(after).toContain(`data-retained="${yuan(49_000)}"`)
    expect(after).toContain('data-resolution-past="1"')
    expect(after).toContain('已分完')
    expect(await stageOf(ready.projectId)).toBe('operating')

    // 记下的就定了：金额改不了，付过的行改不了，了结的决议改不了，都删不掉。
    await expect(
      database
        .prepare(`UPDATE equity_resolution_lines SET status = 'pending' WHERE id = ?`)
        .bind(lineId)
        .run()
    ).rejects.toThrow(/final once paid or rejected/)
    await expect(
      database
        .prepare(`UPDATE equity_resolutions SET note = '改' WHERE project_id = ?`)
        .bind(ready.projectId)
        .run()
    ).rejects.toThrow(/closed resolution cannot be changed/)
    await expect(
      database.prepare(`DELETE FROM equity_resolutions WHERE project_id = ?`).bind(ready.projectId).run()
    ).rejects.toThrow(/cannot be deleted/)
    await expect(
      database.prepare(`DELETE FROM equity_resolution_lines WHERE id = ?`).bind(lineId).run()
    ).rejects.toThrow(/cannot be deleted/)
  })

  it('有一个股东不同意，这一次作废；发起方也可以撤回；作废之后可以再提', async () => {
    const ready = await settledCapital('分红作废和撤回')
    expect((await propose(ready.projectId, ready.owner.cookie, 'dividend', '50000')).status).toBe(303)
    const [first] = await openLinesOf(ready.projectId, ready.holder.subjectId)
    // 提出之后各行的数改不了：要改就撤回重提。
    await expect(
      database
        .prepare(`UPDATE equity_resolution_lines SET amount_cents = 1 WHERE id = ?`)
        .bind(String(first?.id))
        .run()
    ).rejects.toThrow(/fixed once proposed/)
    await expect(
      database
        .prepare(`UPDATE equity_resolutions SET amount_cents = 1 WHERE project_id = ?`)
        .bind(ready.projectId)
        .run()
    ).rejects.toThrow(/amount is fixed once proposed/)

    const rejected = await respondLine(
      ready.projectId,
      ready.holder.cookie,
      String(first?.id),
      false,
      '先留着扩店'
    )
    expect(rejected.status).toBe(303)
    expect(rejected.headers.get('location')).toContain('resolution_rejected')
    expect(await resolutionsOf(ready.projectId)).toEqual([
      { kind: 'dividend', amount_cents: yuan(50_000), status: 'void', void_reason: '只持股的人 不同意' }
    ])
    // 作废了就不能再表态，也执行不了；一分钱都没有出去。
    const late = await respondLine(ready.projectId, ready.holder.cookie, String(first?.id), true)
    expect(late.status).toBe(422)
    expect((await executeResolution(ready.projectId, ready.owner.cookie)).status).toBe(422)
    expect(await resolutionEntries(ready.projectId)).toEqual([])

    // 改了数再提；这一次发起方自己撤回。
    expect((await propose(ready.projectId, ready.owner.cookie, 'dividend', '20000')).status).toBe(303)
    const byHolder = await withdrawResolution(ready.projectId, ready.holder.cookie)
    expect(byHolder.status).toBe(422)
    const withdrawn = await withdrawResolution(ready.projectId, ready.owner.cookie)
    expect(withdrawn.status).toBe(303)
    expect(withdrawn.headers.get('location')).toContain('resolution_withdrawn')
    expect((await resolutionsOf(ready.projectId)).map((row) => [row.status, row.void_reason])).toEqual([
      ['void', '只持股的人 不同意'],
      ['void', '发起方撤回']
    ])
    const page = await pageOf(ready.projectId, ready.holder.cookie)
    expect(page).toContain('data-resolution-past="2"')
    expect(page).toContain('先留着扩店')
    // 留存一分没动；撤回之后可以照常开下一期。
    expect(page).toContain(`data-retained="${yuan(149_000)}"`)
    expect((await openPeriod(ready.projectId, ready.owner.cookie, '第二期')).status).toBe(303)
  })

  it('权益说不通时提不了分红和清算，并说清差什么', async () => {
    const ready = await settledCapital('权益说不通提不了')
    // 直接改库，相当于发起方事后把股东这个角色的股数清掉了。
    await database
      .prepare(`UPDATE project_roles SET equity_units = 0 WHERE project_id = ? AND name = '股东'`)
      .bind(ready.projectId)
      .run()
    for (const kind of ['dividend', 'liquidation'] as const) {
      const response = await propose(ready.projectId, ready.owner.cookie, kind, '1000')
      expect(response.status).toBe(422)
      const page = await response.text()
      expect(page).toContain('现在还分不了。')
      expect(page).toContain('还没有哪个角色持股')
    }
    expect(await resolutionsOf(ready.projectId)).toEqual([])
  })

  it('清算：先还借款的本金，剩下的按持股分；分完项目自动结束，账上是 0', async () => {
    const ready = await settledCapital('清算走一遍')
    // 账上还有 24.9 万：不能直接结束，要先清算。
    const direct = await postForm(
      env,
      `/p/${ready.projectId}/advance`,
      { stage: 'closed' },
      ready.owner.cookie
    )
    expect(direct.status).toBe(422)
    expect(await direct.text()).toContain('项目账上还有钱没有分掉')

    // 账上 24.9 万。出借人还有 5 万本金没收回；剩下 19.9 万归唯一的股东。
    const proposed = await propose(ready.projectId, ready.owner.cookie, 'liquidation')
    expect(proposed.status).toBe(303)
    expect(await resolutionsOf(ready.projectId)).toEqual([
      { kind: 'liquidation', amount_cents: yuan(249_000), status: 'proposed', void_reason: '' }
    ])
    // 收回本金的那一行不用确认，建出来就是已确认；也没有表态的入口。
    const [principal] = await openLinesOf(ready.projectId, ready.lender.subjectId)
    expect(principal).toMatchObject({ claim: 'principal', amount_cents: yuan(50_000), status: 'confirmed' })
    const byLender = await respondLine(ready.projectId, ready.lender.cookie, String(principal?.id), false)
    expect(byLender.status).toBe(422)
    const lenderPage = await pageOf(ready.projectId, ready.lender.cookie)
    expect(lenderPage).toContain('收回借款本金')
    expect(lenderPage).not.toContain('我同意')
    const [equity] = await openLinesOf(ready.projectId, ready.holder.subjectId)
    expect(equity).toMatchObject({
      claim: 'equity',
      units: 1,
      amount_cents: yuan(199_000),
      status: 'pending'
    })
    // 两行加起来正好是账上的钱（R7）。
    expect(yuan(50_000) + yuan(199_000)).toBe(yuan(249_000))

    expect((await respondLine(ready.projectId, ready.holder.cookie, String(equity?.id), true)).status).toBe(
      303
    )
    expect(await pageOf(ready.projectId, ready.owner.cookie)).toContain('执行清算，项目结束')
    const done = await executeResolution(ready.projectId, ready.owner.cookie)
    expect(done.status).toBe(303)

    expect(await resolutionEntries(ready.projectId)).toEqual([
      ['dividend', yuan(199_000)],
      ['principal', yuan(50_000)]
    ])
    expect(await stageOf(ready.projectId)).toBe('closed')
    const events = await database
      .prepare(`SELECT summary FROM project_events WHERE project_id = ? AND summary LIKE '%清算%'`)
      .bind(ready.projectId)
      .all<{ summary: string }>()
    expect(events.results.map((row) => row.summary).sort()).toEqual(
      [
        '三类权益的发起人 提出清算，等全体股东确认',
        '只持股的人 同意这一次清算',
        '清算完成',
        '清算完成，项目进入“结束”'
      ].sort()
    )

    // 结束之后只剩下看：记录都在，没有再提的入口，提交了也办不了。
    const after = await pageOf(ready.projectId, ready.owner.cookie)
    expect(after).toContain('data-balance="0"')
    // 投入款也分还了，所以经营收款那一本是负数；页面照实说是清算分掉的，不说成经营亏的。
    expect(after).toContain('是负数：清算时投入款也分还给了各方')
    expect(after).not.toContain('经营亏掉了一部分投入款')
    expect(after).toContain('data-resolution-past="1"')
    expect(after).not.toContain('data-resolution-forms')
    const again = await propose(ready.projectId, ready.owner.cookie, 'liquidation')
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('项目现在在「结束」阶段')
    for (const response of [
      await withdrawResolution(ready.projectId, ready.owner.cookie),
      await executeResolution(ready.projectId, ready.owner.cookie),
      await respondLine(ready.projectId, ready.holder.cookie, String(equity?.id), true)
    ]) {
      expect(response.status).toBe(422)
    }
  })

  it('数据库自己也守着：同一个项目只有一次没了结的决议，各行不能挂到别的项目名下', async () => {
    const ready = await settledCapital('决议的约束')
    expect((await propose(ready.projectId, ready.owner.cookie, 'dividend', '10000')).status).toBe(303)
    await expect(
      database
        .prepare(
          `INSERT INTO equity_resolutions
             (id, project_id, kind, amount_cents, status, created_at, created_by_account_id)
           SELECT 'second-' || project_id, project_id, 'dividend', 1, 'proposed', created_at, created_by_account_id
             FROM equity_resolutions WHERE project_id = ?`
        )
        .bind(ready.projectId)
        .run()
    ).rejects.toThrow(/UNIQUE/)
    await expect(
      database
        .prepare(
          `INSERT INTO equity_resolution_lines
             (id, resolution_id, project_id, participation_id, subject_id, role_name, claim, units,
              amount_cents, status)
           SELECT 'stray-' || l.id, l.resolution_id,
                  (SELECT id FROM projects WHERE id <> l.project_id LIMIT 1),
                  l.participation_id, l.subject_id, l.role_name, 'principal', 0, 0, 'confirmed'
             FROM equity_resolution_lines AS l WHERE l.project_id = ?`
        )
        .bind(ready.projectId)
        .run()
    ).rejects.toThrow(/same project as its resolution/)
  })
})

describe('我的权益', () => {
  it('还没算到钱的人，这一页说清为什么是空的', async () => {
    const person = await onboardedPerson('还没分到钱的人')
    const page = await (await getPage(env, '/me/holdings', person.cookie)).text()
    expect(page).toContain('还没有算到你头上的钱')
    // 空着比摆一个 0 诚实：不能让人以为自己应得就是零。
    expect(page).not.toContain('累计应得')
  })

  it('算过之后，自己那几行出现在「我的权益」里', async () => {
    const ready = await readyProject('权益看得到')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const page = await (await getPage(env, '/me/holdings', ready.investor.cookie)).text()
    expect(page).toContain('权益看得到')
    expect(page).toContain('投资人')
    expect(page).toContain('2027 年 3 月')
    // 应得 20 万，还没付。
    expect(page).toContain('data-holdings-total="20000000"')
    expect(page).toContain('待我确认')
    // 别人那一行不该出现在我的权益里。
    expect(page).not.toContain('房东')
  })

  it('付过之后，「已付」那个数跟着变', async () => {
    const ready = await readyProject('权益已付')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    for (const person of [ready.landlord, ready.investor]) {
      const payoutId = await payoutOf(ready.periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const page = await (await getPage(env, '/me/holdings', ready.landlord.cookie)).text()
    expect(page).toContain('已付')
    expect(page).toContain('data-holdings-total="8000000"')
  })

  it('没登录打不开「我的权益」', async () => {
    const response = await getPage(env, '/me/holdings')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('/login')
  })
})

describe('编号格式对、但那一期根本不存在', () => {
  // 上一组传的是 'not-an-id'，格式就不对，被 idSchema 当场挡下。
  // 这一组传的是格式完全合法的 UUID，只是库里没有这一行——
  // 它走得更深，到业务层才发现找不到。两种错都要给同一句人话。
  const ghost = '00000000-0000-4000-8000-000000000000'

  it('录数、核算、退回、执行分配传一个不存在的期号，都说「没找到这一期」', async () => {
    const { projectId, owner } = await readyProject('幽灵期号')
    for (const response of [
      await record(projectId, owner.cookie, ghost, '300000', '100000'),
      await compute(projectId, owner.cookie, ghost),
      await reopen(projectId, owner.cookie, ghost),
      await settle(projectId, owner.cookie, ghost)
    ]) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('没找到这一期')
    }
  })

  it('对一个不存在的分账行表态，也说「没找到」', async () => {
    const ready = await readyProject('幽灵分账行')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const response = await respond(ready.projectId, ready.investor.cookie, ghost, true)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到')
  })

  it('别人项目里的期号拿到我的项目来用，一样找不到', async () => {
    // 期号是真的，只是不属于这个项目。查询条件里带着 project_id，
    // 所以跨项目拿编号过来也动不了别人的账。
    const mine = await readyProject('我的项目')
    const other = await readyProject('别人的项目')

    const response = await record(mine.projectId, mine.owner.cookie, other.periodId, '300000', '100000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一期')
  })
})

describe('账上的钱够不够付（DR-050）', () => {
  /** 让这一期的每一方都认账。 */
  async function confirmAll(projectId: string, periodId: string, people: Person[]): Promise<void> {
    for (const person of people) {
      const payoutId = await payoutOf(periodId, person.subjectId)
      expect((await respond(projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
  }

  /** 往台账上记一笔出资到位，相当于「到位」那一步核验过了一笔现金。 */
  async function fundWith(projectId: string, cents: number): Promise<void> {
    await database
      .prepare(
        `INSERT INTO ledger_entries
           (id, project_id, direction, kind, nature, amount_cents, summary, occurred_at, created_by_account_id)
         SELECT 'fund-' || p.id, p.id, 'in', 'contribution', 'investment', ?, '出资到位', '2027-01-01T00:00:00.000Z',
                p.created_by_account_id
           FROM projects AS p WHERE p.id = ?`
      )
      .bind(cents, projectId)
      .run()
  }

  it('收入不够付成本段的固定支出时，整期不付，并说出差多少', async () => {
    const ready = await readyProject('入不敷出')
    // 收入 5 万，光房东的租金就是 8 万。
    expect((await record(ready.projectId, ready.owner.cookie, ready.periodId, '50000', '80000')).status).toBe(
      303
    )
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    await confirmAll(ready.projectId, ready.periodId, [ready.landlord, ready.investor])

    const response = await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('经营收款不够付这一期，还差 ¥30,000.00，没有执行分配。')
    const entries = await database
      .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE project_id = ?`)
      .bind(ready.projectId)
      .first<{ n: number }>()
    expect(entries?.n).toBe(0)

    // 出路是退回重算：线下谈定之后，发起方照谈定的结果重新录、重新算。
    expect((await reopen(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
  })

  it('亏损的一期，固定成本从项目账上的钱里付：账上有 100 万出资，房东的 8 万照付（DR-052）', async () => {
    const ready = await readyProject('亏损月从账上付')
    await fundWith(ready.projectId, yuan(1_000_000))
    expect((await record(ready.projectId, ready.owner.cookie, ready.periodId, '0', '80000')).status).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    // 钱够付，页面上没有警示。
    const computed = await (await getPage(env, `/p/${ready.projectId}/settlement`, ready.owner.cookie)).text()
    expect(computed).not.toContain('data-shortfall')
    await confirmAll(ready.projectId, ready.periodId, [ready.landlord, ready.investor])

    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const page = await (await getPage(env, `/p/${ready.projectId}/settlement`, ready.owner.cookie)).text()
    // 余额 92 万；投入款 100 万；经营这一边是负 8 万——亏掉的那部分看得见。
    expect(page).toContain(`data-balance="${yuan(920_000)}"`)
    expect(page).toContain(`data-invested="${yuan(1_000_000)}"`)
    expect(page).toContain(`data-operating="${-yuan(80_000)}"`)
    expect(page).toContain('是负数：经营亏掉了一部分投入款')
    // 这一期归股东的结果是负 8 万，记在这一期上。
    const period = await database
      .prepare(`SELECT distributable_cents, to_equity_cents FROM settlement_periods WHERE id = ?`)
      .bind(ready.periodId)
      .first<{ distributable_cents: number; to_equity_cents: number }>()
    expect(period).toEqual({ distributable_cents: 0, to_equity_cents: -yuan(80_000) })
  })

  it('上一期有结余时，亏损的一期付得出去，付的是结余', async () => {
    const owner = await onboardedPerson('有结余的发起人')
    const projectId = await newProject(owner.cookie, '结余垫付')
    const landlordRole = await addRole(projectId, {
      name: '房东',
      category: 'resource',
      reward: 'fixed',
      amountCents: yuan(80_000),
      priority: 10
    })
    const investorRole = await addRole(projectId, {
      name: '投资人',
      category: 'capital',
      reward: 'residual',
      weight: 1,
      priority: 20,
      shareTotalUnits: 2
    })
    // 第三个角色没有人承担：收入分成一共 2 份，只认掉 1 份，没认掉的那一份不分，留在项目里。
    await addRole(projectId, {
      name: '预留',
      category: 'capital',
      reward: 'residual',
      weight: 1,
      priority: 20,
      shareTotalUnits: 2
    })
    const landlord = await onboardedPerson('有结余的房东')
    await invite(projectId, owner.cookie, landlord.cookie)
    await assign(projectId, owner.cookie, landlordRole, landlord.subjectId)
    const investor = await onboardedPerson('有结余的投资人')
    await invite(projectId, owner.cookie, investor.cookie)
    await assign(projectId, owner.cookie, investorRole, investor.subjectId)

    // 第一期：收入 30 万、成本 10 万。房东 8 万，项目外支出 2 万；可分配收入 20 万，
    // 投资人认了一半的收入分成，拿 10 万；另外 10 万归股东，留在账上。
    expect((await openPeriod(projectId, owner.cookie, '第一期')).status).toBe(303)
    const first = await currentPeriod(projectId)
    expect((await record(projectId, owner.cookie, first, '300000', '100000')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, first)).status).toBe(303)
    await confirmAll(projectId, first, [landlord, investor])
    expect((await settle(projectId, owner.cookie, first)).status).toBe(303)
    const afterFirst = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(afterFirst).toContain(`data-operating="${yuan(100_000)}"`)

    // 第二期：一分钱没收，房东的 8 万照付——从上一期的结余里出。
    expect((await openPeriod(projectId, owner.cookie, '第二期')).status).toBe(303)
    const second = await currentPeriod(projectId)
    expect((await record(projectId, owner.cookie, second, '0', '80000')).status).toBe(303)
    expect((await compute(projectId, owner.cookie, second)).status).toBe(303)
    await confirmAll(projectId, second, [landlord, investor])
    expect((await settle(projectId, owner.cookie, second)).status).toBe(303)
    const afterSecond = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(afterSecond).toContain(`data-operating="${yuan(20_000)}"`)
    expect(afterSecond).toContain(`data-balance="${yuan(20_000)}"`)
  })

  it('一期只收一次款、只记一次经营支出：数据库层面拦着重复的', async () => {
    const ready = await readyProject('不重复收款')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    await confirmAll(ready.projectId, ready.periodId, [ready.landlord, ready.investor])
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    for (const kind of ['revenue', 'expense']) {
      await expect(
        database
          .prepare(
            `INSERT INTO ledger_entries
               (id, project_id, direction, kind, nature, amount_cents, summary, period_id, occurred_at,
                created_by_account_id)
             SELECT 'again-' || ? || e.id, e.project_id, e.direction, e.kind, e.nature, e.amount_cents, '重复的一笔',
                    e.period_id, e.occurred_at, e.created_by_account_id
               FROM ledger_entries AS e WHERE e.period_id = ? AND e.kind = ?`
          )
          .bind(kind, ready.periodId, kind)
          .run(),
        kind
      ).rejects.toThrow()
    }
    // 经营收款和经营支出必须说得出是哪一期的。
    await expect(
      database
        .prepare(
          `INSERT INTO ledger_entries
             (id, project_id, direction, kind, nature, amount_cents, summary, occurred_at, created_by_account_id)
           SELECT 'no-period-' || p.id, p.id, 'in', 'revenue', 'revenue', 100, '没有期次的收款',
                  '2027-01-01T00:00:00.000Z', p.created_by_account_id
             FROM projects AS p WHERE p.id = ?`
        )
        .bind(ready.projectId)
        .run()
    ).rejects.toThrow()
  })
})

describe('结算只在「运营」阶段办（DR-050）', () => {
  it('项目不在运营阶段时，开期、录数、核算、表态、退回、分配都办不了', async () => {
    const ready = await readyProject('阶段不对')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const payoutId = await payoutOf(ready.periodId, ready.landlord.subjectId)

    await placeAtStage(database, ready.projectId, 'funded')
    const attempts = [
      await openPeriod(ready.projectId, ready.owner.cookie, '不该开的一期'),
      await record(ready.projectId, ready.owner.cookie, ready.periodId, '1', '0'),
      await compute(ready.projectId, ready.owner.cookie, ready.periodId),
      await respond(ready.projectId, ready.landlord.cookie, payoutId, true),
      await reopen(ready.projectId, ready.owner.cookie, ready.periodId),
      await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    ]
    for (const response of attempts) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('项目现在在「到位」阶段，结算和分配要到「运营」阶段才能办。')
    }
    const period = await database
      .prepare(`SELECT status, revenue_cents FROM settlement_periods WHERE id = ?`)
      .bind(ready.periodId)
      .first<{ status: string; revenue_cents: number }>()
    expect(period).toEqual({ status: 'confirming', revenue_cents: yuan(300_000) })
    const line = await database
      .prepare(`SELECT status FROM payout_lines WHERE id = ?`)
      .bind(payoutId)
      .first<{ status: string }>()
    expect(line?.status).toBe('pending')
  })

  it('还在组局的项目开不了结算期', async () => {
    const owner = await onboardedPerson('组局中的发起人')
    const projectId = await newProject(owner.cookie, '组局时开期')
    await placeAtStage(database, projectId, 'forming')
    const response = await openPeriod(projectId, owner.cookie, '太早了')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('项目现在在「组局」阶段')
    const periods = await database
      .prepare(`SELECT COUNT(*) AS n FROM settlement_periods WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(periods?.n).toBe(0)
  })
})

describe('钱不够付时：提醒各方，照各方谈定的方案付（DR-051）', () => {
  type Ready = Awaited<ReturnType<typeof readyProject>>
  type Short = Ready & { landlordPayout: string; investorPayout: string }

  /** 摆一个钱不够付的一期：收入 5 万，光房东的租金就是 8 万，差 3 万。核算完停在「各方确认」。 */
  async function shortPeriod(name: string): Promise<Short> {
    const ready = await readyProject(name)
    expect((await record(ready.projectId, ready.owner.cookie, ready.periodId, '50000', '80000')).status).toBe(
      303
    )
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    return {
      ...ready,
      landlordPayout: await payoutOf(ready.periodId, ready.landlord.subjectId),
      investorPayout: await payoutOf(ready.periodId, ready.investor.subjectId)
    }
  }

  /** 录一份实付方案。每一行：分账行编号、实付多少元、没付的那部分怎么办。 */
  async function plan(
    ready: Ready,
    lines: [string, string, string][],
    options: { note?: string; cookie?: string; periodId?: string } = {}
  ): Promise<Response> {
    const fields: Record<string, string> = {
      periodId: options.periodId ?? ready.periodId,
      payoutIds: lines.map(([id]) => id).join(','),
      note: options.note ?? '房东同意这一期先拿 5 万，其余下期补。'
    }
    for (const [id, pay, rest] of lines) {
      fields[`pay_${id}`] = pay
      fields[`rest_${id}`] = rest
    }
    return await postForm(
      env,
      `/p/${ready.projectId}/settlement/plan`,
      fields,
      options.cookie ?? ready.owner.cookie
    )
  }

  /** 房东这一期先拿 5 万，其余 3 万记欠款；投资人这一期本来就是 0。 */
  async function deferPlan(ready: Short): Promise<Response> {
    return await plan(ready, [
      [ready.landlordPayout, '50000', 'deferred'],
      [ready.investorPayout, '0', 'deferred']
    ])
  }

  /** 房东和投资人都认自己在这一期的那一行。 */
  async function confirmBoth(ready: Ready, periodId: string): Promise<void> {
    for (const person of [ready.landlord, ready.investor]) {
      const payoutId = await payoutOf(periodId, person.subjectId)
      expect((await respond(ready.projectId, person.cookie, payoutId, true)).status).toBe(303)
    }
  }

  type Attention = { subject_id: string; title: string; done_at: string | null }
  /** 这个项目里「这一期有情况，要商量」的提醒。 */
  async function attention(projectId: string): Promise<Attention[]> {
    const result = await database
      .prepare(
        `SELECT subject_id, title, done_at FROM notifications
          WHERE project_id = ? AND kind = 'period.attention' ORDER BY subject_id`
      )
      .bind(projectId)
      .all<Attention>()
    return result.results
  }

  type Debt = { id: string; amount_cents: number; paid_cents: number; status: string }
  async function debtOf(projectId: string): Promise<Debt | null> {
    return await database
      .prepare(`SELECT id, amount_cents, paid_cents, status FROM payout_debts WHERE project_id = ?`)
      .bind(projectId)
      .first<Debt>()
  }

  async function settlementPage(projectId: string, cookie: string): Promise<string> {
    return await (await getPage(env, `/p/${projectId}/settlement`, cookie)).text()
  }

  /** 接着开下一期、录数、核算。 */
  async function nextPeriod(ready: Ready, label: string, revenue: string, cost: string): Promise<string> {
    expect((await openPeriod(ready.projectId, ready.owner.cookie, label)).status).toBe(303)
    const periodId = await currentPeriod(ready.projectId)
    expect((await record(ready.projectId, ready.owner.cookie, periodId, revenue, cost)).status).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, periodId)).status).toBe(303)
    return periodId
  }

  it('核算出来钱不够：页面给出警示、付款顺位和参考数，每一方和发起方都收到提醒', async () => {
    const ready = await shortPeriod('钱不够要提醒')

    // 不是只有发起方看得到：分账单上的人打开这一页，同样看到差多少。
    const page = await settlementPage(ready.projectId, ready.investor.cookie)
    expect(page).toContain(`data-shortfall="${yuan(30_000)}"`)
    expect(page).toContain('这一期的钱不够付，还差 30000 元。')
    expect(page).toContain('平台不替各方决定谁少拿')
    // 成本段的房东排第 1 顺位；没有债权时，收入分成的投资人排在它后面。
    expect(page).toContain('data-rank="1"')
    expect(page).toContain('data-rank="2"')
    // 照顺序付的话：房东拿得到 5 万，投资人拿不到。只是参考。
    expect(page).toContain(`data-reference="${yuan(50_000)}"`)
    expect(page).toContain('data-reference="0"')
    expect(page).toContain('这只是参考')
    // 录方案的入口只给发起方。
    expect(page).not.toContain('data-plan-form')
    expect(await settlementPage(ready.projectId, ready.owner.cookie)).toContain('data-plan-form')

    const notices = await attention(ready.projectId)
    expect(notices.map((item) => item.subject_id).sort()).toEqual(
      [ready.owner.subjectId, ready.landlord.subjectId, ready.investor.subjectId].sort()
    )
    for (const notice of notices) {
      expect(notice.title).toContain('钱不够付，还差 ¥30,000.00')
      expect(notice.done_at).toBeNull()
    }
    const events = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_events WHERE project_id = ? AND kind = 'period.shortfall'`)
      .bind(ready.projectId)
      .first<{ n: number }>()
    expect(events?.n).toBe(1)

    const inbox = await (await getPage(env, '/me/messages', ready.landlord.cookie)).text()
    expect(inbox).toContain('结算要商量')
    expect(inbox).toContain('钱不够付')
  })

  it('钱够付的时候不提醒，页面上也没有警示和参考数', async () => {
    const ready = await readyProject('钱够不提醒')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    expect(await attention(ready.projectId)).toEqual([])
    const page = await settlementPage(ready.projectId, ready.owner.cookie)
    expect(page).not.toContain('data-shortfall')
    expect(page).not.toContain('data-reference')
    expect(page).toContain('data-rank="1"')
  })

  it('照各方谈定的方案付：确认作废重来，少付的记欠款，下一期有利润先补，补完才能结束项目', async () => {
    const ready = await shortPeriod('谈定了先付一部分')
    // 房东先认了全额那一行——方案一录，这次确认要作废。
    expect((await respond(ready.projectId, ready.landlord.cookie, ready.landlordPayout, true)).status).toBe(
      303
    )

    const planned = await deferPlan(ready)
    expect(planned.status).toBe(303)
    expect(planned.headers.get('location')).toContain('planned')

    const line = await database
      .prepare(`SELECT pay_cents, rest, status FROM payout_lines WHERE id = ?`)
      .bind(ready.landlordPayout)
      .first<{ pay_cents: number; rest: string; status: string }>()
    expect(line).toEqual({ pay_cents: yuan(50_000), rest: 'deferred', status: 'pending' })
    // 「钱不够，去商量」这件事有了结果，提醒销掉；接下来等每一方确认方案。
    for (const notice of await attention(ready.projectId)) {
      expect(notice.done_at).not.toBeNull()
    }
    const toConfirm = await database
      .prepare(
        `SELECT title FROM notifications
          WHERE project_id = ? AND kind = 'payout.to_confirm' AND subject_id = ? AND done_at IS NULL`
      )
      .bind(ready.projectId, ready.landlord.subjectId)
      .first<{ title: string }>()
    expect(toConfirm?.title).toContain('实付方案等你确认')

    const withPlan = await settlementPage(ready.projectId, ready.landlord.cookie)
    expect(withPlan).toContain('data-plan=')
    expect(withPlan).toContain('房东同意这一期先拿 5 万，其余下期补。')
    expect(withPlan).toContain(`data-planned-pay="${yuan(50_000)}"`)
    expect(withPlan).toContain('记成欠款，以后各期有利润时先补')
    // 照方案付，钱是够的，警示不再出现。
    expect(withPlan).not.toContain('data-shortfall')

    // 发起方录得了方案，替不了别人同意它。
    const early = await settle(ready.projectId, ready.owner.cookie, ready.periodId)
    expect(early.status).toBe(422)
    expect(await early.text()).toContain('还有人没确认')

    await confirmBoth(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    expect(await debtOf(ready.projectId)).toMatchObject({
      amount_cents: yuan(30_000),
      paid_cents: 0,
      status: 'open'
    })
    const entries = await database
      .prepare(
        `SELECT kind, direction, amount_cents, summary FROM ledger_entries WHERE project_id = ? ORDER BY kind`
      )
      .bind(ready.projectId)
      .all<{ kind: string; direction: string; amount_cents: number; summary: string }>()
    expect(entries.results.map((item) => [item.kind, item.direction, item.amount_cents])).toEqual([
      ['payout', 'out', yuan(50_000)],
      ['revenue', 'in', yuan(50_000)]
    ])
    expect(entries.results[0]?.summary).toContain('照各方谈定的方案付给')

    const settled = await settlementPage(ready.projectId, ready.landlord.cookie)
    expect(settled).toContain(`data-owed="${yuan(30_000)}"`)
    expect(settled).toContain('data-debts')
    expect(settled).toContain('还欠着')
    expect(settled).toContain('data-settled-plan')
    expect(settled).toContain('data-balance="0"')
    // 记了欠款的那部分照样算应得，只是还没到账。
    const holdings = await (await getPage(env, '/me/holdings', ready.landlord.cookie)).text()
    expect(holdings).toContain(`data-holdings-total="${yuan(80_000)}"`)

    // 分完的那一期不能再表态：投资人那一行是 0、没有「已付」状态，也一样改不了。
    const late = await respond(ready.projectId, ready.investor.cookie, ready.investorPayout, false, '晚了')
    expect(late.status).toBe(422)
    expect(await late.text()).toContain('这一期现在不在确认中')

    // 账上还欠着人，项目不能就这么结束。
    const blocked = await postForm(
      env,
      `/p/${ready.projectId}/advance`,
      { stage: 'closed' },
      ready.owner.cookie
    )
    expect(blocked.status).toBe(422)
    expect(await blocked.text()).toContain('还有 1 笔欠款没有补付')

    // 下一期：收入 30 万、成本 10 万，经营结余 20 万。先补 3 万欠款，可分配收入是 17 万。
    const second = await nextPeriod(ready, '2027 年 4 月', '300000', '100000')
    const repay = await database
      .prepare(`SELECT repay_cents FROM settlement_periods WHERE id = ?`)
      .bind(second)
      .first<{ repay_cents: number }>()
    expect(repay?.repay_cents).toBe(yuan(30_000))
    const computed = await settlementPage(ready.projectId, ready.owner.cookie)
    expect(computed).toContain(`data-money="${yuan(170_000)}"`)
    expect(computed).toContain('经营结余减去以前的欠款和这一期该还的债务')
    expect(computed).not.toContain('data-shortfall')

    await confirmBoth(ready, second)
    expect((await settle(ready.projectId, ready.owner.cookie, second)).status).toBe(303)
    expect(await debtOf(ready.projectId)).toMatchObject({ paid_cents: yuan(30_000), status: 'paid' })
    const repaid = await database
      .prepare(
        `SELECT amount_cents, nature FROM ledger_entries
          WHERE project_id = ? AND period_id = ? AND summary LIKE '%补付%'`
      )
      .bind(ready.projectId, second)
      .first<{ amount_cents: number; nature: string }>()
    expect(repaid?.amount_cents).toBe(yuan(30_000))
    // 补的是房东的租金，所以这一笔的性质是经营成本：看欠款出自的那一行分账在哪一段。
    expect(repaid?.nature).toBe('cost')
    const after = await settlementPage(ready.projectId, ready.owner.cookie)
    expect(after).toContain('data-owed="0"')
    expect(after).toContain('已补完')
    expect(after).toContain('data-balance="0"')

    expect(
      (await postForm(env, `/p/${ready.projectId}/advance`, { stage: 'closed' }, ready.owner.cookie)).status
    ).toBe(303)
  })

  /** 房东这一期一分不拿，8 万全记欠款：分完之后账上留着这一期收的 5 万，欠房东 8 万。 */
  async function owingProject(name: string): Promise<Short> {
    const ready = await shortPeriod(name)
    expect(
      (
        await plan(ready, [
          [ready.landlordPayout, '0', 'deferred'],
          [ready.investorPayout, '0', 'deferred']
        ])
      ).status
    ).toBe(303)
    await confirmBoth(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    return ready
  }

  it('清算时钱不够：先补欠款，补多少算多少；股东是 0 也要本人确认；分完项目结束', async () => {
    const ready = await owingProject('清算时先补欠款')
    // 留存 = 账上 5 万 − 投进来的 0 − 欠着的 8 万 = −3 万：没有可分红的。
    const page = await settlementPage(ready.projectId, ready.owner.cookie)
    expect(page).toContain(`data-retained="${yuan(-30_000)}"`)
    expect(page).toContain('data-dividendable="0"')
    expect(page).toContain('是负数：以前各期亏的还没有补回来')
    const dividend = await propose(ready.projectId, ready.owner.cookie, 'dividend', '1')
    expect(dividend.status).toBe(422)
    expect(await dividend.text()).toContain('现在最多能分红 ¥0.00')

    // 清算：账上 5 万全部拿去补房东的欠款，还差 3 万；股东分到 0。
    expect((await propose(ready.projectId, ready.owner.cookie, 'liquidation')).status).toBe(303)
    const [line] = await openLinesOf(ready.projectId, ready.investor.subjectId)
    expect(line).toMatchObject({ claim: 'equity', amount_cents: 0, status: 'pending' })
    const proposed = await settlementPage(ready.projectId, ready.investor.cookie)
    expect(proposed).toContain(`data-resolution-arrears="${yuan(50_000)}"`)
    expect(proposed).toContain(`data-resolution-amount="${yuan(50_000)}"`)
    expect((await respondLine(ready.projectId, ready.investor.cookie, String(line?.id), true)).status).toBe(
      303
    )
    expect((await executeResolution(ready.projectId, ready.owner.cookie)).status).toBe(303)

    // 补的是房东的租金，台账上记成经营成本；股东那一行没有钱出去，留着「已确认」。
    expect(await resolutionEntries(ready.projectId)).toEqual([['cost', yuan(50_000)]])
    expect(await debtOf(ready.projectId)).toMatchObject({ paid_cents: yuan(50_000), status: 'open' })
    const paidLine = await database
      .prepare(`SELECT status FROM equity_resolution_lines WHERE id = ?`)
      .bind(String(line?.id))
      .first<{ status: string }>()
    expect(paidLine?.status).toBe('confirmed')
    expect(await stageOf(ready.projectId)).toBe('closed')
    // 没补上的 3 万留在记录上，查得到。
    const after = await settlementPage(ready.projectId, ready.landlord.cookie)
    expect(after).toContain('data-balance="0"')
    expect(after).toContain(`data-owed="${yuan(30_000)}"`)
  })

  it('提出清算之后账变了（有人放弃了欠款）：照旧数分不了，撤回重提之后照新的账算', async () => {
    const ready = await owingProject('清算提出之后账变了')
    expect((await propose(ready.projectId, ready.owner.cookie, 'liquidation')).status).toBe(303)
    const [first] = await openLinesOf(ready.projectId, ready.investor.subjectId)
    expect((await respondLine(ready.projectId, ready.investor.cookie, String(first?.id), true)).status).toBe(
      303
    )
    // 房东说这 8 万不要了。
    const debt = await debtOf(ready.projectId)
    expect(
      (
        await postForm(
          env,
          `/p/${ready.projectId}/settlement/debts/waive`,
          { debtId: String(debt?.id) },
          ready.landlord.cookie
        )
      ).status
    ).toBe(303)

    const stale = await executeResolution(ready.projectId, ready.owner.cookie)
    expect(stale.status).toBe(422)
    expect(await stale.text()).toContain('提出之后账上的数变了，照原来的数分不了。')
    expect(await resolutionEntries(ready.projectId)).toEqual([])
    expect(await stageOf(ready.projectId)).toBe('operating')

    // 撤回重提：没有欠款了，账上的 5 万全归股东。
    expect((await withdrawResolution(ready.projectId, ready.owner.cookie)).status).toBe(303)
    expect((await propose(ready.projectId, ready.owner.cookie, 'liquidation')).status).toBe(303)
    const [second] = await openLinesOf(ready.projectId, ready.investor.subjectId)
    expect(second).toMatchObject({ claim: 'equity', amount_cents: yuan(50_000) })
    expect((await respondLine(ready.projectId, ready.investor.cookie, String(second?.id), true)).status).toBe(
      303
    )
    expect((await executeResolution(ready.projectId, ready.owner.cookie)).status).toBe(303)
    expect(await resolutionEntries(ready.projectId)).toEqual([['dividend', yuan(50_000)]])
    expect(await stageOf(ready.projectId)).toBe('closed')
  })

  it('账上没有钱：没什么可清算的，照实说', async () => {
    const ready = await shortPeriod('账上没钱不用清算')
    expect((await deferPlan(ready)).status).toBe(303)
    await confirmBoth(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    // 收的 5 万都付给房东了，账上是 0。
    const response = await propose(ready.projectId, ready.owner.cookie, 'liquidation')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('项目账上没有钱，没什么可清算的。')
  })

  it('欠款可以分几期补；只有本人能放弃；了结之后改不动', async () => {
    const ready = await shortPeriod('欠款分期补')
    expect((await deferPlan(ready)).status).toBe(303)
    await confirmBoth(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    // 第二期利润只有 2 万：先全拿去补欠款，还欠 1 万，这一期没有可分的。
    const second = await nextPeriod(ready, '2027 年 4 月', '100000', '80000')
    await confirmBoth(ready, second)
    expect((await settle(ready.projectId, ready.owner.cookie, second)).status).toBe(303)
    const debt = await debtOf(ready.projectId)
    expect(debt).toMatchObject({ paid_cents: yuan(20_000), status: 'open' })
    const debtId = debt?.id ?? ''
    expect(await settlementPage(ready.projectId, ready.owner.cookie)).toContain(`data-owed="${yuan(10_000)}"`)

    const waivePath = `/p/${ready.projectId}/settlement/debts/waive`
    // 发起方不能替人说「这笔不要了」。
    const byOwner = await postForm(env, waivePath, { debtId }, ready.owner.cookie)
    expect(byOwner.status).toBe(422)
    expect(await byOwner.text()).toContain('这件事你做不了')
    // 编号不对、编号对但没有这笔，都说没找到。
    for (const wrong of ['abc', crypto.randomUUID()]) {
      const response = await postForm(env, waivePath, { debtId: wrong }, ready.landlord.cookie)
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('没找到')
    }
    const anonymous = await postForm(env, waivePath, { debtId })
    expect(anonymous.status).toBe(303)
    expect(anonymous.headers.get('location')).toContain('/login')
    // 不在运营阶段办不了。
    await placeAtStage(database, ready.projectId, 'funded')
    const wrongStage = await postForm(env, waivePath, { debtId }, ready.landlord.cookie)
    expect(wrongStage.status).toBe(422)
    expect(await wrongStage.text()).toContain('要到「运营」阶段才能办')
    await placeAtStage(database, ready.projectId, 'operating')

    const waived = await postForm(env, waivePath, { debtId }, ready.landlord.cookie)
    expect(waived.status).toBe(303)
    expect(waived.headers.get('location')).toContain('waived')
    expect(await debtOf(ready.projectId)).toMatchObject({ paid_cents: yuan(20_000), status: 'waived' })
    // 提示跟着跳转地址走，所以照跳转去的那一页看。
    const page = await (
      await getPage(env, waived.headers.get('location') ?? '', ready.landlord.cookie)
    ).text()
    expect(page).toContain('本人已放弃')
    expect(page).toContain('data-owed="0"')
    expect(page).toContain('这笔欠款你放弃了')

    const again = await postForm(env, waivePath, { debtId }, ready.landlord.cookie)
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('这笔欠款已经了结了')

    // 数据库层面：了结的欠款改不回来、删不掉；欠款必须对得上它出自的那一行分账。
    await expect(
      database
        .prepare(`UPDATE payout_debts SET status = 'open', closed_at = NULL WHERE id = ?`)
        .bind(debtId)
        .run()
    ).rejects.toThrow(/closed debt cannot be modified/i)
    await expect(
      database.prepare(`DELETE FROM payout_debts WHERE id = ?`).bind(debtId).run()
    ).rejects.toThrow(/cannot be deleted/i)
    await expect(
      database
        .prepare(
          `INSERT INTO payout_debts
             (id, project_id, period_id, payout_id, subject_id, role_name, amount_cents, status, created_at)
           VALUES ('mismatch', ?, ?, ?, ?, '投资人', 100, 'open', '2027-01-01T00:00:00.000Z')`
        )
        .bind(ready.projectId, ready.periodId, ready.investorPayout, ready.landlord.subjectId)
        .run()
    ).rejects.toThrow(/must belong to the payout line/i)

    // 欠款了结之后的一期照常分：没有要补的，利润全部可分。
    const third = await nextPeriod(ready, '2027 年 5 月', '300000', '100000')
    const computed = await settlementPage(ready.projectId, ready.owner.cookie)
    expect(computed).toContain(`data-money="${yuan(200_000)}"`)
    await confirmBoth(ready, third)
    expect((await settle(ready.projectId, ready.owner.cookie, third)).status).toBe(303)
  })

  it('方案说不通、付不出、不是发起方录的，都录不进去，并说清是哪里不对', async () => {
    const ready = await shortPeriod('方案录不进去')
    const full: [string, string, string][] = [
      [ready.landlordPayout, '50000', 'deferred'],
      [ready.investorPayout, '0', 'deferred']
    ]
    const cases: [Response, string][] = [
      [await plan(ready, full, { cookie: ready.investor.cookie }), '只有发起方能做'],
      [await plan(ready, full, { note: '   ' }), '方案还差一句说明'],
      [
        await plan(ready, [[ready.landlordPayout, 'abc', 'deferred'], full[1] as [string, string, string]]),
        '有一行的实付金额填得不对'
      ],
      [
        await plan(ready, [[ready.landlordPayout, '90000', 'deferred'], full[1] as [string, string, string]]),
        '实付不能比它多'
      ],
      [
        await plan(ready, [[ready.landlordPayout, '50000', ''], full[1] as [string, string, string]]),
        '少付的那部分要说清怎么办'
      ],
      [await plan(ready, [full[1] as [string, string, string]]), '方案里缺了「房东」'],
      [
        await plan(ready, [[ready.landlordPayout, '80000', ''], full[1] as [string, string, string]]),
        '照这份方案付，钱还是不够，还差 ¥30,000.00。'
      ],
      [await plan(ready, full, { periodId: 'x' }), '没找到这一期'],
      [await plan(ready, full, { periodId: crypto.randomUUID() }), '没找到这一期']
    ]
    for (const [response, text] of cases) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain(text)
    }

    const anonymous = await postForm(env, `/p/${ready.projectId}/settlement/plan`, {
      periodId: ready.periodId
    })
    expect(anonymous.status).toBe(303)
    expect(anonymous.headers.get('location')).toContain('/login')

    await placeAtStage(database, ready.projectId, 'funded')
    const wrongStage = await plan(ready, full)
    expect(wrongStage.status).toBe(422)
    expect(await wrongStage.text()).toContain('要到「运营」阶段才能办')
    await placeAtStage(database, ready.projectId, 'operating')

    // 一次都没录进去：没有方案，分账行原样。
    const period = await database
      .prepare(`SELECT plan_at FROM settlement_periods WHERE id = ?`)
      .bind(ready.periodId)
      .first<{ plan_at: string | null }>()
    expect(period?.plan_at).toBeNull()
    const line = await database
      .prepare(`SELECT pay_cents, rest FROM payout_lines WHERE id = ?`)
      .bind(ready.landlordPayout)
      .first<{ pay_cents: number | null; rest: string | null }>()
    expect(line).toEqual({ pay_cents: null, rest: null })

    // 还在录数的那一期谈不上方案。
    const collecting = await readyProject('还没核算就录方案')
    const tooEarly = await plan(collecting, [])
    expect(tooEarly.status).toBe(422)
    expect(await tooEarly.text()).toContain('这一期现在不在确认中')
  })

  it('本人这一期不要了：不记欠款，那部分也不再算应得；方案录了还能改', async () => {
    const ready = await shortPeriod('这一期不要了')
    expect((await deferPlan(ready)).status).toBe(303)
    expect(await settlementPage(ready.projectId, ready.owner.cookie)).toContain('改这份实付方案')
    // 又谈了一轮：房东说这 3 万不要了。
    const changed = await plan(
      ready,
      [
        [ready.landlordPayout, '50000', 'waived'],
        [ready.investorPayout, '0', 'waived']
      ],
      { note: '房东同意这一期只收 5 万，其余不再追。' }
    )
    expect(changed.status).toBe(303)
    expect(await settlementPage(ready.projectId, ready.landlord.cookie)).toContain('本人这一期不要了')

    await confirmBoth(ready, ready.periodId)
    expect((await settle(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    expect(await debtOf(ready.projectId)).toBeNull()
    const page = await settlementPage(ready.projectId, ready.owner.cookie)
    expect(page).toContain('data-owed="0"')
    expect(page).not.toContain('data-debts')
    const holdings = await (await getPage(env, '/me/holdings', ready.landlord.cookie)).text()
    expect(holdings).toContain(`data-holdings-total="${yuan(50_000)}"`)
  })

  it('有人提异议：分账单上的其他各方和发起方收到提醒；异议都撤了、钱也够，提醒才销', async () => {
    const ready = await readyProject('异议要提醒')
    expect(
      (await record(ready.projectId, ready.owner.cookie, ready.periodId, '300000', '100000')).status
    ).toBe(303)
    expect((await compute(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)
    const landlordPayout = await payoutOf(ready.periodId, ready.landlord.subjectId)
    const investorPayout = await payoutOf(ready.periodId, ready.investor.subjectId)

    expect(
      (await respond(ready.projectId, ready.investor.cookie, investorPayout, false, '收入对不上')).status
    ).toBe(303)
    const first = await attention(ready.projectId)
    // 提异议的人自己不用提醒。
    expect(first.map((item) => item.subject_id).sort()).toEqual(
      [ready.owner.subjectId, ready.landlord.subjectId].sort()
    )
    for (const notice of first) {
      expect(notice.title).toContain('有人提了异议，这一期暂时分不了')
      expect(notice.done_at).toBeNull()
    }

    // 房东也提了异议，随后撤回：投资人的异议还在，提醒不销。
    expect(
      (await respond(ready.projectId, ready.landlord.cookie, landlordPayout, false, '我也核一下')).status
    ).toBe(303)
    expect((await respond(ready.projectId, ready.landlord.cookie, landlordPayout, true)).status).toBe(303)
    const middle = await attention(ready.projectId)
    expect(middle).toHaveLength(3)
    expect(middle.filter((item) => item.done_at === null)).toHaveLength(3)

    // 最后一条异议也撤了，钱够付：这一期没有要商量的事了。
    expect((await respond(ready.projectId, ready.investor.cookie, investorPayout, true)).status).toBe(303)
    expect((await attention(ready.projectId)).filter((item) => item.done_at === null)).toEqual([])
  })

  it('异议撤了但钱还是不够：提醒留着', async () => {
    const ready = await shortPeriod('异议撤了钱还不够')
    expect(
      (await respond(ready.projectId, ready.landlord.cookie, ready.landlordPayout, false, '先别付')).status
    ).toBe(303)
    expect((await respond(ready.projectId, ready.landlord.cookie, ready.landlordPayout, true)).status).toBe(
      303
    )
    const notices = await attention(ready.projectId)
    expect(notices).toHaveLength(3)
    expect(notices.filter((item) => item.done_at === null)).toHaveLength(3)
  })

  it('退回重算：方案一并作废，各方的提醒销掉', async () => {
    const ready = await shortPeriod('退回清掉方案')
    expect((await deferPlan(ready)).status).toBe(303)
    // 又有人提了异议，发起方决定退回去重新录数。
    expect(
      (await respond(ready.projectId, ready.landlord.cookie, ready.landlordPayout, false, '数不对')).status
    ).toBe(303)
    expect((await reopen(ready.projectId, ready.owner.cookie, ready.periodId)).status).toBe(303)

    const period = await database
      .prepare(
        `SELECT status, plan_at, plan_note, plan_uses_capital, repay_cents FROM settlement_periods WHERE id = ?`
      )
      .bind(ready.periodId)
      .first()
    expect(period).toEqual({
      status: 'collecting',
      plan_at: null,
      plan_note: '',
      plan_uses_capital: 0,
      repay_cents: 0
    })
    expect((await attention(ready.projectId)).filter((item) => item.done_at === null)).toEqual([])
  })

  it('迁移之前算出来的旧分账没有记顺位，页面上不硬编一个', async () => {
    const ready = await shortPeriod('旧分账没有顺位')
    await database
      .prepare(`UPDATE payout_lines SET position = 0 WHERE period_id = ?`)
      .bind(ready.periodId)
      .run()
    expect(await settlementPage(ready.projectId, ready.owner.cookie)).not.toContain('data-rank')
  })

  it('数据库层面：实付不能超过应得，少付了必须说清差额的去向', async () => {
    const ready = await shortPeriod('方案的约束')
    const attempts = [
      `UPDATE payout_lines SET pay_cents = amount_cents + 1 WHERE id = ?`,
      `UPDATE payout_lines SET pay_cents = 0 WHERE id = ?`,
      `UPDATE payout_lines SET pay_cents = 0, rest = 'later' WHERE id = ?`,
      `UPDATE payout_lines SET rest = 'deferred' WHERE id = ?`
    ]
    for (const sql of attempts) {
      await expect(database.prepare(sql).bind(ready.landlordPayout).run()).rejects.toThrow(
        /payout plan must pay between zero and the amount due/i
      )
    }
  })
})
