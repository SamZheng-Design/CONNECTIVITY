/**
 * 项目页 · 募资的网址测试：从应用入口发真实请求，走真实的登录、实名、建项目流程。
 *
 * 这一份守着六件事：
 *
 *   一、**认购就是自助版的指派。** 认完就写一行参与，
 *      和发起方手工指派出来的那一行完全一样——所以合约那一块不用改一行代码。
 *
 *   二、R1 R2 **认购人只选份数，选不了条件。** 认 2 份就是认 1 份的两倍。
 *
 *   三、BE3 **总量封顶。** 封顶钉在数据库触发器上，不靠「先查再写」。
 *
 *   四、R3 **一个人既认购又当房东，仍然是两行参与、两份合约。**
 *
 *   五、**撤回只有本人能做。** 发起方替不了别人决定要不要出钱。
 *
 *   六、R12 **项目外的人看得到条件，看不到已认名单。**
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement } from '../../../src/features/model/repo'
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
  return `134${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

/** 够得着「认购」的那一级：已实名。认购不要求开户，出钱才要求（B11）。 */
async function verifiedPerson(legalName: string): Promise<{ cookie: string; subjectId: string }> {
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
  // 募资和认购只在「募资」阶段办（DR-050）。这里测的是募资本身，所以直接把项目摆到那个阶段。
  await placeAtStage(database, id, 'funding')
  return id
}

/**
 * 加一个角色。
 * @param category capital 是出钱的角色，只有它能开放认购
 */
async function addRole(
  projectId: string,
  input: { name: string; amountCents: number; category?: 'capital' | 'resource' }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: input.category ?? 'capital',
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
      lends: false,
      shareUnits: 0,
      equityUnits: 0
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

/** 开一份要约。默认每份 1 万元、共 10 份、起认 1 份、2099 年截止。 */
async function openOffer(
  projectId: string,
  cookie: string,
  roleId: string,
  overrides: Partial<Record<string, string>> = {}
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/funding/offers`,
    {
      roleId,
      unitPriceYuan: '10000',
      totalUnits: '10',
      minUnits: '1',
      closesAt: '2099-12-31',
      note: '',
      ...overrides
    },
    cookie
  )
}

async function subscribe(
  projectId: string,
  cookie: string,
  offerId: string,
  units: string,
  note = ''
): Promise<Response> {
  return await postForm(env, `/p/${projectId}/funding/subscribe`, { offerId, units, note }, cookie)
}

async function closeOffer(projectId: string, cookie: string, offerId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/funding/close`, { offerId }, cookie)
}

async function withdraw(projectId: string, cookie: string, subscriptionId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/funding/withdraw`, { subscriptionId }, cookie)
}

/** 这个项目里那一份要约的编号。 */
async function offerOf(projectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT id FROM funding_offers WHERE project_id = ? ORDER BY created_at LIMIT 1`)
    .bind(projectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这一份要约')
  }
  return row.id
}

