/**
 * 项目页 · 合约的网址测试：从应用入口发真实请求，走真实的登录、实名、建项目、发布方案流程。
 *
 * 这一份守着五件事：
 *
 *   一、R3  **一行参与一份合约。** 房东同时当投资人就是两份，分开签。
 *
 *   二、R6  **经济条款取自方案版本。** 生成之后发起方改了项目的数，合约上的字不跟着变。
 *
 *   三、**签字是分水岭。** 签字之前发起方改方案、重出合约都行；
 *      签字之后那一份谁也动不了——这是 Sam 要的那条治理规矩。
 *
 *   四、**只有当事方本人签得了。** 发起方权限再大也不能替别人签字。
 *
 *   五、**平台不做签约本身。** 存的只有条款正文、状态和外部机构给的编号。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement } from '../../../src/features/model/repo'
import { insertSignatureStatement, markSignedStatement } from '../../../src/features/contracts/repo'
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
  return `135${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

async function verifiedPerson(legalName: string): Promise<string> {
  return await signInVerifiedPerson(env, nextPhone(), staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
}

/**
 * 把一个主体提升到「已开户」。
 *
 * 签字要求这个级别（见 src/domain/permissions 里的 contract.sign）：
 * 它是法律行为，门槛比看和确认都高。开户本身是外部机构的事，
 * 这里直接写库，相当于「电子签和支付机构那边已经开好户了」。
 */
async function onboard(subjectId: string): Promise<void> {
  await database.prepare(`UPDATE subjects SET level = 'onboarded' WHERE id = ?`).bind(subjectId).run()
}

/** 某个 cookie 对应的那个人的主体编号。 */
async function subjectOf(phoneSuffix: number): Promise<string> {
  const row = await database
    .prepare(
      `SELECT s.id AS id FROM subjects AS s
         JOIN accounts AS a ON a.id = s.owner_account_id
        WHERE a.phone = ? AND s.kind = 'person'`
    )
    .bind(`135${String(phoneSuffix).padStart(8, '0')}`)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这个人的主体')
  }
  return row.id
}

/** 注册一个已实名、已开户的人，返回 cookie 和他的主体编号。 */
async function onboardedPerson(legalName: string): Promise<{ cookie: string; subjectId: string }> {
  const cookie = await verifiedPerson(legalName)
  const subjectId = await subjectOf(phoneCounter)
  await onboard(subjectId)
  return { cookie, subjectId }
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
  // 生成和签署合约只在「签约」阶段办（DR-050）。这里测的是合约本身，所以直接把项目摆到那个阶段。
  await placeAtStage(database, id, 'signing')
  return id
}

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

/** 发一个邀请让另一个人加入。 */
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

/** 把一方指派到一个角色上。 */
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

async function publish(projectId: string, cookie: string, summary = ''): Promise<Response> {
  return await postForm(env, `/p/${projectId}/proposal/versions`, { summary }, cookie)
}

async function generate(projectId: string, cookie: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/contracts/generate`, {}, cookie)
}

async function sign(projectId: string, cookie: string, contractId: string): Promise<Response> {
  return await postForm(env, `/p/${projectId}/contracts/sign`, { contractId }, cookie)
}

/** 某个主体在这个项目里那一份合约的编号。 */
async function contractOf(projectId: string, subjectId: string): Promise<string> {
  const row = await database
    .prepare(
      `SELECT id FROM contracts
        WHERE project_id = ? AND subject_id = ? AND status <> 'void' LIMIT 1`
    )
    .bind(projectId, subjectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这一份合约')
  }
  return row.id
}

/** 一个个人主体背后的账户编号。签署记录要记是哪个账户签的。 */
async function accountOf(subjectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT owner_account_id AS id FROM subjects WHERE id = ?`)
    .bind(subjectId)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这个主体的账户')
  }
  return row.id
}

/**
 * 摆好一个「可以签约」的项目：一个角色、一位当事方、一版已发布的方案。
 * @returns 项目编号、发起方 cookie、当事方的 cookie 和主体编号
 */
