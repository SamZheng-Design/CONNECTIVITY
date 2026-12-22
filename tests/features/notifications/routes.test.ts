/**
 * 通知的网址测试。
 *
 * 这一份守着五件事：
 *
 *   一、**通知不是项目动态的副本。** 只有需要你亲自做的事才进消息页。
 *      别人做了什么、项目走到哪一步，去项目页看动态。
 *
 *   二、**办完就不再催。** 签了约还在提醒你签约，是最让人不信任一个系统的细节。
 *
 *   三、**同一件事只通知一次。** 发三遍不会让人更想签，只会让人关掉消息页。
 *
 *   四、**每条都点得动。** 一条点不动的通知等于没通知：
 *      它告诉你有事，却不告诉你去哪办。
 *
 *   五、**通知和那件事同一批提交。** 分两批的话，合约生成成功、通知失败，
 *      当事人就永远等不到提醒，而系统里看着一切正常。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement, setShareTermsStatement } from '../../../src/features/model/repo'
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
/** 每个测试用户一个号码。136 段，不和别的测试文件撞号。 */
function nextPhone(): string {
  phoneCounter += 1
  return `136${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

type Person = { cookie: string; subjectId: string }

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
  // 合约只在「签约」阶段办（DR-050）。后面用到到位、结算时再各自摆过去。
  await placeAtStage(database, id, 'signing')
  return id
}

async function addRole(
  projectId: string,
  input: {
    name: string
    category: 'capital' | 'resource'
    reward: 'fixed' | 'residual'
    amountCents?: number
    weight?: number
    priority?: number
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
      lends: false,
      // 分钱的角色只按投资权益拿钱（DR-059）：这里的投资人一份带 1 份收入分成和 1 股。
      shareUnits: input.reward === 'residual' ? 1 : 0,
      equityUnits: input.reward === 'residual' ? 1 : 0
    }),
    // 收入分成定成可分配收入的 100%，总份数照这个项目里认掉的份数给。
    ...(input.reward === 'residual'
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

/**
 * 摆一个走到「合约已生成」的项目。
 * 房东固定 8 万（成本段），投资人分剩下的。
 */
async function projectWithContracts(name: string): Promise<{
  projectId: string
  owner: Person
  landlord: Person
  investor: Person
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
  expect(
    (
      await postForm(
        env,
        `/p/${projectId}/roles/participations`,
        { roleId: landlordRole, subjectId: landlord.subjectId, units: '1', note: '' },
        owner.cookie
      )
    ).status
  ).toBe(303)

  const investor = await onboardedPerson('出钱的人')
  await invite(projectId, owner.cookie, investor.cookie)
  expect(
    (
      await postForm(
        env,
        `/p/${projectId}/roles/participations`,
        { roleId: investorRole, subjectId: investor.subjectId, units: '1', note: '' },
        owner.cookie
      )
    ).status
  ).toBe(303)

  // 发布方案版本，再按它生成合约。
  expect(
    (await postForm(env, `/p/${projectId}/proposal/versions`, { summary: '第一版' }, owner.cookie)).status
  ).toBe(303)
  expect((await postForm(env, `/p/${projectId}/contracts/generate`, {}, owner.cookie)).status).toBe(303)

  return { projectId, owner, landlord, investor }
}

/** 某个人收到的通知。 */
async function noticesOf(subjectId: string): Promise<{ kind: string; done: number }[]> {
  const rows = await database
    .prepare(
      `SELECT kind, CASE WHEN done_at IS NULL THEN 0 ELSE 1 END AS done
         FROM notifications WHERE subject_id = ? ORDER BY kind`
    )
    .bind(subjectId)
    .all<{ kind: string; done: number }>()
  return rows.results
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

describe('只有需要你亲自做的事才进消息页', () => {
  it('合约一生成，当事方就收到「待签约」，而且点得动', async () => {
    const ready = await projectWithContracts('合约通知')

    const page = await (await getPage(env, '/me/messages', ready.landlord.cookie)).text()
    expect(page).toContain('待签约')
    expect(page).toContain('「房东」的合约等你签')
    // 一条点不动的通知等于没通知：它告诉你有事，却不告诉你去哪办。
    expect(page).toContain(`/p/${ready.projectId}/contracts`)
  })

  it('发起方自己没承担角色，就不会收到待签约的通知', async () => {
    const ready = await projectWithContracts('发起方不收通知')
    expect(await noticesOf(ready.owner.subjectId)).toEqual([])
  })

  it('项目动态不会变成通知——别人做了什么不进我的消息页', async () => {
    const ready = await projectWithContracts('动态不是通知')

    // 房东签了约，这在项目动态里有一条，但投资人的消息页不该因此多一条。
    const contract = await database
      .prepare(`SELECT id FROM contracts WHERE project_id = ? AND subject_id = ?`)
      .bind(ready.projectId, ready.landlord.subjectId)
      .first<{ id: string }>()
    expect(
      (
        await postForm(
          env,
          `/p/${ready.projectId}/contracts/sign`,
          { contractId: contract?.id ?? '' },
          ready.landlord.cookie
        )
      ).status
    ).toBe(303)

    // 投资人只有自己那一条待签约，没有「房东签了」这种广播。
    const notices = await noticesOf(ready.investor.subjectId)
    expect(notices).toEqual([{ kind: 'contract.to_sign', done: 0 }])
  })

  it('没有待办时，消息页说清这是真的没有', async () => {
    const person = await onboardedPerson('没有待办的人')
    const page = await (await getPage(env, '/me/messages', person.cookie)).text()
    expect(page).toContain('现在没有要你处理的事')
    expect(page).toContain('不摆无关的消息凑数')
  })

  it('没登录打不开消息页', async () => {
    const response = await getPage(env, '/me/messages')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('/login')
  })
})

describe('办完就不再催', () => {
  it('签完约，那条「待签约」就销了', async () => {
    const ready = await projectWithContracts('签完就销')
    expect(await noticesOf(ready.landlord.subjectId)).toEqual([{ kind: 'contract.to_sign', done: 0 }])

    const contract = await database
      .prepare(`SELECT id FROM contracts WHERE project_id = ? AND subject_id = ?`)
      .bind(ready.projectId, ready.landlord.subjectId)
      .first<{ id: string }>()
    expect(
      (
        await postForm(
          env,
          `/p/${ready.projectId}/contracts/sign`,
          { contractId: contract?.id ?? '' },
          ready.landlord.cookie
        )
      ).status
    ).toBe(303)

    // 签了约还在催你签约，是最让人不信任一个系统的那种细节。
    expect(await noticesOf(ready.landlord.subjectId)).toEqual([{ kind: 'contract.to_sign', done: 1 }])

    const page = await (await getPage(env, '/me/messages', ready.landlord.cookie)).text()
    expect(page).toContain('已经办完的')
    expect(page).toContain('现在没有要你处理的事')
  })

  it('同一件事只通知一次：再生成一次合约，不会多出一条', async () => {
    const ready = await projectWithContracts('不重复通知')
    // 再点一次「生成合约」。已经有合约的那几行不会重出，通知也不该叠加。
    await postForm(env, `/p/${ready.projectId}/contracts/generate`, {}, ready.owner.cookie)

    const rows = await database
      .prepare(
        `SELECT COUNT(*) AS n FROM notifications
          WHERE subject_id = ? AND kind = 'contract.to_sign'`
      )
      .bind(ready.landlord.subjectId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(1)
  })

  it('全部标为已读：读过不等于办完，事情还在待办里', async () => {
    const ready = await projectWithContracts('读过不等于办完')

    expect((await postForm(env, '/me/messages/read', {}, ready.landlord.cookie)).status).toBe(303)

    const page = await (await getPage(env, '/me/messages', ready.landlord.cookie)).text()
    expect(page).not.toContain('data-notice-unread="true"')
    // 读了只是不再标未读，这件事他还是得去做。
    expect(page).toContain('「房东」的合约等你签')
    expect(page).toContain('data-notice-done="false"')
  })
})

describe('出资和分账也各有一条', () => {
  it('列出应到位清单时，该出钱的人收到「待出资交付」；核验之后销掉', async () => {
    const ready = await projectWithContracts('到位通知')

    // 两方都签约，才列得出应到位清单。
    for (const person of [ready.landlord, ready.investor]) {
      const contract = await database
        .prepare(`SELECT id FROM contracts WHERE project_id = ? AND subject_id = ?`)
        .bind(ready.projectId, person.subjectId)
        .first<{ id: string }>()
      expect(
        (
          await postForm(
            env,
            `/p/${ready.projectId}/contracts/sign`,
            { contractId: contract?.id ?? '' },
            person.cookie
          )
        ).status
      ).toBe(303)
    }
    await placeAtStage(database, ready.projectId, 'funded')
    expect((await postForm(env, `/p/${ready.projectId}/ledger/account`, {}, ready.owner.cookie)).status).toBe(
      303
    )
    expect((await postForm(env, `/p/${ready.projectId}/ledger/list`, {}, ready.owner.cookie)).status).toBe(
      303
    )

    const landlordNotices = await noticesOf(ready.landlord.subjectId)
    expect(landlordNotices).toContainEqual({ kind: 'contribution.to_deliver', done: 0 })

    // 交付 → 核验。待办要等核验通过才销：贡献方说「交了」时钱可能还在路上。
    const contribution = await database
      .prepare(`SELECT id FROM contributions WHERE project_id = ? AND subject_id = ?`)
      .bind(ready.projectId, ready.landlord.subjectId)
      .first<{ id: string }>()
    await postForm(
      env,
      `/p/${ready.projectId}/ledger/deliver`,
      { contributionId: contribution?.id ?? '', note: '场地已交付' },
      ready.landlord.cookie
    )
    expect(await noticesOf(ready.landlord.subjectId)).toContainEqual({
      kind: 'contribution.to_deliver',
      done: 0
    })

    await postForm(
      env,
      `/p/${ready.projectId}/ledger/verify`,
      { contributionId: contribution?.id ?? '' },
      ready.owner.cookie
    )
    expect(await noticesOf(ready.landlord.subjectId)).toContainEqual({
      kind: 'contribution.to_deliver',
      done: 1
    })
  })

  it('分账单一算出来，每一行的当事方收到「待确认分账」；表过态就销', async () => {
    const ready = await projectWithContracts('分账通知')
    await placeAtStage(database, ready.projectId, 'operating')

    expect(
      (
        await postForm(
          env,
          `/p/${ready.projectId}/settlement/periods`,
          { label: '2027 年 3 月' },
          ready.owner.cookie
        )
      ).status
    ).toBe(303)
    const period = await database
      .prepare(`SELECT id FROM settlement_periods WHERE project_id = ?`)
      .bind(ready.projectId)
      .first<{ id: string }>()
    const periodId = period?.id ?? ''
    await postForm(
      env,
      `/p/${ready.projectId}/settlement/figures`,
      { periodId, revenueYuan: '300000', costYuan: '100000', source: '门店导出' },
      ready.owner.cookie
    )
    expect(
      (await postForm(env, `/p/${ready.projectId}/settlement/compute`, { periodId }, ready.owner.cookie))
        .status
    ).toBe(303)

    expect(await noticesOf(ready.investor.subjectId)).toContainEqual({
      kind: 'payout.to_confirm',
      done: 0
    })

    const payout = await database
      .prepare(`SELECT id FROM payout_lines WHERE period_id = ? AND subject_id = ?`)
      .bind(periodId, ready.investor.subjectId)
      .first<{ id: string }>()
    expect(
      (
        await postForm(
          env,
          `/p/${ready.projectId}/settlement/respond`,
          { payoutId: payout?.id ?? '', agree: 'yes', note: '' },
          ready.investor.cookie
        )
      ).status
    ).toBe(303)

    expect(await noticesOf(ready.investor.subjectId)).toContainEqual({
      kind: 'payout.to_confirm',
      done: 1
    })
  })
})

describe('通知只追加，改不动也删不掉', () => {
  it('删不掉——「这件事到底有没有通知过我」不该死无对证', async () => {
    const ready = await projectWithContracts('通知删不掉')
    const row = await database
      .prepare(`SELECT id FROM notifications WHERE subject_id = ?`)
      .bind(ready.landlord.subjectId)
      .first<{ id: string }>()

    await expect(
      database
        .prepare(`DELETE FROM notifications WHERE id = ?`)
        .bind(row?.id ?? '')
        .run()
    ).rejects.toThrow(/cannot be deleted/i)
  })

  it('改不了收件人和事由', async () => {
    const ready = await projectWithContracts('换不了收件人')
    const row = await database
      .prepare(`SELECT id FROM notifications WHERE subject_id = ?`)
      .bind(ready.landlord.subjectId)
      .first<{ id: string }>()

    await expect(
      database
        .prepare(`UPDATE notifications SET kind = 'payout.to_confirm' WHERE id = ?`)
        .bind(row?.id ?? '')
        .run()
    ).rejects.toThrow(/cannot be re-addressed/i)
  })
})
