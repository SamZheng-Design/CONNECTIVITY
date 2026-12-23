/**
 * 项目页 · 到位的网址测试：从应用入口发真实请求，走真实的登录、实名、
 * 建项目、开要约、认购、签约流程。
 *
 * 这一份守着六件事：
 *
 *   一、**平台不碰钱。** 账户是外部机构开的，平台只存它给的编号；
 *      每一笔「到账」也只存流水号，不存凭证本身。
 *
 *   二、**出钱的金额只能来自认购。** 没有认购撑着的资金角色一项也不列——
 *      「待补」不当作零（R10）。
 *
 *   三、R3 一行参与一项应到位。一个人既出钱又出场地，那是两项。
 *
 *   四、**说「我交了」只有本人做得了。** 发起方替不了别人宣布他出了钱。
 *
 *   五、**核验过的就定了。** 这是治理规矩在钱这一侧的落点。
 *
 *   六、**余额是算出来的。** 已核验的那几笔加总，不单独存一个数。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement, setDebtTermsStatement } from '../../../src/features/model/repo'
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
  return `133${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

type Person = { cookie: string; subjectId: string }

/**
 * 注册一个已实名、已开户的人。
 *
 * 签约要求「已开户」（contract.sign），出钱也要求「已开户」（funding.pay）。
 * 开户本身是外部机构的事，这里直接写库，相当于「支付机构那边已经开好户了」。
 */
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

/** 只实名、没开户的人。用来验「出钱要求已开户」。 */
async function verifiedOnlyPerson(legalName: string): Promise<Person> {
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
  // 准备步骤先要开要约、认购，那只在「募资」阶段办（DR-050）。签约、到位时再各自摆过去。
  await placeAtStage(database, id, 'funding')
  return id
}

async function addRole(
  projectId: string,
  input: { name: string; amountCents: number; category: 'capital' | 'resource'; lends?: boolean }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: input.category,
      stage: input.category === 'resource' ? 'cost' : 'distribution',
      reward: 'fixed',
      amountCents: input.amountCents,
      perMille: null,
      base: null,
      weight: null,
      priority: 10,
      contribution: '线下谈定',
      benefit: '按约定拿',
      basis: '线下谈定的条款',
      origin: 'added',
      position: 0,
      // 这个角色出的钱是不是借给项目的。台账照它记钱的性质（迁移 0026）。
      lends: input.lends ?? false,
      shareUnits: 0,
      // 权益没填齐的项目发不了方案：不是借款的角色都持 1 股。
      equityUnits: input.lends === true ? 0 : 1
    }),
    // 借款的角色要有债权的条款。年利率 0：这一份测的是钱的性质，不是利息。
    ...(input.lends === true
      ? [
          setDebtTermsStatement(
            database,
            projectId,
            { annualRateBp: 0, periodsPerYear: 12, periods: 12, method: 'bullet' },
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
  subjectId: string
): Promise<void> {
  const response = await postForm(
    env,
    `/p/${projectId}/roles/participations`,
    { roleId, subjectId, units: '1', note: '' },
    ownerCookie
  )
  expect(response.status).toBe(303)
}

async function openOffer(projectId: string, cookie: string, roleId: string): Promise<string> {
  const response = await postForm(
    env,
    `/p/${projectId}/funding/offers`,
    {
      roleId,
      unitPriceYuan: '10000',
      totalUnits: '10',
      minUnits: '1',
      closesAt: '2099-12-31',
      note: ''
    },
    cookie
  )
  expect(response.status).toBe(303)
  const row = await database
    .prepare(`SELECT id FROM funding_offers WHERE project_id = ? AND role_id = ?`)
    .bind(projectId, roleId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('没有开成要约')
  }
  return row.id
}

async function subscribe(projectId: string, cookie: string, offerId: string, units: string): Promise<void> {
  const response = await postForm(
    env,
    `/p/${projectId}/funding/subscribe`,
    { offerId, units, note: '' },
    cookie
  )
  expect(response.status).toBe(303)
}

/** 发布方案、生成合约、让每个当事方都签掉。到位的前提是合约全签完。 */
async function signEverything(projectId: string, ownerCookie: string, parties: Person[]): Promise<void> {
  await placeAtStage(database, projectId, 'signing')
  expect(
    (await postForm(env, `/p/${projectId}/proposal/versions`, { summary: '' }, ownerCookie)).status
  ).toBe(303)
  expect((await postForm(env, `/p/${projectId}/contracts/generate`, {}, ownerCookie)).status).toBe(303)
  for (const party of parties) {
    const rows = await database
      .prepare(`SELECT id FROM contracts WHERE project_id = ? AND subject_id = ? AND status = 'pending'`)
      .bind(projectId, party.subjectId)
      .all<{ id: string }>()
    for (const row of rows.results) {
      expect(
        (await postForm(env, `/p/${projectId}/contracts/sign`, { contractId: row.id }, party.cookie)).status
      ).toBe(303)
    }
  }
  // 合约签完，进入「到位」：开账户、列清单、交付、核验都在这个阶段办。
  await placeAtStage(database, projectId, 'funded')
}

async function openAccount(projectId: string, cookie: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/ledger/account`, {}, cookie)
}

async function listContributions(projectId: string, cookie: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/ledger/list`, {}, cookie)
}

async function deliver(
  projectId: string,
  cookie: string,
  contributionId: string,
  note = ''
): Promise<Response> {
  return await postForm(env, `/p/${projectId}/ledger/deliver`, { contributionId, note }, cookie)
}

async function verify(projectId: string, cookie: string, contributionId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/ledger/verify`, { contributionId }, cookie)
}

async function returnBack(projectId: string, cookie: string, contributionId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/ledger/return`, { contributionId }, cookie)
}

