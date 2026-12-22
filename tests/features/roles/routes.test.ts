/**
 * 项目页 · 各方的网址测试：从应用入口发真实请求，走真实的登录、实名、建项目、加入流程。
 *
 * 这一份守着四件事：
 *
 *   一、**一个角色是这门生意里的一项，不是一个「人位」。**
 *      「房租」这一项总共 8 万就是 8 万，数额由这门生意决定，和「有几个房东」无关。
 *      两个房东合起来谈，就是一项 8 万、下面两方按份数分；
 *      他们要是各收各的，那本来就该是两个角色、两项——那是「生意」那一页的事。
 *
 *   二、**只能从已经加入项目的成员里指派。** 线下谈好的人也要先注册、先进项目。
 *      平台里不存在一个本人从没登录过的「人」。
 *
 *   三、R3  一个主体兼几个角色分开列行，不合并。
 *
 *   四、R12 + R13  项目内的人看得到全部，但只有发起方改得了。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement } from '../../../src/features/model/repo'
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
function nextPhone(): string {
  phoneCounter += 1
  return `137${String(phoneCounter).padStart(8, '0')}`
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
  const published = await postForm(env, `/p/${id}/publish`, { visibility: 'public' }, cookie)
  expect(published.status).toBe(303)
  return id
}

/**
 * 在项目里加一个角色（条款）。
 *
 * 直接写库而不走界面：角色条款归「生意」那一页管，那一页自己有测试。
 * 这一份测的是「这一项由谁分」，所以条款当作前置条件摆好就行。
 */
async function addRole(
  projectId: string,
  input: {
    name: string
    amountCents: number
    stage?: 'cost' | 'distribution'
    reward?: 'fixed' | 'share_of_base' | 'residual'
    priority?: number
    /** 每一份带几股。分配段的角色只按投资权益拿钱，不带就算不了。 */
    equityUnits?: number
  }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: 'resource',
      stage: input.stage ?? 'cost',
      reward: input.reward ?? 'fixed',
      amountCents: input.amountCents,
      perMille: null,
      base: null,
      weight: input.reward === 'residual' ? 1 : null,
      priority: input.priority ?? 10,
      contribution: '线下谈定',
      benefit: '按约定拿',
      basis: '线下谈定的条款',
      origin: 'added',
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: input.equityUnits ?? 0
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

/** 发一个邀请，让另一个人注册后加入项目，返回他在项目里的主体编号。 */
async function invite(projectId: string, ownerCookie: string, guestCookie: string): Promise<string> {
  const created = await postForm(env, `/p/${projectId}/invites`, { note: '线下谈定' }, ownerCookie)
  expect(created.status).toBe(303)
  const row = await database
    .prepare(
      `SELECT code FROM project_invites
        WHERE project_id = ? AND revoked_at IS NULL
        ORDER BY created_at DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ code: string }>()
  const joined = await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, guestCookie)
  expect(joined.status).toBe(303)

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

/** 把一方指派到一个角色上。 */
async function assign(
  projectId: string,
  cookie: string,
  fields: { roleId: string; subjectId: string; units?: string; note?: string }
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/roles/participations`,
    {
      roleId: fields.roleId,
      subjectId: fields.subjectId,
      units: fields.units ?? '1',
      note: fields.note ?? ''
    },
    cookie
  )
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13600000007')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('一个角色是一项，不是一个人位', () => {
  it('没有人承担时明说：这一项的条款已经定了，人还没到', async () => {
    const owner = await verifiedPerson('发起人甲')
    const projectId = await newProject(owner, '条款先于人')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })

    const response = await getPage(env, `/p/${projectId}/roles`, owner)
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('房租')
    expect(page).toContain('这一项还没有人承担')
    // 条款先于人存在，不影响算账：这一项的总额照样显示得出来。
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
  })

  it('只有一方承担时，这笔钱全归他——这不是错，是角色的定义使然', async () => {
    const owner = await verifiedPerson('发起人乙')
    const projectId = await newProject(owner, '一方独占')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    const landlord = await verifiedPerson('房东老张')
    const landlordId = await invite(projectId, owner, landlord)

    expect((await assign(projectId, owner, { roleId, subjectId: landlordId })).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('全归他')
    // 页面要把「要是他们其实各收各的，应该拆成两项」这句话说出来，
    // 让管理人自己发现模型建错了——平台不替他猜。
    expect(page).toContain('拆成两项')
  })

  it('两个房东合起来谈 8 万、六四分：一项、两方、4.8 万和 3.2 万', async () => {
    const owner = await verifiedPerson('发起人丙')
    const projectId = await newProject(owner, '合起来谈')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })

    const first = await invite(projectId, owner, await verifiedPerson('房东老张'))
    expect((await assign(projectId, owner, { roleId, subjectId: first, units: '6' })).status).toBe(303)
    const second = await invite(projectId, owner, await verifiedPerson('房东老李'))
    expect((await assign(projectId, owner, { roleId, subjectId: second, units: '4' })).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    // 金额由 Money 组件分段渲染（符号、整数、小数各一个 span），
    // 所以断言认 data-money 上的整数分值，不认拼出来的那串文字。
    // 这一项还是 8 万，没有因为来了两个人就变成 16 万。
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    expect(page).toContain(`data-money="${yuan(48_000)}"`)
    expect(page).toContain(`data-money="${yuan(32_000)}"`)
    // 比例是他们自己先谈好的，平台不校验合不合理，只如实记下来。
    expect(page).toContain('他们自己先谈好了这个比例')
  })

  it('份数怎么填无所谓，只要同一个角色内部口径一致：按出资额 20 比 60 也一样', async () => {
    const owner = await verifiedPerson('发起人丁')
    const projectId = await newProject(owner, '按出资额')
    const roleId = await addRole(projectId, { name: '投资人', amountCents: yuan(80_000) })

    const small = await invite(projectId, owner, await verifiedPerson('小股东'))
    expect((await assign(projectId, owner, { roleId, subjectId: small, units: '20' })).status).toBe(303)
    const big = await invite(projectId, owner, await verifiedPerson('大股东'))
    expect((await assign(projectId, owner, { roleId, subjectId: big, units: '60' })).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    // 20 : 60 = 1 : 3，所以 2 万和 6 万。单位条件一样，不因为谁出得多就另给条件（R2）。
    expect(page).toContain(`data-money="${yuan(20_000)}"`)
    expect(page).toContain(`data-money="${yuan(60_000)}"`)
  })
})