async function readyProject(
  name: string,
  roleName = '房租',
  amountCents = yuan(80_000)
): Promise<{ projectId: string; owner: string; party: { cookie: string; subjectId: string } }> {
  const ownerPerson = await onboardedPerson('发起人')
  const projectId = await newProject(ownerPerson.cookie, name)
  const roleId = await addRole(projectId, { name: roleName, amountCents })
  const party = await onboardedPerson('当事方')
  await invite(projectId, ownerPerson.cookie, party.cookie)
  await assign(projectId, ownerPerson.cookie, roleId, party.subjectId)
  expect((await publish(projectId, ownerPerson.cookie)).status).toBe(303)
  return { projectId, owner: ownerPerson.cookie, party }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000011')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('生成合约：一行参与一份（R3）', () => {
  it('没有方案时生成不了，并把人支回「方案」那一页', async () => {
    const owner = await verifiedPerson('没方案的发起人')
    const projectId = await newProject(owner, '没有方案')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    const response = await generate(projectId, owner)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('还没有发布过方案')
    expect(page).toContain(`/p/${projectId}/proposal`)
  })

  it('按方案生成之后，合约上写明依据第几版、谁、多少钱', async () => {
    const { projectId, owner } = await readyProject('正常生成')
    expect((await generate(projectId, owner)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(page).toContain('房租')
    expect(page).toContain('方案 v1')
    expect(page).toContain('当事方')
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
  })

  it('一个人兼两个角色就是两份合约，分开签（R3）', async () => {
    const ownerPerson = await onboardedPerson('兼任的发起人')
    const projectId = await newProject(ownerPerson.cookie, '一人两角')
    const rent = await addRole(projectId, { name: '房租', amountCents: yuan(80_000), priority: 10 })
    const invest = await addRole(projectId, { name: '投资人', amountCents: yuan(30_000), priority: 20 })
    const party = await onboardedPerson('建邺物业老板')
    await invite(projectId, ownerPerson.cookie, party.cookie)
    await assign(projectId, ownerPerson.cookie, rent, party.subjectId)
    await assign(projectId, ownerPerson.cookie, invest, party.subjectId)
    expect((await publish(projectId, ownerPerson.cookie)).status).toBe(303)
    expect((await generate(projectId, ownerPerson.cookie)).status).toBe(303)

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM contracts WHERE project_id = ? AND subject_id = ?`)
      .bind(projectId, party.subjectId)
      .first<{ n: number }>()
    // 合并成一份的话，事后说不清他签的是租约还是投资协议。
    expect(rows?.n).toBe(2)

    const page = await (await getPage(env, `/p/${projectId}/contracts`, ownerPerson.cookie)).text()
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    expect(page).toContain(`data-money="${yuan(30_000)}"`)
  })

  it('重复点生成不会多出合约', async () => {
    const { projectId, owner } = await readyProject('重复生成')
    expect((await generate(projectId, owner)).status).toBe(303)

    const again = await generate(projectId, owner)
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('没有需要新生成的合约')

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM contracts WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(1)
  })

  it('只有发起方能生成：成员提交被挡回来', async () => {
    const { projectId, party } = await readyProject('成员不能生成')
    const response = await generate(projectId, party.cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这一份不是你的')
  })

  it('生成会留下操作记录和项目动态', async () => {
    const { projectId, owner } = await readyProject('生成要留痕')
    expect((await generate(projectId, owner)).status).toBe(303)

    const audit = await database
      .prepare(
        `SELECT COUNT(*) AS n FROM audit_logs
          WHERE target_id = ? AND action = 'project.contract.generate'`
      )
      .bind(projectId)
      .first<{ n: number }>()
    expect(audit?.n).toBe(1)

    const event = await database
      .prepare(`SELECT summary FROM project_events WHERE project_id = ? AND kind = 'contract.generated'`)
      .bind(projectId)
      .first<{ summary: string }>()
    expect(event?.summary).toContain('1 份合约')
  })
})

describe('经济条款取自方案版本（R6）', () => {
  it('生成之后发起方改了项目的数，合约上的字不跟着变', async () => {
    const { projectId, owner } = await readyProject('合约冻住')
    expect((await generate(projectId, owner)).status).toBe(303)

    // 把房租从 8 万改成 12 万，就像在「生意」那一页改一样。
    await database
      .prepare(`UPDATE project_roles SET amount_cents = ? WHERE project_id = ?`)
      .bind(yuan(120_000), projectId)
      .run()

    const page = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    expect(page).not.toContain(`data-money="${yuan(120_000)}"`)
  })

  it('合约正文改不动：直接改会被触发器挡住', async () => {
    const { projectId, owner } = await readyProject('正文改不动')
    expect((await generate(projectId, owner)).status).toBe(303)

    await expect(
      database.prepare(`UPDATE contracts SET content = '随便改改' WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow()
    await expect(
      database.prepare(`UPDATE contracts SET amount_cents = 1 WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow()
  })

  it('合约删不掉：签过的东西要一直查得到', async () => {
    const { projectId, owner } = await readyProject('合约删不掉')
    expect((await generate(projectId, owner)).status).toBe(303)
    await expect(
      database.prepare(`DELETE FROM contracts WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow()
  })
})

describe('签字是分水岭', () => {
  it('当事方签自己那一份，页面显示已签和签署编号', async () => {
    const { projectId, owner, party } = await readyProject('正常签署')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)

    const response = await sign(projectId, party.cookie, contractId)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('signed')

    const page = await (await getPage(env, `/p/${projectId}/contracts`, party.cookie)).text()
    expect(page).toContain('已签')
    expect(page).toContain('1 / 1 份已签')
    // 平台只存外部机构给的编号，不存签名本身。
    expect(page).toContain('签署编号')
    expect(page).toContain('simulated:')
    // 模拟的要带「示意」，不能让人当成真实签约。
    expect(page).toContain('data-simulated')
  })

  it('签过之后发起方出新方案，这一份不作废——一个人说了不算', async () => {
    const { projectId, owner, party } = await readyProject('签了就定了')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)
    expect((await sign(projectId, party.cookie, contractId)).status).toBe(303)

    // 发起方再出一版方案，并重新生成合约。
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)
    await generate(projectId, owner)

    const row = await database
      .prepare(`SELECT status FROM contracts WHERE id = ?`)
      .bind(contractId)
      .first<{ status: string }>()
    // 签过的那一份还是 signed：发起方一个人动不了它。
    expect(row?.status).toBe('signed')
  })

  it('没签的那一份会随新方案作废，但留着可查', async () => {
    const { projectId, owner } = await readyProject('没签的作废')
    expect((await generate(projectId, owner)).status).toBe(303)
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)
    await generate(projectId, owner)

    const voided = await database
      .prepare(`SELECT COUNT(*) AS n FROM contracts WHERE project_id = ? AND status = 'void'`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(voided?.n).toBe(1)

    const page = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(page).toContain('作废的合约')
    expect(page).toContain('留着可查')
  })

  it('数据库层面也动不了已签的合约', async () => {
    const { projectId, owner, party } = await readyProject('已签动不了')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)
    expect((await sign(projectId, party.cookie, contractId)).status).toBe(303)

    await expect(
      database.prepare(`UPDATE contracts SET status = 'void' WHERE id = ?`).bind(contractId).run()
    ).rejects.toThrow()
    await expect(
      database.prepare(`UPDATE contracts SET status = 'pending' WHERE id = ?`).bind(contractId).run()
    ).rejects.toThrow()
  })

  it('签署记录改不了也删不了', async () => {
    const { projectId, owner, party } = await readyProject('签署记录不可动')
    expect((await generate(projectId, owner)).status).toBe(303)
    expect((await sign(projectId, party.cookie, await contractOf(projectId, party.subjectId))).status).toBe(
      303
    )

    await expect(
      database
        .prepare(`UPDATE contract_signatures SET provider = 'x' WHERE project_id = ?`)
        .bind(projectId)
        .run()
    ).rejects.toThrow()
    await expect(
      database.prepare(`DELETE FROM contract_signatures WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow()
  })

  it('同一份签两次会被挡住', async () => {
    const { projectId, owner, party } = await readyProject('不许签两次')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)
    expect((await sign(projectId, party.cookie, contractId)).status).toBe(303)

    const again = await sign(projectId, party.cookie, contractId)
    expect(again.status).toBe(422)
    expect(await again.text()).toContain('已经签过了')
  })
})

describe('只有当事方本人签得了', () => {
  it('发起方不能替别人签——这是最该守住的一条', async () => {
    const { projectId, owner, party } = await readyProject('不能代签')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)

    const response = await sign(projectId, owner, contractId)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这一份不是你的')

    const row = await database
      .prepare(`SELECT status FROM contracts WHERE id = ?`)
      .bind(contractId)
      .first<{ status: string }>()
    expect(row?.status).toBe('pending')
  })

  it('不是当事方的人，页面上连签署按钮都看不到', async () => {
    const { projectId, owner, party } = await readyProject('看不到按钮')
    expect((await generate(projectId, owner)).status).toBe(303)

    const ownerPage = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    // 发起方看得到这一份，但只看到「等本人签」。
    expect(ownerPage).toContain('本人签')
    expect(ownerPage).not.toContain('签署这一份')

    // 当事方看得到按钮。
    const partyPage = await (await getPage(env, `/p/${projectId}/contracts`, party.cookie)).text()
    expect(partyPage).toContain('签署这一份')
    expect(partyPage).toContain('你有 1 份合约待签')
  })

  it('签一份不存在的合约，返回「没找到」', async () => {
    const { projectId, party } = await readyProject('合约不存在')
    const response = await sign(projectId, party.cookie, '00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份合约')
  })

  it('编号格式不对时当场拦住', async () => {
    const { projectId, party } = await readyProject('编号不对')
    const response = await sign(projectId, party.cookie, '不是编号')
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到这一份合约')
  })

  it('还没开户的人签不了：签字要求「已开户」', async () => {
    const ownerPerson = await onboardedPerson('发起人要开户')
    const projectId = await newProject(ownerPerson.cookie, '没开户不能签')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    // 这一位只实名、没开户。
    const cookie = await verifiedPerson('只实名的人')
    const subjectId = await subjectOf(phoneCounter)
    await invite(projectId, ownerPerson.cookie, cookie)
    await assign(projectId, ownerPerson.cookie, roleId, subjectId)
    expect((await publish(projectId, ownerPerson.cookie)).status).toBe(303)
    expect((await generate(projectId, ownerPerson.cookie)).status).toBe(303)

    const contractId = await contractOf(projectId, subjectId)
    const response = await sign(projectId, cookie, contractId)
    // 被门槛挡住：没有签成，而是被带去办开户，并记着办完回到合约这一页。
    expect(response.status).toBe(303)
    const contractsPage = `/p/${projectId}/contracts`
    expect(response.headers.get('location')).toBe(
      `/verify?step=onboard&next=${encodeURIComponent(contractsPage)}`
    )
    const statusOf = async (): Promise<string | undefined> =>
      (
        await database
          .prepare(`SELECT status FROM contracts WHERE id = ?`)
          .bind(contractId)
          .first<{ status: string }>()
      )?.status
    expect(await statusOf()).toBe('pending')

    // 走真实的入口办完开户：回到合约页，这一次签得了。
    // 这一段不直接改库——它守着的正是「一个新注册的人能从头走到签字」这条路是通的。
    const onboarded = await postForm(env, '/verify/onboard', { next: contractsPage }, cookie)
    expect(onboarded.status).toBe(303)
    expect(onboarded.headers.get('location')).toBe(contractsPage)
    expect((await sign(projectId, cookie, contractId)).status).toBe(303)
    expect(await statusOf()).toBe('signed')
  })
})

describe('看得到和改得了是两件事（R12、R13）', () => {
  it('只看得到摘要的路人打不开这一页', async () => {
    const { projectId, owner } = await readyProject('路人看不到合约')
    expect((await generate(projectId, owner)).status).toBe(303)
    const stranger = await verifiedPerson('路过的人')

    expect((await getPage(env, `/p/${projectId}`, stranger)).status).toBe(200)
    expect((await getPage(env, `/p/${projectId}/contracts`, stranger)).status).toBe(404)
  })

  it('成员看得到全部合约，但没有生成入口', async () => {
    const { projectId, owner, party } = await readyProject('成员只能看和签')
    expect((await generate(projectId, owner)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/contracts`, party.cookie)).text()
    // 全透明（R12）。
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    // 但生成不了（R13）。
    expect(page).not.toContain('按方案生成')
  })

  it('项目不存在、没登录，一律「页面不存在」', async () => {
    const gone = '00000000-0000-4000-8000-000000000000'
    const someone = await verifiedPerson('随便一个人')
    expect((await getPage(env, `/p/${gone}/contracts`, someone)).status).toBe(404)
    expect((await getPage(env, `/p/${gone}/contracts`)).status).toBe(404)
  })

  it('没登录就提交，跳到登录页（表单用 303）', async () => {
    const { projectId } = await readyProject('未登录提交合约')
    const generated = await postForm(env, `/p/${projectId}/contracts/generate`, {})
    expect(generated.status).toBe(303)
    expect(generated.headers.get('location') ?? '').toContain('/login')

    const signed = await postForm(env, `/p/${projectId}/contracts/sign`, {
      contractId: '00000000-0000-4000-8000-000000000000'
    })
    expect(signed.status).toBe(303)
    expect(signed.headers.get('location') ?? '').toContain('/login')
  })

  it('还没生成合约时，页面说清下一步', async () => {
    const { projectId, owner } = await readyProject('还没生成')
    const page = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(page).toContain('还没有生成合约')
    expect(page).toContain('按方案生成')
  })
})