/** 某个人在这个项目里那一项应到位的编号。 */
async function contributionOf(projectId: string, subjectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT id FROM contributions WHERE project_id = ? AND subject_id = ? LIMIT 1`)
    .bind(projectId, subjectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这一项应到位')
  }
  return row.id
}

/**
 * 摆好一个「合约都签完、账户也开好」的项目：
 * 一个出钱的角色（认购 6 份 = 60 万）、一个出场地的角色。
 */
async function readyProject(name: string): Promise<{
  projectId: string
  owner: Person
  investor: Person
  landlord: Person
}> {
  const owner = await onboardedPerson('发起人')
  const projectId = await newProject(owner.cookie, name)
  const capitalRole = await addRole(projectId, {
    name: '投资人',
    amountCents: yuan(1_000_000),
    category: 'capital'
  })
  const landlordRole = await addRole(projectId, {
    name: '房东',
    amountCents: yuan(80_000),
    category: 'resource'
  })

  const offerId = await openOffer(projectId, owner.cookie, capitalRole)
  const investor = await onboardedPerson('出钱的人')
  await subscribe(projectId, investor.cookie, offerId, '6')

  const landlord = await onboardedPerson('出场地的人')
  await invite(projectId, owner.cookie, landlord.cookie)
  await assign(projectId, owner.cookie, landlordRole, landlord.subjectId)

  await signEverything(projectId, owner.cookie, [investor, landlord])
  expect((await openAccount(projectId, owner.cookie)).status).toBe(303)
  return { projectId, owner, investor, landlord }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000031')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('项目账户：平台不碰钱', () => {
  it('开户之后页面显示外部编号，并标明是示意', async () => {
    const { projectId, owner } = await readyProject('开户')
    const page = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    expect(page).toContain('账户已开立')
    expect(page).toContain('simulated:acct:')
    expect(page).toContain('data-simulated="tag"')
  })

  it('一个项目只有一个账户', async () => {
    const { projectId, owner } = await readyProject('只有一个账户')
    const response = await openAccount(projectId, owner.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经有账户了')
  })

  it('只有发起方能开户', async () => {
    const owner = await onboardedPerson('不给别人开的发起人')
    const projectId = await newProject(owner.cookie, '别人开不了户')
    const other = await onboardedPerson('想开户的成员')
    await invite(projectId, owner.cookie, other.cookie)

    const response = await openAccount(projectId, other.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })

  it('账户改不了也删不掉：它是外部编号的存根', async () => {
    const { projectId } = await readyProject('账户动不了')
    await expect(
      database
        .prepare(`UPDATE project_accounts SET external_id = 'x' WHERE project_id = ?`)
        .bind(projectId)
        .run()
    ).rejects.toThrow(/cannot be modified/i)
    await expect(
      database.prepare(`DELETE FROM project_accounts WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow(/cannot be deleted/i)
  })

  it('没开户就列清单，先拦住', async () => {
    const owner = await onboardedPerson('没开户的发起人')
    const projectId = await newProject(owner.cookie, '没开户就列清单')
    const roleId = await addRole(projectId, {
      name: '房东',
      amountCents: yuan(80_000),
      category: 'resource'
    })
    const landlord = await onboardedPerson('房东甲')
    await invite(projectId, owner.cookie, landlord.cookie)
    await assign(projectId, owner.cookie, roleId, landlord.subjectId)
    await signEverything(projectId, owner.cookie, [landlord])

    const response = await listContributions(projectId, owner.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('项目还没有账户')
  })
})