/** 某个人在这个项目里那一笔认购的编号。 */
async function subscriptionOf(projectId: string, subjectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT id FROM funding_subscriptions WHERE project_id = ? AND subject_id = ?`)
    .bind(projectId, subjectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这一笔认购')
  }
  return row.id
}

/** 摆好一个「可以认购」的项目：一个资金角色、一份开着的要约。 */
async function readyProject(
  name: string,
  overrides: Partial<Record<string, string>> = {}
): Promise<{ projectId: string; owner: string; roleId: string; offerId: string }> {
  const ownerPerson = await verifiedPerson('发起人')
  const projectId = await newProject(ownerPerson.cookie, name)
  const roleId = await addRole(projectId, { name: '投资人', amountCents: yuan(100_000) })
  expect((await openOffer(projectId, ownerPerson.cookie, roleId, overrides)).status).toBe(303)
  return { projectId, owner: ownerPerson.cookie, roleId, offerId: await offerOf(projectId) }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000021')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('开一份要约：条件由发起方定（R13）', () => {
  it('开完之后页面写明每份多少钱、共几份、哪天截止', async () => {
    const { projectId, owner } = await readyProject('正常开要约')
    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('投资人')
    expect(page).toContain(`data-unit-price="${yuan(10_000)}"`)
    expect(page).toContain('2099-12-31')
    expect(page).toContain('0 / 10 份') // 一份还没认走
    expect(page).toContain('data-left-units="10"')
  })

  it('认一份换到什么，写在要约上：和「生意」那一页定的权益、条款是同一句', async () => {
    const { projectId, owner, roleId } = await readyProject('要约写明权益')
    // 还没给这个角色定权益时照实写，不替发起方猜。
    const before = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(before).toContain('data-offer-rights="true"')
    expect(before).toContain('不带投资权益')

    const steps: [string, Record<string, string>][] = [
      ['capital/share', { sharePercent: '20', shareTotalUnits: '10' }],
      ['roles/rights', { roleId, shareUnits: '1', equityUnits: '1' }]
    ]
    for (const [suffix, fields] of steps) {
      expect((await postForm(env, `/p/${projectId}/model/${suffix}`, fields, owner)).status).toBe(303)
    }
    const after = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(after).toContain('每一份带 1 份收入分成、1 股；收入分成全部认满时合计分可分配收入的 20%，共 10 份')
    expect(after).not.toContain('不带投资权益')
  })

  it('借款的角色：年利率是填的；有人认购之后，试算照认购的金额算出这一期的利息（DR-062）', async () => {
    const { projectId, owner, roleId, offerId } = await readyProject('借款算利息')
    // 项目至少要有一个持股的角色，权益结构才说得通。
    await database.batch([
      insertRoleStatement(database, projectId, {
        name: '发起方',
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
        equityUnits: 1
      })
    ])
    const steps: [string, Record<string, string>][] = [
      ['capital/debt', { debtRate: '12', debtPeriodsPerYear: '12', debtPeriods: '3', debtMethod: 'bullet' }],
      ['roles/rights', { roleId, lends: 'on', shareUnits: '0', equityUnits: '0' }]
    ]
    for (const [suffix, fields] of steps) {
      expect((await postForm(env, `/p/${projectId}/model/${suffix}`, fields, owner)).status).toBe(303)
    }
    // 要约上写明认一份换到什么：这是借款，照什么条款还。
    const offer = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(offer).toContain('借款：年利率 12%，分 3 期，按期付息，到期还本')

    // 还没有人认购：本金是 0，利息也是 0。
    const lender = await verifiedPerson('出借的人')
    expect((await subscribe(projectId, lender.cookie, offerId, '3')).status).toBe(303)

    // 手算：认 3 份 × 1 万 = 本金 3 万；年利率 12%、一年 12 期，第 1 期利息 = 3 万 × 12% ÷ 12 = 300 元。
    const roles = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(roles).toContain(`data-money="${yuan(300)}"`)
    expect(roles).toContain('债权：年利率 12%，第 1 期（共 3 期），按期付息，到期还本。本金照认购的金额算')

    // 「生意」那一页只照条款算、不看谁认了多少：照实说本息还没有扣。
    const model = await (await getPage(env, `/p/${projectId}/model`, owner)).text()
    expect(model).toContain('所以借款的本息还没有扣')
  })

  it('只有发起方能开：成员提交被挡回来', async () => {
    const { projectId, roleId } = await readyProject('成员开不了')
    const other = await verifiedPerson('普通成员')
    const response = await openOffer(projectId, other.cookie, roleId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })

  it('不出钱的角色开不了要约：房东出的是房子，「认购 3 份房东」没有意义', async () => {
    const ownerPerson = await verifiedPerson('有房东的发起人')
    const projectId = await newProject(ownerPerson.cookie, '房东不能认购')
    const roleId = await addRole(projectId, {
      name: '房东',
      amountCents: yuan(80_000),
      category: 'resource'
    })

    const response = await openOffer(projectId, ownerPerson.cookie, roleId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这个角色不能开放认购')
    const row = await database
      .prepare(`SELECT COUNT(*) AS n FROM funding_offers WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(row?.n).toBe(0)
  })

  it('一个角色同时只有一份要约', async () => {
    const { projectId, owner, roleId } = await readyProject('一个角色一份要约')
    const response = await openOffer(projectId, owner, roleId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经在募资了')
  })

  it('起认份数超过总份数时当场拦住', async () => {
    const ownerPerson = await verifiedPerson('填反了的发起人')
    const projectId = await newProject(ownerPerson.cookie, '起认超过总数')
    const roleId = await addRole(projectId, { name: '投资人', amountCents: yuan(100_000) })

    const response = await openOffer(projectId, ownerPerson.cookie, roleId, {
      totalUnits: '5',
      minUnits: '8'
    })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('起认份数不能超过总份数')
  })

  it('截止日已经过了的要约开不出来', async () => {
    const ownerPerson = await verifiedPerson('填了过去的发起人')
    const projectId = await newProject(ownerPerson.cookie, '截止日在过去')
    const roleId = await addRole(projectId, { name: '投资人', amountCents: yuan(100_000) })

    const response = await openOffer(projectId, ownerPerson.cookie, roleId, { closesAt: '2020-01-01' })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经过了截止日')
  })

  it('份数填小数时说清「要更细就把每份金额调小」', async () => {
    const ownerPerson = await verifiedPerson('填小数的发起人')
    const projectId = await newProject(ownerPerson.cookie, '份数填小数')
    const roleId = await addRole(projectId, { name: '投资人', amountCents: yuan(100_000) })

    const response = await openOffer(projectId, ownerPerson.cookie, roleId, { totalUnits: '2.5' })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('把每份金额调小')
  })
})