describe('风险等级决定这一方是被动还是主动', () => {
  it('拿固定金额的标成「固定」，并写明这类角色由管理人谈定即可', async () => {
    const owner = await verifiedPerson('发起人戊')
    const projectId = await newProject(owner, '固定的角色')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000), reward: 'fixed' })

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('不承担经营结果')
    expect(page).toContain('签字即可')
  })

  it('只持股的标成「只持股」，写明排在最后、对参数和假设最敏感', async () => {
    const owner = await verifiedPerson('发起人己')
    const projectId = await newProject(owner, '只持股的角色')
    await addRole(projectId, {
      name: '投资人',
      amountCents: 0,
      stage: 'distribution',
      reward: 'residual',
      priority: 20,
      equityUnits: 1
    })

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('只持股')
    expect(page).toContain('排在最后')
    expect(page).toContain('这一方对参数和假设最敏感')
  })

  it('持股的一方：这一期付 0，旁边写明按持股对应多少、留在项目里', async () => {
    const owner = await verifiedPerson('发起人己三')
    const projectId = await newProject(owner, '持股对应多少')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    const roleId = await addRole(projectId, {
      name: '股东',
      amountCents: 0,
      stage: 'distribution',
      reward: 'residual',
      priority: 20,
      equityUnits: 1
    })
    const ownerSubject = await database
      .prepare(`SELECT subject_id AS id FROM project_members WHERE project_id = ? LIMIT 1`)
      .bind(projectId)
      .first<{ id: string }>()
    expect((await assign(projectId, owner, { roleId, subjectId: ownerSubject?.id ?? '' })).status).toBe(303)

    // 手算：这个项目没有录收入，房租 8 万照付，所以归股东的是 −8 万，全记在这一个股东头上。
    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain(`data-party-equity="${yuan(-80_000)}"`)
    expect(page).toContain('留在项目里，不在这一期付。')
  })

  it('分配段的角色还没带投资权益：标成「待定」，说清去哪里填，不硬算一个数', async () => {
    const owner = await verifiedPerson('发起人己二')
    const projectId = await newProject(owner, '权益待定的角色')
    await addRole(projectId, {
      name: '投资人',
      amountCents: 0,
      stage: 'distribution',
      reward: 'residual',
      priority: 20
    })

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('待定')
    expect(page).toContain('投资权益还没有填齐，这一项现在算不了。')
    expect(page).not.toContain('排在最后')
  })
})