describe('按合约列清单（R3、R10）', () => {
  it('合约没签完就列不了：到位是按合约来的', async () => {
    const owner = await onboardedPerson('合约没签完的发起人')
    const projectId = await newProject(owner.cookie, '合约没签完')
    const roleId = await addRole(projectId, {
      name: '房东',
      amountCents: yuan(80_000),
      category: 'resource'
    })
    const landlord = await onboardedPerson('没签字的房东')
    await invite(projectId, owner.cookie, landlord.cookie)
    await assign(projectId, owner.cookie, roleId, landlord.subjectId)
    expect(
      (await postForm(env, `/p/${projectId}/proposal/versions`, { summary: '' }, owner.cookie)).status
    ).toBe(303)
    await placeAtStage(database, projectId, 'signing')
    expect((await postForm(env, `/p/${projectId}/contracts/generate`, {}, owner.cookie)).status).toBe(303)
    // 合约还没签完，正常走不到「到位」（推进时会被拦）。这里直接摆过去，
    // 是为了验到位这一侧自己的那道检查：就算阶段到了，没签完的也列不了、交不了。
    await placeAtStage(database, projectId, 'funded')
    expect((await openAccount(projectId, owner.cookie)).status).toBe(303)

    const response = await listContributions(projectId, owner.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('还有合约没签完')
  })

  it('一行参与一项，出钱和出场地分开记（R3）', async () => {
    const { projectId, owner, investor, landlord } = await readyProject('一行一项')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)

    const rows = await database
      .prepare(`SELECT subject_id, kind, amount_cents FROM contributions WHERE project_id = ?`)
      .bind(projectId)
      .all<{ subject_id: string; kind: string; amount_cents: number }>()
    expect(rows.results).toHaveLength(2)

    const cash = rows.results.find((row) => row.subject_id === investor.subjectId)
    expect(cash?.kind).toBe('cash')
    // 认了 6 份、每份 1 万 = 60 万。金额来自认购，不是发起方填的。
    expect(cash?.amount_cents).toBe(yuan(60_000))

    const inKind = rows.results.find((row) => row.subject_id === landlord.subjectId)
    expect(inKind?.kind).toBe('in_kind')
    // 出场地的不走项目账户，所以挂零。
    expect(inKind?.amount_cents).toBe(0)
  })

  it('出钱的角色没有人认购，就一项也不列——「待补」不当作零（R10）', async () => {
    const owner = await onboardedPerson('没募资的发起人')
    const projectId = await newProject(owner.cookie, '没认购不列')
    const capitalRole = await addRole(projectId, {
      name: '投资人',
      amountCents: yuan(1_000_000),
      category: 'capital'
    })
    // 直接指派一个投资人，但不走募资——他没有认购撑着。
    const investor = await onboardedPerson('没认购的投资人')
    await invite(projectId, owner.cookie, investor.cookie)
    await assign(projectId, owner.cookie, capitalRole, investor.subjectId)
    await signEverything(projectId, owner.cookie, [investor])
    expect((await openAccount(projectId, owner.cookie)).status).toBe(303)

    const response = await listContributions(projectId, owner.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没有新的要列')

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM contributions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(0)
  })

  it('重复列不会多出条目', async () => {
    const { projectId, owner } = await readyProject('重复列')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const again = await listContributions(projectId, owner.cookie)
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('没有新的要列')

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM contributions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(2)
  })

  it('只有发起方能列清单', async () => {
    const { projectId, investor } = await readyProject('成员列不了')
    const response = await listContributions(projectId, investor.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })

  it('金额和种类列好之后改不动：要改金额得回去改认购', async () => {
    const { projectId, owner, investor } = await readyProject('金额冻住')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    await expect(
      database.prepare(`UPDATE contributions SET amount_cents = 1 WHERE id = ?`).bind(id).run()
    ).rejects.toThrow(/cannot change its kind or amount/i)
  })

  it('到位记录删不掉：谁出了多少要一直查得到', async () => {
    const { projectId, owner, investor } = await readyProject('删不掉')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    await expect(database.prepare(`DELETE FROM contributions WHERE id = ?`).bind(id).run()).rejects.toThrow(
      /cannot be deleted/i
    )
  })
})

describe('说「我交了」只有本人做得了', () => {
  it('出钱的本人标一下，接回支付机构的流水号', async () => {
    const { projectId, owner, investor } = await readyProject('本人出资')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    expect((await deliver(projectId, investor.cookie, id, '已从公司账户转出')).status).toBe(303)

    const row = await database
      .prepare(`SELECT status, external_id, delivered_note FROM contributions WHERE id = ?`)
      .bind(id)
      .first<{ status: string; external_id: string; delivered_note: string }>()
    expect(row?.status).toBe('delivered')
    // 平台只存这个号，真凭证在支付机构那里。
    expect(row?.external_id).toContain('simulated:pay:')
    expect(row?.delivered_note).toBe('已从公司账户转出')
  })

  it('出场地的那一项不走支付机构，没有流水号', async () => {
    const { projectId, owner, landlord } = await readyProject('交场地')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, landlord.subjectId)

    expect((await deliver(projectId, landlord.cookie, id, '钥匙已交')).status).toBe(303)

    const row = await database
      .prepare(`SELECT status, external_id FROM contributions WHERE id = ?`)
      .bind(id)
      .first<{ status: string; external_id: string }>()
    expect(row?.status).toBe('delivered')
    expect(row?.external_id).toBe('')
  })

  it('发起方替不了别人宣布他出了钱——这是最该守住的一条', async () => {
    const { projectId, owner, investor } = await readyProject('发起方替不了')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    const response = await deliver(projectId, owner.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有本人能做')

    const row = await database
      .prepare(`SELECT status FROM contributions WHERE id = ?`)
      .bind(id)
      .first<{ status: string }>()
    expect(row?.status).toBe('pending')
  })

  it('不是当事方的人，页面上连入口都看不到', async () => {
    const { projectId, owner, landlord } = await readyProject('看不到入口')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/ledger`, landlord.cookie)).text()
    expect(page).toContain('本人来标')
  })

  it('同一项标两次被挡住', async () => {
    const { projectId, owner, investor } = await readyProject('标两次')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)

    const response = await deliver(projectId, investor.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经标过了')
  })

  it('出钱要求「已开户」：只实名的人被门槛挡住', async () => {
    const owner = await onboardedPerson('有未开户成员的发起人')
    const projectId = await newProject(owner.cookie, '未开户不能出资')
    const roleId = await addRole(projectId, {
      name: '房东',
      amountCents: yuan(80_000),
      category: 'resource'
    })
    // 这一位只实名、没开户——所以他连合约都签不了，先让他签不了也没关系：
    // 这里要验的是「出钱」这一步的门槛。
    const landlord = await verifiedOnlyPerson('只实名的房东')
    await invite(projectId, owner.cookie, landlord.cookie)
    await assign(projectId, owner.cookie, roleId, landlord.subjectId)
    expect(
      (await postForm(env, `/p/${projectId}/proposal/versions`, { summary: '' }, owner.cookie)).status
    ).toBe(303)
    await placeAtStage(database, projectId, 'signing')
    expect((await postForm(env, `/p/${projectId}/contracts/generate`, {}, owner.cookie)).status).toBe(303)
    // 合约还没签完，正常走不到「到位」（推进时会被拦）。这里直接摆过去，
    // 是为了验到位这一侧自己的那道检查：就算阶段到了，没签完的也列不了、交不了。
    await placeAtStage(database, projectId, 'funded')
    expect((await openAccount(projectId, owner.cookie)).status).toBe(303)

    const response = await deliver(projectId, landlord.cookie, '00000000-0000-4000-8000-000000000000')
    // 没有交成，而是被带去办开户，并记着办完回到「到位」这一页。
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      `/verify?step=onboard&next=${encodeURIComponent(`/p/${projectId}/ledger`)}`
    )
  })

  it('说明超过 200 字时当场拦住', async () => {
    const { projectId, owner, investor } = await readyProject('说明太长')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    const response = await deliver(projectId, investor.cookie, id, 'x'.repeat(201))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('最多 200 字')
  })

  it('编号格式不对时当场拦住', async () => {
    const { projectId, investor } = await readyProject('交付编号不对')
    const response = await deliver(projectId, investor.cookie, '不是编号')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一项')
  })
})

describe('核验过的就定了', () => {
  it('发起方核验之后，这一项算到位', async () => {
    const { projectId, owner, investor } = await readyProject('核验通过')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)

    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)
    const row = await database
      .prepare(`SELECT status, verified_at FROM contributions WHERE id = ?`)
      .bind(id)
      .first<{ status: string; verified_at: string | null }>()
    expect(row?.status).toBe('verified')
    expect(row?.verified_at).not.toBeNull()
  })

  it('核验过的改不动——数据库层面也拦着', async () => {
    const { projectId, owner, investor } = await readyProject('核验后锁死')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)

    await expect(
      database.prepare(`UPDATE contributions SET status = 'pending' WHERE id = ?`).bind(id).run()
    ).rejects.toThrow(/cannot be modified/i)
  })

  it('核验过之后再核验一次，被挡住', async () => {
    const { projectId, owner, investor } = await readyProject('核验两次')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)

    const response = await verify(projectId, owner.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经核验过了')
  })

  it('没人说交了的东西核验不了', async () => {
    const { projectId, owner, investor } = await readyProject('还没交就核验')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    const response = await verify(projectId, owner.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('还没人说交了')
  })

  it('只有发起方能核验', async () => {
    const { projectId, owner, investor } = await readyProject('成员核验不了')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)

    const response = await verify(projectId, investor.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })

  it('发起方打回：退回还没到位，可以重来一次', async () => {
    const { projectId, owner, investor } = await readyProject('打回重来')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id, '转过去了')).status).toBe(303)

    expect((await returnBack(projectId, owner.cookie, id)).status).toBe(303)
    const row = await database
      .prepare(`SELECT status, delivered_at, delivered_note, external_id FROM contributions WHERE id = ?`)
      .bind(id)
      .first<{ status: string; delivered_at: string | null; delivered_note: string; external_id: string }>()
    expect(row?.status).toBe('pending')
    // 交付时间和流水号一起清掉：留着会让人以为它还有效。
    expect(row?.delivered_at).toBeNull()
    expect(row?.delivered_note).toBe('')
    expect(row?.external_id).toBe('')

    // 可以重来一次。
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
  })

  it('核验过的打不回', async () => {
    const { projectId, owner, investor } = await readyProject('核验后打不回')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)

    const response = await returnBack(projectId, owner.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经核验过了')
  })

  it('还没交付的打不回', async () => {
    const { projectId, owner, investor } = await readyProject('没交付打不回')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    const response = await returnBack(projectId, owner.cookie, id)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('还没人说交了')
  })

  it('核验一项不存在的，返回「没找到」', async () => {
    const { projectId, owner } = await readyProject('核验不存在的')
    const response = await verify(projectId, owner.cookie, '00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一项')
  })

  it('打回时编号格式不对，当场拦住', async () => {
    const { projectId, owner } = await readyProject('打回编号不对')
    const response = await returnBack(projectId, owner.cookie, '不是编号')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一项')
  })
})

describe('余额是算出来的，不单独存', () => {
  it('核验之前余额是零，核验之后变成那一笔的金额', async () => {
    const { projectId, owner, investor } = await readyProject('余额推算')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    const before = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    expect(before).toContain('data-received="0"')

    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    // 只是「说交了」还不算到位。
    const midway = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    expect(midway).toContain('data-received="0"')

    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)
    const after = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    expect(after).toContain(`data-received="${yuan(60_000)}"`)
  })

  it('出场地的那一项不计入金额，但计入项数', async () => {
    const { projectId, owner, landlord } = await readyProject('场地不计金额')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, landlord.subjectId)
    expect((await deliver(projectId, landlord.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    // 场地核验过了，但账户上没多一分钱。
    expect(page).toContain('data-received="0"')
    expect(page).toContain('1 / 2 项')
  })
})

describe('看得到和改得了是两件事（R12、R13）', () => {
  it('只看得到摘要的路人打不开这一页——谁出了多少钱不是对外的', async () => {
    const { projectId, owner } = await readyProject('路人看不到')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const stranger = await onboardedPerson('路过的人')

    const response = await getPage(env, `/p/${projectId}/ledger`, stranger.cookie)
    expect(response.status).toBe(404)
  })

  it('成员看得到全部清单，但没有列清单和核验的入口', async () => {
    const { projectId, owner, investor } = await readyProject('成员看得到')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/ledger`, investor.cookie)).text()
    expect(page).toContain('投资人')
    expect(page).toContain('房东')
    expect(page).not.toContain('按合约列清单')
    expect(page).not.toContain('开立项目账户')
  })

  it('还没开户时，页面说清下一步', async () => {
    const owner = await onboardedPerson('刚建项目的发起人')
    const projectId = await newProject(owner.cookie, '还没开户')
    const page = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    expect(page).toContain('还没有项目账户')
    expect(page).toContain('开立项目账户')
  })

  it('没登录就提交，跳到登录页（表单用 303）', async () => {
    const { projectId } = await readyProject('没登录')
    const response = await postForm(env, `/p/${projectId}/ledger/account`, {})
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('/login')
  })
})