describe('认购就是自助版的指派', () => {
  it('认完立刻多出一行参与，和手工指派出来的那一行一样', async () => {
    const { projectId, owner, roleId, offerId } = await readyProject('认购写参与')
    const investor = await verifiedPerson('出钱的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '3')).status).toBe(303)

    const row = await database
      .prepare(
        `SELECT role_id, subject_id, units FROM project_participations
          WHERE project_id = ? AND subject_id = ?`
      )
      .bind(projectId, investor.subjectId)
      .first<{ role_id: string; subject_id: string; units: number }>()
    expect(row?.role_id).toBe(roleId)
    expect(row?.units).toBe(3)

    // 发起方在「各方」那一页看得到他，和自己指派进去的人没有区别。
    const roles = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(roles).toContain('出钱的人')
  })

  it('金额由份数乘每份金额算出来，不让认购人自己填', async () => {
    const { projectId, offerId } = await readyProject('金额自己算')
    const investor = await verifiedPerson('认三份的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '3')).status).toBe(303)

    const row = await database
      .prepare(`SELECT units, amount_cents FROM funding_subscriptions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ units: number; amount_cents: number }>()
    expect(row?.units).toBe(3)
    expect(row?.amount_cents).toBe(yuan(30_000))
  })

  it('认购人还不是成员时，认购本身就是他加入的理由', async () => {
    const { projectId, offerId } = await readyProject('认购即加入')
    const investor = await verifiedPerson('外面进来的人')

    const before = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_members WHERE project_id = ? AND subject_id = ?`)
      .bind(projectId, investor.subjectId)
      .first<{ n: number }>()
    expect(before?.n).toBe(0)

    expect((await subscribe(projectId, investor.cookie, offerId, '1')).status).toBe(303)

    const after = await database
      .prepare(`SELECT role FROM project_members WHERE project_id = ? AND subject_id = ?`)
      .bind(projectId, investor.subjectId)
      .first<{ role: string }>()
    expect(after?.role).toBe('member')
  })

  it('两个人按同一条件共同认满一个角色（R2）', async () => {
    const { projectId, owner, offerId } = await readyProject('两个人认满')
    const first = await verifiedPerson('先认六份的人')
    const second = await verifiedPerson('后认四份的人')
    expect((await subscribe(projectId, first.cookie, offerId, '6')).status).toBe(303)
    expect((await subscribe(projectId, second.cookie, offerId, '4')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('10 / 10 份')
    // 六四分一百万：各自 60 万和 40 万。单位条件完全一样，认得多只是份数多。
    expect(page).toContain(`data-money="${yuan(60_000)}"`)
    expect(page).toContain(`data-money="${yuan(40_000)}"`)

    const left = await database
      .prepare(`SELECT COALESCE(SUM(units), 0) AS n FROM funding_subscriptions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(left?.n).toBe(10)
  })

  it('一个人既认购又当房东：两行参与，分开算（R3）', async () => {
    const ownerPerson = await verifiedPerson('一人两角的发起人')
    const projectId = await newProject(ownerPerson.cookie, '一人两角')
    const capitalRole = await addRole(projectId, { name: '投资人', amountCents: yuan(100_000) })
    const landlordRole = await addRole(projectId, {
      name: '房东',
      amountCents: yuan(80_000),
      category: 'resource'
    })
    expect((await openOffer(projectId, ownerPerson.cookie, capitalRole)).status).toBe(303)

    const both = await verifiedPerson('又是房东又出钱的人')
    // 先自己认购。他还不是成员，认购这一下同时把他加进了项目。
    expect((await subscribe(projectId, both.cookie, await offerOf(projectId), '2')).status).toBe(303)
    // 再被发起方指派为房东。指派只能从已加入的成员里选（B07 定的），
    // 而他已经因为认购成为成员了——这两条路在这里接上。
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/roles/participations`,
          { roleId: landlordRole, subjectId: both.subjectId, units: '1', note: '' },
          ownerPerson.cookie
        )
      ).status
    ).toBe(303)

    const rows = await database
      .prepare(
        `SELECT role_id, units FROM project_participations
          WHERE project_id = ? AND subject_id = ? ORDER BY created_at`
      )
      .bind(projectId, both.subjectId)
      .all<{ role_id: string; units: number }>()
    expect(rows.results).toHaveLength(2)
    expect(rows.results.map((row) => row.role_id).sort()).toEqual([capitalRole, landlordRole].sort())
  })

  it('同一个人在同一份要约上认两次被挡住', async () => {
    const { projectId, offerId } = await readyProject('不能认两次')
    const investor = await verifiedPerson('想认两次的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '2')).status).toBe(303)

    const response = await subscribe(projectId, investor.cookie, offerId, '3')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经认过了')
  })
})

describe('总量封顶，先到先得（BE3）', () => {
  it('认的份数超过剩余时当场拦住', async () => {
    const { projectId, offerId } = await readyProject('超出剩余')
    const first = await verifiedPerson('先认八份的人')
    expect((await subscribe(projectId, first.cookie, offerId, '8')).status).toBe(303)

    const second = await verifiedPerson('想认五份的人')
    const response = await subscribe(projectId, second.cookie, offerId, '5')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('剩下的份数不够了')
  })

  it('封顶钉在数据库上：绕过服务层直接写也超不了', async () => {
    const { projectId, offerId } = await readyProject('数据库封顶')
    const first = await verifiedPerson('认满十份的人')
    expect((await subscribe(projectId, first.cookie, offerId, '10')).status).toBe(303)

    const sneaky = await verifiedPerson('想绕过去的人')
    await expect(
      database
        .prepare(
          `INSERT INTO funding_subscriptions
             (id, offer_id, project_id, subject_id, units, amount_cents,
              participation_id, note, subscribed_at, subscribed_by_account_id)
           SELECT '00000000-0000-4000-8000-00000000f001', ?, ?, ?, 1, 1,
                  p.id, '', '2026-01-01T00:00:00.000Z', p.created_by_account_id
             FROM project_participations AS p WHERE p.project_id = ? LIMIT 1`
        )
        .bind(offerId, projectId, sneaky.subjectId, projectId)
        .run()
    ).rejects.toThrow(/exceed the total units/i)
  })

  it('认满之后页面说「已认满」，不再给认购入口', async () => {
    const { projectId, owner, offerId } = await readyProject('认满了')
    const investor = await verifiedPerson('一口气认满的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '10')).status).toBe(303)

    const other = await verifiedPerson('来晚了的人')
    const page = await (await getPage(env, `/p/${projectId}/funding`, other.cookie)).text()
    expect(page).toContain('已认满')
    expect(page).toContain('这一份已经认满了')
    // 发起方那边也一样：认满就是认满。
    expect(await (await getPage(env, `/p/${projectId}/funding`, owner)).text()).toContain('已认满')
  })

  it('低于起认份数时拦住', async () => {
    const { projectId, offerId } = await readyProject('有起认门槛', { minUnits: '3' })
    const investor = await verifiedPerson('只想认一份的人')
    const response = await subscribe(projectId, investor.cookie, offerId, '1')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('低于起认的要求')
  })

  it('有人认了之后，每份金额和总份数改不动了', async () => {
    const { projectId, offerId } = await readyProject('条件冻住')
    const investor = await verifiedPerson('认了一份的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '1')).status).toBe(303)

    await expect(
      database.prepare(`UPDATE funding_offers SET unit_price_cents = 1 WHERE id = ?`).bind(offerId).run()
    ).rejects.toThrow(/cannot change its price or size/i)
  })

  it('要约删不掉：记录要一直查得到', async () => {
    const { projectId, offerId } = await readyProject('要约删不掉')
    await expect(
      database.prepare(`DELETE FROM funding_offers WHERE id = ?`).bind(offerId).run()
    ).rejects.toThrow(/cannot be deleted/i)
    const row = await database
      .prepare(`SELECT COUNT(*) AS n FROM funding_offers WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(row?.n).toBe(1)
  })

  it('认购的份数改不了：要加认或减认就撤回再重认', async () => {
    const { projectId, offerId } = await readyProject('份数改不了')
    const investor = await verifiedPerson('想直接改份数的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '2')).status).toBe(303)
    const subscriptionId = await subscriptionOf(projectId, investor.subjectId)

    await expect(
      database.prepare(`UPDATE funding_subscriptions SET units = 5 WHERE id = ?`).bind(subscriptionId).run()
    ).rejects.toThrow(/cannot be modified/i)
  })
})

describe('停止认购：停止不等于募满', () => {
  it('发起方能在没募满的时候停掉', async () => {
    const { projectId, owner, offerId } = await readyProject('没募满也能停')
    const investor = await verifiedPerson('只认了两份的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '2')).status).toBe(303)

    expect((await closeOffer(projectId, owner, offerId)).status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('已停止')
    expect(page).toContain('已认下的 2 份不受影响')
  })

  it('停掉之后认不了', async () => {
    const { projectId, owner, offerId } = await readyProject('停了就认不了')
    expect((await closeOffer(projectId, owner, offerId)).status).toBe(303)

    const investor = await verifiedPerson('来晚一步的人')
    const response = await subscribe(projectId, investor.cookie, offerId, '1')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经停止认购了')
  })

  it('只有发起方能停：成员提交被挡回来', async () => {
    const { projectId, offerId } = await readyProject('成员停不了')
    const other = await verifiedPerson('想停掉的成员')
    const response = await closeOffer(projectId, other.cookie, offerId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有发起方能做')
  })

  it('重复停止会被挡住', async () => {
    const { projectId, owner, offerId } = await readyProject('重复停止')
    expect((await closeOffer(projectId, owner, offerId)).status).toBe(303)
    const response = await closeOffer(projectId, owner, offerId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经停止认购了')
  })
})

describe('撤回只有本人能做', () => {
  it('本人撤回：认购和那一行参与一起去掉', async () => {
    const { projectId, offerId } = await readyProject('本人撤回')
    const investor = await verifiedPerson('又反悔的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '4')).status).toBe(303)
    const subscriptionId = await subscriptionOf(projectId, investor.subjectId)

    expect((await withdraw(projectId, investor.cookie, subscriptionId)).status).toBe(303)

    const subscription = await database
      .prepare(`SELECT COUNT(*) AS n FROM funding_subscriptions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(subscription?.n).toBe(0)
    // 参与也一并去掉：留着一行没有认购撑着的参与，分账时会凭空分到钱。
    const participation = await database
      .prepare(
        `SELECT COUNT(*) AS n FROM project_participations
          WHERE project_id = ? AND subject_id = ?`
      )
      .bind(projectId, investor.subjectId)
      .first<{ n: number }>()
    expect(participation?.n).toBe(0)
  })

  it('撤回之后那几份又能认了', async () => {
    const { projectId, owner, offerId } = await readyProject('撤回之后放回去')
    const investor = await verifiedPerson('认满又撤回的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '10')).status).toBe(303)
    const subscriptionId = await subscriptionOf(projectId, investor.subjectId)
    expect((await withdraw(projectId, investor.cookie, subscriptionId)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('0 / 10 份')
  })

  it('发起方撤不了别人的认购——出不出钱是本人的事', async () => {
    const { projectId, owner, offerId } = await readyProject('发起方撤不了')
    const investor = await verifiedPerson('被人想替撤的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '2')).status).toBe(303)
    const subscriptionId = await subscriptionOf(projectId, investor.subjectId)

    const response = await withdraw(projectId, owner, subscriptionId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有本人能做')
    const row = await database
      .prepare(`SELECT COUNT(*) AS n FROM funding_subscriptions WHERE id = ?`)
      .bind(subscriptionId)
      .first<{ n: number }>()
    expect(row?.n).toBe(1)
  })

  it('要约停了之后撤不了：那时候退出得谈，不是点一下的事', async () => {
    const { projectId, owner, offerId } = await readyProject('停了撤不了')
    const investor = await verifiedPerson('停了才想撤的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '2')).status).toBe(303)
    const subscriptionId = await subscriptionOf(projectId, investor.subjectId)
    expect((await closeOffer(projectId, owner, offerId)).status).toBe(303)

    const response = await withdraw(projectId, investor.cookie, subscriptionId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经停止认购了')
  })

  it('撤一笔不存在的认购，返回「没找到」', async () => {
    const { projectId, owner } = await readyProject('撤不存在的')
    const response = await withdraw(projectId, owner, '00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })
})

describe('看得到和认得了是两件事（R12）', () => {
  it('项目外的人看得到条件和剩余份数——募资就是给还没进来的人看的', async () => {
    const { projectId, offerId } = await readyProject('外人看得到')
    const investor = await verifiedPerson('已经认了的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '3')).status).toBe(303)

    const stranger = await verifiedPerson('路过的人')
    const page = await (await getPage(env, `/p/${projectId}/funding`, stranger.cookie)).text()
    expect(page).toContain('投资人')
    expect(page).toContain(`data-unit-price="${yuan(10_000)}"`)
    expect(page).toContain('7 份') // 还剩 7 份
  })

  it('项目外的人看不到谁认了多少', async () => {
    const { projectId, offerId } = await readyProject('外人看不到名单')
    const investor = await verifiedPerson('名字不该露出去的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '3')).status).toBe(303)

    const stranger = await verifiedPerson('又一个路过的人')
    const page = await (await getPage(env, `/p/${projectId}/funding`, stranger.cookie)).text()
    expect(page).not.toContain('名字不该露出去的人')
  })

  it('成员看得到全部已认名单（项目内全透明）', async () => {
    const { projectId, owner, offerId } = await readyProject('成员看得到名单')
    const investor = await verifiedPerson('认了的成员')
    expect((await subscribe(projectId, investor.cookie, offerId, '3')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('认了的成员')
    expect(page).toContain(`data-money="${yuan(30_000)}"`)
  })

  it('只有发起方看得到「开一份要约」的入口', async () => {
    const { projectId, owner } = await readyProject('只有发起方能开')
    expect(await (await getPage(env, `/p/${projectId}/funding`, owner)).text()).toContain('开一份要约')
    const other = await verifiedPerson('看不到入口的人')
    expect(await (await getPage(env, `/p/${projectId}/funding`, other.cookie)).text()).not.toContain(
      '开一份要约'
    )
  })

  it('还没开要约时，页面说清下一步', async () => {
    const ownerPerson = await verifiedPerson('还没开要约的发起人')
    const projectId = await newProject(ownerPerson.cookie, '还没开要约')
    const page = await (await getPage(env, `/p/${projectId}/funding`, ownerPerson.cookie)).text()
    expect(page).toContain('还没有角色开放认购')
    expect(page).toContain('出钱的角色才谈得上认购')
  })

  it('没登录就提交，跳到登录页（表单用 303）', async () => {
    const { projectId, offerId } = await readyProject('没登录')
    const response = await postForm(env, `/p/${projectId}/funding/subscribe`, { offerId, units: '1' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('/login')
  })
})

describe('过了截止日就认不了', () => {
  /** 把要约的截止日改到过去。开的时候不让填过去的日子，只能这样造一份过期的。 */
  async function expire(offerId: string): Promise<void> {
    await database
      .prepare(`UPDATE funding_offers SET closes_at = '2020-01-01' WHERE id = ?`)
      .bind(offerId)
      .run()
  }

  it('过期之后页面写「已过期」，并说清下一步由谁来做', async () => {
    const { projectId, owner, offerId } = await readyProject('过期的要约')
    await expire(offerId)
    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('已过期')
    expect(page).toContain('由发起方停掉这一份、重开一份新的')
  })

  it('过期之后提交认购被拦住', async () => {
    const { projectId, offerId } = await readyProject('过期认不了')
    await expire(offerId)
    const investor = await verifiedPerson('来晚了很久的人')
    const response = await subscribe(projectId, investor.cookie, offerId, '1')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('已经过了截止日')
  })

  it('要约上写给认购人的话会显示出来', async () => {
    const { projectId, owner } = await readyProject('带说明的要约', {
      note: '优先分配，具体条件见角色条款'
    })
    const page = await (await getPage(env, `/p/${projectId}/funding`, owner)).text()
    expect(page).toContain('优先分配，具体条件见角色条款')
  })

  it('附言超过 200 字时当场拦住', async () => {
    const { projectId, offerId } = await readyProject('附言太长')
    const investor = await verifiedPerson('话很多的人')
    const response = await subscribe(projectId, investor.cookie, offerId, '1', 'x'.repeat(201))
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('附言最多 200 字')
  })

  it('份数填了一句话时当场拦住', async () => {
    const { projectId, offerId } = await readyProject('份数不是数')
    const investor = await verifiedPerson('填了字的人')
    const response = await subscribe(projectId, investor.cookie, offerId, '随便几份')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这一项要填一个数')
  })
})

describe('没登录的人也看得到机会', () => {
  it('公开项目的募资页，没登录也打得开，但没有认购入口', async () => {
    const { projectId, offerId } = await readyProject('没登录也看得到')
    const investor = await verifiedPerson('已经认下的人')
    expect((await subscribe(projectId, investor.cookie, offerId, '2')).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/funding`)).text()
    // 条件看得到：募资就是给还没进来的人看的。
    expect(page).toContain('投资人')
    expect(page).toContain(`data-unit-price="${yuan(10_000)}"`)
    // 名单看不到（R12），认购入口也没有——认购要求先实名。
    expect(page).not.toContain('已经认下的人')
    expect(page).toContain('认购需要先完成实名或企业认证')
  })
})

describe('编号格式不对时当场拦住', () => {
  it('停止认购：要约编号不是编号', async () => {
    const { projectId, owner } = await readyProject('停止的编号不对')
    const response = await postForm(env, `/p/${projectId}/funding/close`, { offerId: '不是编号' }, owner)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })

  it('认购：要约编号不是编号', async () => {
    const { projectId } = await readyProject('认购的编号不对')
    const investor = await verifiedPerson('编号填错的人')
    const response = await subscribe(projectId, investor.cookie, '不是编号', '1')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })

  it('撤回：认购编号不是编号', async () => {
    const { projectId, owner } = await readyProject('撤回的编号不对')
    const response = await withdraw(projectId, owner, '不是编号')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })

  it('开要约：角色编号不是编号', async () => {
    const { projectId, owner } = await readyProject('开要约的编号不对')
    const response = await openOffer(projectId, owner, '不是编号')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })

  it('开要约：角色编号格式对但这个项目里没有', async () => {
    const { projectId, owner } = await readyProject('角色不属于这个项目')
    const response = await openOffer(projectId, owner, '00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })

  it('认一份不存在的要约，返回「没找到」', async () => {
    const { projectId } = await readyProject('认不存在的要约')
    const investor = await verifiedPerson('认错了的人')
    const response = await subscribe(projectId, investor.cookie, '00000000-0000-4000-8000-000000000000', '1')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })

  it('停一份不存在的要约，返回「没找到」', async () => {
    const { projectId, owner } = await readyProject('停不存在的要约')
    const response = await closeOffer(projectId, owner, '00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份要约')
  })
})

describe('募资只在「募资」阶段办（DR-050）', () => {
  it('项目不在募资阶段时，开要约、认购、撤回都办不了，并说清要到哪个阶段', async () => {
    const { projectId, owner, roleId, offerId } = await readyProject('阶段不对')
    const early = await verifiedPerson('先认了一笔的人')
    expect((await subscribe(projectId, early.cookie, offerId, '2')).status).toBe(303)
    const subscriptionId = await subscriptionOf(projectId, early.subjectId)

    // 项目往前走到了签约：募资这一步已经过去了。
    await placeAtStage(database, projectId, 'signing')
    const late = await verifiedPerson('来晚了的人')
    const attempts = [
      await openOffer(projectId, owner, roleId),
      await subscribe(projectId, late.cookie, offerId, '1'),
      await withdraw(projectId, early.cookie, subscriptionId)
    ]
    for (const response of attempts) {
      expect(response.status).toBe(422)
      expect(await response.text()).toContain('项目现在在「签约」阶段，募资和认购要到「募资」阶段才能办。')
    }

    // 什么都没变：要约还是那一份，认购还是那一笔。
    const offers = await database
      .prepare(`SELECT COUNT(*) AS n FROM funding_offers WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(offers?.n).toBe(1)
    const subscriptions = await database
      .prepare(`SELECT COUNT(*) AS n FROM funding_subscriptions WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(subscriptions?.n).toBe(1)
  })

  it('还在组局、方案都没发的项目开不了要约', async () => {
    const { projectId, owner, roleId } = await readyProject('组局时开要约')
    await placeAtStage(database, projectId, 'forming')
    const second = await addRole(projectId, { name: '第二个资金角色', amountCents: yuan(50_000) })
    const response = await openOffer(projectId, owner, second)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('项目现在在「组局」阶段')
    expect(roleId).not.toBe(second)
  })

  it('停止认购不看阶段：项目退回别的阶段之后，还开着的要约照样停得掉', async () => {
    const { projectId, owner, offerId } = await readyProject('退回之后停要约')
    await placeAtStage(database, projectId, 'confirming')
    expect((await closeOffer(projectId, owner, offerId)).status).toBe(303)
    const row = await database
      .prepare(`SELECT status FROM funding_offers WHERE id = ?`)
      .bind(offerId)
      .first<{ status: string }>()
    expect(row?.status).toBe('closed')
  })
})