describe('方案换了版，照旧方案出的合约签不了（R6，DR-050）', () => {
  it('发起方发了新方案、还没重新生成时，旧版的待签合约签不下去', async () => {
    const { projectId, owner, party } = await readyProject('换版后不能签旧的')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)
    // 条款变了：发起方出了第二版，但还没按它重新生成合约。
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)

    const response = await sign(projectId, party.cookie, contractId)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('方案已经出了新版，这一份是照旧方案出的，签不了。')

    const row = await database
      .prepare(`SELECT status FROM contracts WHERE id = ?`)
      .bind(contractId)
      .first<{ status: string }>()
    expect(row?.status).toBe('pending')
    const signatures = await database
      .prepare(`SELECT COUNT(*) AS n FROM contract_signatures WHERE contract_id = ?`)
      .bind(contractId)
      .first<{ n: number }>()
    expect(signatures?.n).toBe(0)
  })

  it('旧版的待签合约在页面上没有签署按钮，并写明为什么', async () => {
    const { projectId, owner, party } = await readyProject('旧版没有按钮')
    expect((await generate(projectId, owner)).status).toBe(303)
    const before = await (await getPage(env, `/p/${projectId}/contracts`, party.cookie)).text()
    expect(before).toContain('name="contractId"')

    expect((await publish(projectId, owner, '第二版')).status).toBe(303)
    const after = await (await getPage(env, `/p/${projectId}/contracts`, party.cookie)).text()
    expect(after).not.toContain('name="contractId"')
    expect(after).toContain('data-stale=')
    expect(after).toContain('它签不了，等发起方按新方案重新生成。')
    // 当事方的「待签」提醒也不再指着这一份。
    expect(after).not.toContain('份合约待签')
  })

  it('就算绕过页面直接提交，写入的语句自己也拦得住', async () => {
    const { projectId, owner, party } = await readyProject('语句也拦')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)

    // 两个人同时「发新版」和「签字」时，先读后写之间会有空当。条件写在语句里，空当里也漏不过去。
    const results = await database.batch([
      insertSignatureStatement(database, {
        contractId,
        projectId,
        subjectId: party.subjectId,
        provider: 'simulated',
        externalId: 'simulated:race',
        signedAt: '2027-01-01T00:00:00.000Z',
        accountId: await accountOf(party.subjectId)
      }),
      markSignedStatement(database, projectId, contractId)
    ])
    expect(results.map((result) => result.meta.changes)).toEqual([0, 0])
  })

  it('照旧方案签下的那一份留着可查，但不算进当前这一版的签署进度', async () => {
    const { projectId, owner, party } = await readyProject('旧签不算进度')
    expect((await generate(projectId, owner)).status).toBe(303)
    const oldId = await contractOf(projectId, party.subjectId)
    expect((await sign(projectId, party.cookie, oldId)).status).toBe(303)
    const signed = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(signed).toContain('1 / 1 份已签')

    // 出第二版并重新生成：旧的已签那一份不作废，新的一份待签。
    expect((await publish(projectId, owner, '第二版')).status).toBe(303)
    expect((await generate(projectId, owner)).status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(page).toContain('0 / 1 份已签')
    expect(page).toContain('它留着可查，但不算进当前这一版的签署进度。')

    // 新的那一份照常签得了。
    const fresh = await database
      .prepare(`SELECT id FROM contracts WHERE project_id = ? AND subject_id = ? AND status = 'pending'`)
      .bind(projectId, party.subjectId)
      .first<{ id: string }>()
    expect((await sign(projectId, party.cookie, fresh?.id ?? '')).status).toBe(303)
    const done = await (await getPage(env, `/p/${projectId}/contracts`, owner)).text()
    expect(done).toContain('1 / 1 份已签')
  })
})

describe('合约只在「签约」阶段办（DR-050）', () => {
  it('项目不在签约阶段时，生成和签署都办不了，并说清要到哪个阶段', async () => {
    const { projectId, owner, party } = await readyProject('阶段不对')
    await placeAtStage(database, projectId, 'confirming')
    const early = await generate(projectId, owner)
    expect(early.status).toBe(422)
    expect(await early.text()).toContain('项目现在在「确认」阶段，生成和签署合约要到「签约」阶段才能办。')
    const none = await database
      .prepare(`SELECT COUNT(*) AS n FROM contracts WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(none?.n).toBe(0)

    await placeAtStage(database, projectId, 'signing')
    expect((await generate(projectId, owner)).status).toBe(303)
    const contractId = await contractOf(projectId, party.subjectId)
    await placeAtStage(database, projectId, 'funded')
    const late = await sign(projectId, party.cookie, contractId)
    expect(late.status).toBe(422)
    expect(await late.text()).toContain('项目现在在「到位」阶段')
    const row = await database
      .prepare(`SELECT status FROM contracts WHERE id = ?`)
      .bind(contractId)
      .first<{ status: string }>()
    expect(row?.status).toBe('pending')
  })
})