describe('核验一笔就往台账记一笔（R8，DR-050）', () => {
  it('现金出资核验之后，台账上多一笔「出资到位」，金额、当事方、对应哪一项都对得上', async () => {
    const { projectId, owner, investor } = await readyProject('出资进台账')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)

    // 只是「说交了」还不记：钱可能还在路上。
    const midway = await database
      .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(midway?.n).toBe(0)

    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)
    const entries = await database
      .prepare(
        `SELECT direction, kind, amount_cents AS cents, subject_id, contribution_id, period_id, summary
           FROM ledger_entries WHERE project_id = ?`
      )
      .bind(projectId)
      .all<{
        direction: string
        kind: string
        cents: number
        subject_id: string
        contribution_id: string
        period_id: string | null
        summary: string
      }>()
    expect(entries.results).toHaveLength(1)
    expect(entries.results[0]).toMatchObject({
      direction: 'in',
      kind: 'contribution',
      cents: yuan(60_000),
      subject_id: investor.subjectId,
      contribution_id: id,
      period_id: null
    })
    expect(entries.results[0]?.summary).toContain('出资到位（投资人）')
  })

  it('非现金贡献核验之后不记台账：房子和时间不走项目账户', async () => {
    const { projectId, owner, landlord } = await readyProject('场地不进台账')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, landlord.subjectId)
    expect((await deliver(projectId, landlord.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)
    const entries = await database
      .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(entries?.n).toBe(0)
  })

  it('同一项出资最多进一次台账：再核验一次不多记，直接往库里插第二笔也插不进', async () => {
    const { projectId, owner, investor } = await readyProject('不重复记')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(422)

    await expect(
      database
        .prepare(
          `INSERT INTO ledger_entries
             (id, project_id, direction, kind, nature, amount_cents, summary, contribution_id, occurred_at,
              created_by_account_id)
           SELECT 'dup-' || c.id, c.project_id, 'in', 'contribution', 'investment', c.amount_cents, '重复的一笔', c.id,
                  c.verified_at, c.created_by_account_id
             FROM contributions AS c WHERE c.id = ?`
        )
        .bind(id)
        .run()
    ).rejects.toThrow()
    const entries = await database
      .prepare(`SELECT COUNT(*) AS n FROM ledger_entries WHERE contribution_id = ?`)
      .bind(id)
      .first<{ n: number }>()
    expect(entries?.n).toBe(1)
  })

  it('出资流水不能挂到别的项目名下', async () => {
    const mine = await readyProject('这个项目的出资')
    const other = await readyProject('别的项目')
    expect((await listContributions(mine.projectId, mine.owner.cookie)).status).toBe(303)
    const id = await contributionOf(mine.projectId, mine.investor.subjectId)
    await expect(
      database
        .prepare(
          `INSERT INTO ledger_entries
             (id, project_id, direction, kind, nature, amount_cents, summary, contribution_id, occurred_at,
              created_by_account_id)
           SELECT 'cross-' || c.id, ?, 'in', 'contribution', 'investment', c.amount_cents, '挂错项目', c.id,
                  '2027-01-01T00:00:00.000Z', c.created_by_account_id
             FROM contributions AS c WHERE c.id = ?`
        )
        .bind(other.projectId, id)
        .run()
    ).rejects.toThrow(/same project/)
  })
})