describe('一个主体兼几个角色，分开列行不合并（R3）', () => {
  it('房东同时当投资人：两行，各自算各自的', async () => {
    const owner = await verifiedPerson('发起人庚')
    const projectId = await newProject(owner, '兼任')
    const rent = await addRole(projectId, { name: '房租', amountCents: yuan(80_000), priority: 10 })
    const invest = await addRole(projectId, { name: '投资人', amountCents: yuan(30_000), priority: 20 })

    const landlord = await verifiedPerson('建邺物业老板')
    const landlordId = await invite(projectId, owner, landlord)
    expect((await assign(projectId, owner, { roleId: rent, subjectId: landlordId })).status).toBe(303)
    expect((await assign(projectId, owner, { roleId: invest, subjectId: landlordId })).status).toBe(303)

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_participations WHERE project_id = ? AND subject_id = ?`)
      .bind(projectId, landlordId)
      .first<{ n: number }>()
    // 合并成一行就看不出哪部分是租金、哪部分是投资回报，签约时也说不清签的是哪一份。
    expect(rows?.n).toBe(2)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    expect(page).toContain(`data-money="${yuan(30_000)}"`)
  })

  it('同一个人在同一个角色上只占一行，再指派一次会被挡住', async () => {
    const owner = await verifiedPerson('发起人辛')
    const projectId = await newProject(owner, '不许占两行')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    const subjectId = await invite(projectId, owner, await verifiedPerson('重复的人'))

    expect((await assign(projectId, owner, { roleId, subjectId })).status).toBe(303)
    const again = await assign(projectId, owner, { roleId, subjectId })
    expect(again.status).toBe(422)
    const page = await again.text()
    expect(page).toContain('已经在这个角色上了')
    expect(page).toContain('改那一行的份数')
  })
})

describe('只能从已经加入项目的成员里指派', () => {
  it('还没加入的人指派不上：先邀请他进来，再指派角色', async () => {
    const owner = await verifiedPerson('发起人壬')
    const projectId = await newProject(owner, '没加入的人')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    // 另一个项目里的人，没加入这个项目。
    const outsider = await verifiedPerson('项目外的人')
    const otherProject = await newProject(outsider, '别人的项目')
    const outsiderId = await database
      .prepare(`SELECT subject_id AS id FROM project_members WHERE project_id = ? LIMIT 1`)
      .bind(otherProject)
      .first<{ id: string }>()

    const response = await assign(projectId, owner, { roleId, subjectId: outsiderId?.id ?? '' })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('还不是项目成员')
  })

  it('没有人可以指派时说清下一步：先发邀请，他加入之后才选得到', async () => {
    const owner = await verifiedPerson('发起人癸')
    const projectId = await newProject(owner, '还没人进来')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    // 发起方自己也是成员，所以先把他占掉，候选就空了。
    const ownerSubject = await database
      .prepare(`SELECT subject_id AS id FROM project_members WHERE project_id = ? LIMIT 1`)
      .bind(projectId)
      .first<{ id: string }>()
    expect((await assign(projectId, owner, { roleId, subjectId: ownerSubject?.id ?? '' })).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('先把人请进项目')
  })
})

describe('改份数和去掉人', () => {
  it('改份数：这一项的总额不变，只是几方之间的比例变了', async () => {
    const owner = await verifiedPerson('改份数的人')
    const projectId = await newProject(owner, '改份数')
    const roleId = await addRole(projectId, { name: '投资人', amountCents: yuan(90_000) })

    const first = await invite(projectId, owner, await verifiedPerson('甲方'))
    await assign(projectId, owner, { roleId, subjectId: first })
    const second = await invite(projectId, owner, await verifiedPerson('乙方'))
    await assign(projectId, owner, { roleId, subjectId: second })

    const row = await database
      .prepare(`SELECT id FROM project_participations WHERE project_id = ? AND subject_id = ?`)
      .bind(projectId, first)
      .first<{ id: string }>()
    const changed = await postForm(
      env,
      `/p/${projectId}/roles/units`,
      { participationId: row?.id ?? '', units: '2' },
      owner
    )
    expect(changed.status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    // 2 : 1，所以 6 万和 3 万。总额还是 9 万。
    expect(page).toContain(`data-money="${yuan(60_000)}"`)
    expect(page).toContain(`data-money="${yuan(30_000)}"`)
    expect(page).toContain(`data-money="${yuan(90_000)}"`)
  })

  it('份数填 0 或者小数都不收：要表达 1.5 比 1 就填 3 比 2', async () => {
    const owner = await verifiedPerson('填错份数的人')
    const projectId = await newProject(owner, '份数填错')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    const subjectId = await invite(projectId, owner, await verifiedPerson('某一方'))

    const zero = await assign(projectId, owner, { roleId, subjectId, units: '0' })
    expect(zero.status).toBe(422)
    expect(await zero.text()).toContain('3 比 2')

    const fraction = await assign(projectId, owner, { roleId, subjectId, units: '1.5' })
    expect(fraction.status).toBe(422)
  })

  it('去掉一方之后角色还在，只是这一项又没有人承担了', async () => {
    const owner = await verifiedPerson('去掉人的人')
    const projectId = await newProject(owner, '去掉人')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    const subjectId = await invite(projectId, owner, await verifiedPerson('要被去掉的人'))
    await assign(projectId, owner, { roleId, subjectId })

    const row = await database
      .prepare(`SELECT id FROM project_participations WHERE project_id = ?`)
      .bind(projectId)
      .first<{ id: string }>()
    const removed = await postForm(
      env,
      `/p/${projectId}/roles/remove`,
      { participationId: row?.id ?? '' },
      owner
    )
    expect(removed.status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    // 角色和条款都还在，只是这一项暂时没有人承担。
    expect(page).toContain('房租')
    expect(page).toContain('这一项还没有人承担')
  })
})

describe('看得到和改得了是两件事（R12、R13）', () => {
  it('成员看得到全部，但没有指派、改份数、去掉人的入口', async () => {
    const owner = await verifiedPerson('发起方看得改得')
    const projectId = await newProject(owner, '成员只能看')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    const member = await verifiedPerson('普通成员')
    const memberId = await invite(projectId, owner, member)
    await assign(projectId, owner, { roleId, subjectId: memberId, units: '1' })

    const page = await (await getPage(env, `/p/${projectId}/roles`, member)).text()
    // 全透明：别人分多少他也看得到（R12）。
    expect(page).toContain(`data-money="${yuan(80_000)}"`)
    // 但改不了：没有指派表单，也没有「去掉」按钮（R13）。
    expect(page).toContain('你看得到全部，但改不了')
    expect(page).not.toContain('从已加入的成员里选')
    expect(page).not.toContain('去掉')
  })

  it('被动方进来第一眼是「我承担什么、拿多少」，不是一屏参数', async () => {
    const owner = await verifiedPerson('发起方配房东')
    const projectId = await newProject(owner, '被动方视角')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })
    const landlord = await verifiedPerson('只收租的房东')
    const landlordId = await invite(projectId, owner, landlord)
    await assign(projectId, owner, { roleId, subjectId: landlordId })

    const page = await (await getPage(env, `/p/${projectId}/roles`, landlord)).text()
    expect(page).toContain('你在这个项目里承担什么')
    expect(page).toContain('你独自承担这一项')
  })

  it('成员提交指派会被挡回来，并说清为什么', async () => {
    const owner = await verifiedPerson('发起方防越权')
    const projectId = await newProject(owner, '成员不能改')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    const member = await verifiedPerson('想自己指派的成员')
    const memberId = await invite(projectId, owner, member)

    const response = await assign(projectId, member, { roleId, subjectId: memberId })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你改不了这个项目的各方')
  })

  it('只看得到摘要的路人打不开这一页：谁承担哪个角色是项目内部的内容', async () => {
    const owner = await verifiedPerson('发起方防路人')
    const projectId = await newProject(owner, '路人看不到各方')
    const stranger = await verifiedPerson('路过的人')

    // 摘要看得到。
    expect((await getPage(env, `/p/${projectId}`, stranger)).status).toBe(200)
    // 各方看不到。
    expect((await getPage(env, `/p/${projectId}/roles`, stranger)).status).toBe(404)
  })

  it('项目不存在、没登录，一律「页面不存在」，不透露项目的存在', async () => {
    const gone = '00000000-0000-4000-8000-000000000000'
    const someone = await verifiedPerson('随便一个人')
    expect((await getPage(env, `/p/${gone}/roles`, someone)).status).toBe(404)
    expect((await getPage(env, `/p/${gone}/roles`)).status).toBe(404)
  })

  it('没登录就提交，跳到登录页（表单用 303，不让浏览器重发一次）', async () => {
    const owner = await verifiedPerson('发起方测未登录')
    const projectId = await newProject(owner, '未登录提交')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    const response = await postForm(env, `/p/${projectId}/roles/participations`, {
      roleId,
      subjectId: '00000000-0000-4000-8000-000000000000',
      units: '1',
      note: ''
    })
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('/login')
  })
})

describe('两页分工：生意说每项多少钱，各方说这笔钱由谁分', () => {
  it('还没有角色时，这一页把人支回「生意」那一页先定条款', async () => {
    const owner = await verifiedPerson('还没定条款的人')
    const projectId = await newProject(owner, '还没有角色')

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('这个项目还没有角色')
    expect(page).toContain(`/p/${projectId}/model`)
  })

  it('改条款要回「生意」那一页：这一页给的是入口，不是输入框', async () => {
    const owner = await verifiedPerson('要改条款的人')
    const projectId = await newProject(owner, '改条款的入口')
    await addRole(projectId, { name: '房租', amountCents: yuan(80_000) })

    const page = await (await getPage(env, `/p/${projectId}/roles`, owner)).text()
    expect(page).toContain('回生意那一页改条款')
  })

  it('指派一个不存在的角色，返回「没找到」而不是数据库报错', async () => {
    const owner = await verifiedPerson('指派不存在的角色')
    const projectId = await newProject(owner, '角色不存在')
    const subjectId = await database
      .prepare(`SELECT subject_id AS id FROM project_members WHERE project_id = ? LIMIT 1`)
      .bind(projectId)
      .first<{ id: string }>()

    const response = await assign(projectId, owner, {
      roleId: '00000000-0000-4000-8000-000000000000',
      subjectId: subjectId?.id ?? ''
    })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('没找到要改的那一条')
  })

  it('改一条不存在的参与，也返回「没找到」', async () => {
    const owner = await verifiedPerson('改不存在的参与')
    const projectId = await newProject(owner, '参与不存在')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    const changed = await postForm(
      env,
      `/p/${projectId}/roles/units`,
      { participationId: '00000000-0000-4000-8000-000000000000', units: '2' },
      owner
    )
    expect(changed.status).toBe(422)
    expect(await changed.text()).toContain('没找到要改的那一条')

    const removed = await postForm(
      env,
      `/p/${projectId}/roles/remove`,
      { participationId: '00000000-0000-4000-8000-000000000000' },
      owner
    )
    expect(removed.status).toBe(422)
  })

  it('编号格式不对时当场拦住，不送到数据库', async () => {
    const owner = await verifiedPerson('编号填错的人')
    const projectId = await newProject(owner, '编号格式')
    await addRole(projectId, { name: '房租', amountCents: yuan(1000) })

    const assigned = await assign(projectId, owner, { roleId: '不是编号', subjectId: '也不是编号' })
    expect(assigned.status).toBe(422)
    expect(await assigned.text()).toContain('有几栏还没填对')

    const units = await postForm(
      env,
      `/p/${projectId}/roles/units`,
      { participationId: '不是编号', units: '2' },
      owner
    )
    expect(units.status).toBe(422)

    const removed = await postForm(
      env,
      `/p/${projectId}/roles/remove`,
      { participationId: '不是编号' },
      owner
    )
    expect(removed.status).toBe(422)
  })

  it('备注超过 200 字不收：这句话是以后对账的依据，不能当成垃圾桶', async () => {
    const owner = await verifiedPerson('备注太长的人')
    const projectId = await newProject(owner, '备注太长')
    const roleId = await addRole(projectId, { name: '房租', amountCents: yuan(1000) })
    const subjectId = await invite(projectId, owner, await verifiedPerson('某位成员'))

    const response = await assign(projectId, owner, { roleId, subjectId, note: '长'.repeat(201) })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('最多 200 字')
  })
})