describe('台账记下每一笔钱的性质（迁移 0026）', () => {
  /**
   * 摆一个既有投资人、又有出借人的项目：投资人认 6 份（6 万），出借人认 4 份（4 万），
   * 合约签完、账户开好、清单列好。
   */
  async function mixedProject(name: string): Promise<{
    projectId: string
    owner: Person
    investor: Person
    lender: Person
  }> {
    const owner = await onboardedPerson('发起人')
    const projectId = await newProject(owner.cookie, name)
    const investorRole = await addRole(projectId, {
      name: '投资人',
      amountCents: yuan(1_000_000),
      category: 'capital'
    })
    const lenderRole = await addRole(projectId, {
      name: '出借人',
      amountCents: yuan(1_000_000),
      category: 'capital',
      lends: true
    })
    const investor = await onboardedPerson('出钱的人')
    await subscribe(projectId, investor.cookie, await openOffer(projectId, owner.cookie, investorRole), '6')
    const lender = await onboardedPerson('借钱给项目的人')
    await subscribe(projectId, lender.cookie, await openOffer(projectId, owner.cookie, lenderRole), '4')

    await signEverything(projectId, owner.cookie, [investor, lender])
    expect((await openAccount(projectId, owner.cookie)).status).toBe(303)
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    return { projectId, owner, investor, lender }
  }

  /** 这个项目台账上的出资流水：谁、什么性质、多少钱。 */
  async function contributionEntries(projectId: string) {
    const rows = await database
      .prepare(
        `SELECT subject_id, kind, nature, amount_cents AS cents FROM ledger_entries
          WHERE project_id = ? ORDER BY amount_cents DESC`
      )
      .bind(projectId)
      .all<{ subject_id: string; kind: string; nature: string; cents: number }>()
    return rows.results
  }

  /** 绕过程序，直接给一项出资记一笔指定性质的流水。 */
  function rawEntry(contributionId: string, nature: string): Promise<D1Result> {
    return database
      .prepare(
        `INSERT INTO ledger_entries
           (id, project_id, direction, kind, nature, amount_cents, summary, contribution_id, occurred_at,
            created_by_account_id)
         SELECT 'wrong-' || c.id, c.project_id, 'in', 'contribution', ?, c.amount_cents, '性质记错的一笔', c.id,
                '2027-01-01T00:00:00.000Z', c.created_by_account_id
           FROM contributions AS c WHERE c.id = ?`
      )
      .bind(nature, contributionId)
      .run()
  }

  it('投资人的钱记成投资款，出借人的钱记成借款；结算页上分开标，并单列借来的有多少', async () => {
    const { projectId, owner, investor, lender } = await mixedProject('两种钱')
    for (const person of [investor, lender]) {
      const id = await contributionOf(projectId, person.subjectId)
      expect((await deliver(projectId, person.cookie, id)).status).toBe(303)
      expect((await verify(projectId, owner.cookie, id)).status).toBe(303)
    }

    expect(await contributionEntries(projectId)).toEqual([
      { subject_id: investor.subjectId, kind: 'contribution', nature: 'investment', cents: yuan(60_000) },
      { subject_id: lender.subjectId, kind: 'contribution', nature: 'loan', cents: yuan(40_000) }
    ])

    // 两种钱都是到位的钱：「已到位」是 10 万。
    const ledger = await (await getPage(env, `/p/${projectId}/ledger`, owner.cookie)).text()
    expect(ledger).toContain(`data-received="${yuan(100_000)}"`)

    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('data-entry-nature="investment"')
    expect(page).toContain('投资款到位')
    expect(page).toContain('data-entry-nature="loan"')
    expect(page).toContain('借款到位')
    // 投入款这一本两种都算；其中借来的 4 万单列出来——它要还。
    expect(page).toContain(`data-invested="${yuan(100_000)}"`)
    expect(page).toContain(`data-borrowed="${yuan(40_000)}"`)
    expect(page).toContain('投入款里借来的')
  })

  it('没有借款的项目，结算页上不出现「借来的」那一栏', async () => {
    const { projectId, owner, investor } = await readyProject('没有借款')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('data-borrowed="0"')
    expect(page).toContain('投资款到位')
    expect(page).not.toContain('投入款里借来的')
    expect(page).not.toContain('借款到位')
  })

  it('性质记下就定了：钱到位之后再把角色改成借款，已经记的那一笔还是投资款', async () => {
    const { projectId, owner, investor } = await readyProject('角色后来改了')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)
    expect((await deliver(projectId, investor.cookie, id)).status).toBe(303)
    expect((await verify(projectId, owner.cookie, id)).status).toBe(303)

    // 直接改库，相当于发起方事后把这个角色的权益改了。借款的角色不能同时持股（建表的约束），所以股数一起清掉。
    await database
      .prepare(
        `UPDATE project_roles SET lends = 1, equity_units = 0 WHERE project_id = ? AND name = '投资人'`
      )
      .bind(projectId)
      .run()

    expect((await contributionEntries(projectId)).map((row) => row.nature)).toEqual(['investment'])
    const page = await (await getPage(env, `/p/${projectId}/settlement`, owner.cookie)).text()
    expect(page).toContain('data-borrowed="0"')
  })

  it('绕过程序把投资人的出资记成借款，数据库不收；把出借人的记成投资款，也不收', async () => {
    const { projectId, investor, lender } = await mixedProject('性质记错')
    const investorContribution = await contributionOf(projectId, investor.subjectId)
    const lenderContribution = await contributionOf(projectId, lender.subjectId)

    await expect(rawEntry(investorContribution, 'loan')).rejects.toThrow(/nature of its role/)
    await expect(rawEntry(lenderContribution, 'investment')).rejects.toThrow(/nature of its role/)
    // 出资到位只能是这两种钱之一。
    await expect(rawEntry(investorContribution, 'dividend')).rejects.toThrow()
    expect(await contributionEntries(projectId)).toEqual([])
  })
})

describe('到位只在「到位」阶段办（DR-050）', () => {
  it('项目不在到位阶段时，开账户、列清单、交付、核验、打回都办不了', async () => {
    const { projectId, owner, investor } = await readyProject('阶段不对')
    expect((await listContributions(projectId, owner.cookie)).status).toBe(303)
    const id = await contributionOf(projectId, investor.subjectId)

    await placeAtStage(database, projectId, 'signing')
    const attempts = [
      await openAccount(projectId, owner.cookie),
      await listContributions(projectId, owner.cookie),
      await deliver(projectId, investor.cookie, id),
      await verify(projectId, owner.cookie, id),
      await returnBack(projectId, owner.cookie, id)
    ]
    for (const response of attempts) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain(
        '项目现在在「签约」阶段，出资到位和核验要到「到位」阶段才能办。'
      )
    }
    const row = await database
      .prepare(`SELECT status FROM contributions WHERE id = ?`)
      .bind(id)
      .first<{ status: string }>()
    expect(row?.status).toBe('pending')
  })
})
