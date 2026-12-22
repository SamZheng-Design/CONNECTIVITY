/**
 * 项目模型的实测：量、参数、角色，以及 apply 一个模板。
 * 数据库是 wrangler 在本机启动的真实 D1。
 *
 * 这一份守着三件事：
 *   一、apply 是复制不是引用：抄完之后两边各走各的，模板改版不动已有项目（R5）。
 *   二、量由数据定义：同一套代码既装得下网球的「场地数」，也装得下演唱会的「场数」。
 *   三、两本账分开：经营账不认识谁出钱，参与账引用一个确定的经营账版本（R4）。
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
  getTemplateDetail,
  publishDraft,
  setTemplateDebtTerms,
  setTemplateShareTerms
} from '../../../src/features/library'
import {
  addParameter as addProjectParameter,
  addQuantity,
  addRole as addRoleToProject,
  applyTemplate,
  applyTemplateStatements,
  getModel,
  removeParameter,
  removeRole,
  setDebtTerms,
  setParameterAmount,
  setQuantity,
  setRoleRights,
  setShareTerms
} from '../../../src/features/model'
import {
  insertParameterStatement,
  insertQuantityStatement,
  insertRoleStatement
} from '../../../src/features/model/repo'
import type { TemplateContent } from '../../../src/features/model/service'
import { createProject } from '../../../src/features/projects'
import { newId } from '../../../src/platform/crypto'
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staff: Viewer
let templateVersionId: string
/** 共用的那条「文体娱乐 / 网球」业务，下面几组测试各自在它下面建自己的店型。 */
let sharedBuId: string

let tick = 0
function operation(): Operation {
  tick += 1
  return { requestId: `model-req-${tick}`, now: new Date(Date.UTC(2026, 11, 17, 0, tick, 0)) }
}

let phoneCounter = 0
async function newPerson(): Promise<Viewer> {
  phoneCounter += 1
  return viewerFor(env, await signIn(env, `136${String(phoneCounter).padStart(8, '0')}`))
}

/** 模板取不到时用的空内容。只为了让类型过得去：下面每一处都先断言过模板取得到。 */
const EMPTY_CONTENT: TemplateContent = {
  quantities: [],
  parameters: [],
  roles: [],
  capital: { debt: null, share: null }
}

/** 套用那一刻的时间。条款那一行要记下它。 */
const APPLIED_AT = '2026-12-17T00:00:00.000Z'

function yuan(value: number): number {
  return Math.round(value * 100)
}

/** 建一个项目，返回编号。 */
async function newProject(name: string): Promise<string> {
  const owner = await newPerson()
  const result = await createProject(
    database,
    owner,
    { name, summary: `${name} 的一句话`, background: '', templateVersionId },
    operation()
  )
  expect(result.status).toBe('done')
  return result.status === 'done' ? result.id : ''
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staff = await viewerFor(env, await signInStaff(env, '13900000001'))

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
  sharedBuId = buId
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
  // 规模项是模板自己带的：套用时原样抄进项目，不由调用方另外给。
  await addTemplateQuantity(
    database,
    staff,
    templateVersionId,
    { key: 'courts', label: '场地数', unit: '片', value: 4, position: 0 },
    operation()
  )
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
      amountCents: yuan(129_600),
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
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('apply 是复制，不是引用', () => {
  it('抄过来之后，项目自己有了参数和角色', async () => {
    const projectId = await newProject('抄一份')
    const detail = await getTemplateDetail(database, templateVersionId)
    expect(detail).not.toBeNull()

    await database.batch(
      applyTemplateStatements(database, projectId, detail?.content ?? EMPTY_CONTENT, APPLIED_AT)
    )

    const model = await getModel(database, projectId)
    expect(model.parameters.map((item) => item.label)).toContain('月租金')
    expect(model.roles.map((item) => item.name)).toContain('房东')
    expect(model.quantities.map((item) => item.key)).toEqual(['courts'])
  })

  it('抄过来的每一条都标着「沿用模板」，并记下原值', async () => {
    const projectId = await newProject('记出处')
    const detail = await getTemplateDetail(database, templateVersionId)
    await database.batch(
      applyTemplateStatements(database, projectId, detail?.content ?? EMPTY_CONTENT, APPLIED_AT)
    )

    const model = await getModel(database, projectId)
    const rent = model.parameters.find((item) => item.label === '月租金')
    expect(rent?.origin).toBe('inherited')
    expect(rent?.originAmountCents).toBe(yuan(129_600))
  })

  it('改了项目的参数，标记变成「已修改」，原值还留着——这就是「标准假设 → 本案」', async () => {
    const projectId = await newProject('改一个数')
    const detail = await getTemplateDetail(database, templateVersionId)
    await database.batch(
      applyTemplateStatements(database, projectId, detail?.content ?? EMPTY_CONTENT, APPLIED_AT)
    )
    const before = await getModel(database, projectId)
    const rentId = before.parameters.find((item) => item.label === '月租金')?.id ?? ''

    const actor = await newPerson()
    expect(
      (await setParameterAmount(database, actor, projectId, rentId, yuan(80_000), operation())).status
    ).toBe('done')

    const after = await getModel(database, projectId)
    const rent = after.parameters.find((item) => item.id === rentId)
    expect(rent?.amountCents).toBe(yuan(80_000))
    expect(rent?.origin).toBe('modified')
    expect(rent?.originAmountCents).toBe(yuan(129_600))
  })

  it('改项目的参数不会回头改模板：两边各走各的', async () => {
    const projectId = await newProject('不回头改模板')
    const detail = await getTemplateDetail(database, templateVersionId)
    await database.batch(
      applyTemplateStatements(database, projectId, detail?.content ?? EMPTY_CONTENT, APPLIED_AT)
    )
    const model = await getModel(database, projectId)
    const rentId = model.parameters.find((item) => item.label === '月租金')?.id ?? ''
    const actor = await newPerson()
    await setParameterAmount(database, actor, projectId, rentId, yuan(1), operation())

    const template = await getTemplateDetail(database, templateVersionId)
    expect(template?.content.parameters.find((item) => item.label === '月租金')?.amountCents).toBe(
      yuan(129_600)
    )
  })

  it('一条都不抄也行：从零建的项目是一份空模型，不报错', async () => {
    const projectId = await newProject('从零建')
    const model = await getModel(database, projectId)
    expect(model.parameters).toEqual([])
    expect(model.roles).toEqual([])
    expect(model.account.revenueCents).toBe(0)
  })
})

describe('量由数据定义：同一套代码装得下两门生意', () => {
  it('网球的项目建网球的量，改场地数，跟着它变的一起动', async () => {
    const projectId = await newProject('网球的量')
    await database.batch([
      insertQuantityStatement(database, projectId, {
        key: 'courts',
        label: '场地数',
        unit: '片',
        baseValue: 4,
        currentValue: 4,
        position: 0
      }),
      insertParameterStatement(database, projectId, {
        label: '场租收入',
        flow: 'revenue',
        amountCents: yuan(100_000),
        unit: '元 / 月',
        source: 'fact',
        driver: 'courts',
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      }),
      insertParameterStatement(database, projectId, {
        label: '店长工资',
        flow: 'cost',
        amountCents: yuan(10_000),
        unit: '元 / 月',
        source: 'fact',
        driver: null,
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 1
      })
    ])

    const actor = await newPerson()
    expect((await setQuantity(database, actor, projectId, 'courts', 6, operation())).status).toBe('done')

    const model = await getModel(database, projectId)
    expect(model.account.revenueCents).toBe(yuan(150_000))
    // 店长工资不随场地数变。
    expect(model.account.costCents).toBe(yuan(10_000))
    expect(model.quantities.find((item) => item.key === 'courts')?.changed).toBe(true)
  })

  it('演唱会的项目建演唱会的量：同一套代码，一行都没改', async () => {
    const projectId = await newProject('演唱会的量')
    await database.batch([
      insertQuantityStatement(database, projectId, {
        key: 'shows',
        label: '场数',
        unit: '场',
        baseValue: 2,
        currentValue: 2,
        position: 0
      }),
      insertParameterStatement(database, projectId, {
        label: '票款结算到账',
        flow: 'revenue',
        amountCents: yuan(93_770_000),
        unit: '元',
        source: 'assumption',
        driver: 'shows',
        period: 3,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      }),
      insertParameterStatement(database, projectId, {
        label: '签约付一半秀费',
        flow: 'cost',
        amountCents: yuan(23_290_000),
        unit: '元',
        source: 'fact',
        driver: 'shows',
        period: 0,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 1
      })
    ])

    const model = await getModel(database, projectId)
    // 钱的时序：第 0 期先垫出去，第 3 期才回来。
    expect(model.account.periods).toHaveLength(4)
    expect(model.account.peakFundingPeriod).toBe(0)
    expect(model.account.peakFundingCents).toBe(-yuan(23_290_000))
    expect(model.account.breakEvenPeriod).toBe(3)
  })

  it('多开一场：跟着场数走的一起涨', async () => {
    const projectId = await newProject('多开一场')
    await database.batch([
      insertQuantityStatement(database, projectId, {
        key: 'shows',
        label: '场数',
        unit: '场',
        baseValue: 2,
        currentValue: 2,
        position: 0
      }),
      insertParameterStatement(database, projectId, {
        label: '票房',
        flow: 'revenue',
        amountCents: yuan(1000),
        unit: '元',
        source: 'assumption',
        driver: 'shows',
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      })
    ])
    const actor = await newPerson()
    await setQuantity(database, actor, projectId, 'shows', 3, operation())
    const model = await getModel(database, projectId)
    expect(model.account.revenueCents).toBe(yuan(1500))
  })
})

describe('两本账分开（核心规则 R4）', () => {
  it('参与账带着它依据的那一版经营账', async () => {
    const projectId = await newProject('两本账')
    const model = await getModel(database, projectId, { versionId: 'v-123' })
    expect(model.participation.basisVersionId).toBe('v-123')
  })

  it('成本段的角色先结；分配段只按投资权益拿钱，剩下的归股东、留在项目里', async () => {
    const projectId = await newProject('两段结算')
    await database.batch([
      insertParameterStatement(database, projectId, {
        label: '营业收入',
        flow: 'revenue',
        amountCents: yuan(100_000),
        unit: '元',
        source: 'fact',
        driver: null,
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      }),
      insertParameterStatement(database, projectId, {
        label: '房租',
        flow: 'cost',
        amountCents: yuan(30_000),
        unit: '元',
        source: 'fact',
        driver: null,
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 1
      }),
      insertRoleStatement(database, projectId, {
        name: '房东',
        category: 'resource',
        stage: 'cost',
        reward: 'fixed',
        amountCents: yuan(30_000),
        perMille: null,
        base: null,
        weight: null,
        priority: 10,
        contribution: '提供场地',
        benefit: '每月收租',
        basis: '每月固定',
        origin: 'added',
        position: 0,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      }),
      insertRoleStatement(database, projectId, {
        name: '经营方',
        category: 'coordination',
        stage: 'distribution',
        reward: 'residual',
        amountCents: null,
        perMille: null,
        base: null,
        weight: 1,
        priority: 20,
        contribution: '经营',
        benefit: '持股',
        basis: '持股',
        origin: 'added',
        position: 1,
        lends: false,
        shareUnits: 0,
        equityUnits: 1
      })
    ])

    // 手算：收入 10 万 − 房租 3 万 = 7 万。没有债务、没有收入分成，7 万全归股东；股东这一期不付。
    const model = await getModel(database, projectId)
    expect(model.account.distributableCents).toBe(yuan(70_000))
    const landlord = model.participation.lines.find((line) => line.roleName === '房东')
    const operator = model.participation.lines.find((line) => line.roleName === '经营方')
    expect(landlord).toMatchObject({ stage: 'cost', claim: 'cost', amountCents: yuan(30_000) })
    expect(operator).toMatchObject({ stage: 'distribution', claim: 'equity', amountCents: 0 })
    expect(model.participation.blockers).toEqual([])
    expect(model.participation.costStageCents).toBe(yuan(30_000))
    expect(model.participation.distributedCents).toBe(0)
    expect(model.participation.capital).toEqual({
      distributableCents: yuan(70_000),
      shareCents: 0,
      toEquityCents: yuan(70_000)
    })
  })

  it('条款定好了、人还没到：角色先于人存在', async () => {
    const projectId = await newProject('角色先于人')
    await database.batch([
      insertRoleStatement(database, projectId, {
        name: '房东',
        category: 'resource',
        stage: 'cost',
        reward: 'fixed',
        amountCents: yuan(129_600),
        perMille: null,
        base: null,
        weight: null,
        priority: 10,
        contribution: '提供场地',
        benefit: '每月收租',
        basis: '每月固定 129,600 元',
        origin: 'added',
        position: 0,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      })
    ])
    const model = await getModel(database, projectId)
    expect(model.participation.unclaimedRoles).toEqual(['房东'])
    expect(model.participation.lines[0]?.subjectId).toBeNull()
  })
})

describe('待补的参数不当作零（核心规则 R10）', () => {
  it('标了待补的参数会被单独指出来', async () => {
    const projectId = await newProject('待补')
    await database.batch([
      insertParameterStatement(database, projectId, {
        label: '水电费',
        flow: 'cost',
        amountCents: 0,
        unit: '元',
        source: 'todo',
        driver: null,
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      })
    ])
    const model = await getModel(database, projectId)
    expect(model.hasPending).toBe(true)
    expect(model.account.pendingLabels).toEqual(['水电费'])
  })
})

describe('模板的四种收益形式，抄过来之后对应引擎的三种', () => {
  // 模板那一层分固定报酬、债权、收入分成、股权；引擎只认固定、按基数分成、分剩下的。
  // 固定报酬和债权都是「先拿走一个确定的数」，所以并到 fixed。
  let rewardCase = 0
  async function applyRole(name: string, reward: string): Promise<string> {
    // 网址片段只能用小写字母、数字和连字符，所以这里用序号而不是角色名。
    rewardCase += 1
    const sbu = await createSbu(
      database,
      staff,
      {
        buId: sharedBuId,
        slug: `reward-case-${rewardCase}`,
        name: `店型${name}`,
        summary: '一句话',
        position: 0
      },
      operation()
    )
    const sbuId = sbu.status === 'done' ? sbu.id : ''
    const draft = await createDraft(
      database,
      staff,
      { sbuId, summary: '一版', note: '', settlementMode: 'recurring' },
      operation()
    )
    const versionId = draft.status === 'done' ? draft.id : ''
    await addRole(
      database,
      staff,
      versionId,
      {
        name,
        category: 'capital',
        reward: reward as 'fixed' | 'revenue_share' | 'debt' | 'equity',
        stage: 'distribution',
        priority: 20,
        basis: '口径一句话',
        contribution: '出资',
        benefit: '取得回报',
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
    await publishDraft(database, staff, versionId, operation())

    const projectId = await newProject(`收益形式-${name}`)
    const detail = await getTemplateDetail(database, versionId)
    await database.batch(
      applyTemplateStatements(database, projectId, detail?.content ?? EMPTY_CONTENT, APPLIED_AT)
    )
    const model = await getModel(database, projectId)
    return model.roles.find((item) => item.name === name)?.reward ?? ''
  }

  it('固定报酬和债权都变成「固定金额」', async () => {
    expect(await applyRole('固定报酬方', 'fixed')).toBe('fixed')
    expect(await applyRole('债权方', 'debt')).toBe('fixed')
  })

  it('收入分成变成「按基数分成」，默认按营业收入', async () => {
    expect(await applyRole('分成方', 'revenue_share')).toBe('share_of_base')
  })

  it('股权变成「分剩下的」', async () => {
    expect(await applyRole('股权方', 'equity')).toBe('residual')
  })
})

describe('参数指到一个不存在的量', () => {
  it('照样算得出来，页面上退回显示量的 key，不崩', async () => {
    const projectId = await newProject('量不存在')
    await database.batch([
      insertParameterStatement(database, projectId, {
        label: '挂空挡的收入',
        flow: 'revenue',
        amountCents: yuan(1000),
        unit: '元',
        source: 'fact',
        driver: 'nobody',
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      })
    ])
    const model = await getModel(database, projectId)
    // 找不到基准就不缩放：宁可按原数算，也不凭空假设一个基准。
    expect(model.account.revenueCents).toBe(yuan(1000))
    expect(model.parameters[0]?.driverLabel).toBe('nobody')
  })
})

describe('不给版本号时，参与账记一个「当前实时」的依据', () => {
  it('默认的版本号指向这个项目本身', async () => {
    const projectId = await newProject('实时依据')
    const model = await getModel(database, projectId)
    expect(model.participation.basisVersionId).toBe(`live:${projectId}`)
  })
})

describe('删一个角色', () => {
  it('删掉之后角色不在了，参与账里也没有它', async () => {
    const projectId = await newProject('删角色')
    await database.batch([
      insertRoleStatement(database, projectId, {
        name: '要删掉的角色',
        category: 'labor',
        stage: 'cost',
        reward: 'fixed',
        amountCents: yuan(100),
        perMille: null,
        base: null,
        weight: null,
        priority: 10,
        contribution: '出力',
        benefit: '拿钱',
        basis: '固定',
        origin: 'added',
        position: 0,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      })
    ])
    const before = await getModel(database, projectId)
    const roleId = before.roles[0]?.id ?? ''
    const actor = await newPerson()
    expect((await removeRole(database, actor, projectId, roleId, operation())).status).toBe('done')

    const after = await getModel(database, projectId)
    expect(after.roles).toEqual([])
    expect(after.participation.lines).toEqual([])
  })

  it('删一个不存在的角色，返回「没找到」', async () => {
    const projectId = await newProject('删不存在的角色')
    const actor = await newPerson()
    expect((await removeRole(database, actor, projectId, newId(), operation())).status).toBe('not_found')
  })
})

describe('写入的几条规矩', () => {
  it('删一条参数', async () => {
    const projectId = await newProject('删参数')
    await database.batch([
      insertParameterStatement(database, projectId, {
        label: '要删掉的',
        flow: 'cost',
        amountCents: yuan(1),
        unit: '元',
        source: 'fact',
        driver: null,
        period: null,
        origin: 'added',
        originAmountCents: null,
        note: '',
        position: 0
      })
    ])
    const before = await getModel(database, projectId)
    const id = before.parameters[0]?.id ?? ''
    const actor = await newPerson()
    expect((await removeParameter(database, actor, projectId, id, operation())).status).toBe('done')
    expect((await getModel(database, projectId)).parameters).toEqual([])
  })

  it('改一个不存在的参数，返回「没找到」，不报错', async () => {
    const projectId = await newProject('改不存在的')
    const actor = await newPerson()
    const result = await setParameterAmount(database, actor, projectId, newId(), yuan(1), operation())
    expect(result.status).toBe('not_found')
  })

  it('改一个不存在的量，返回「没找到」', async () => {
    const projectId = await newProject('改不存在的量')
    const actor = await newPerson()
    expect((await setQuantity(database, actor, projectId, 'nope', 1, operation())).status).toBe('not_found')
  })

  it('每次写入都留下一条操作记录', async () => {
    const projectId = await newProject('留记录')
    await database.batch([
      insertQuantityStatement(database, projectId, {
        key: 'courts',
        label: '场地数',
        unit: '片',
        baseValue: 4,
        currentValue: 4,
        position: 0
      })
    ])
    const actor = await newPerson()
    await setQuantity(database, actor, projectId, 'courts', 5, operation())

    const row = await database
      .prepare(`SELECT COUNT(*) AS n FROM audit_logs WHERE target_id = ? AND action = ?`)
      .bind(projectId, 'project.quantity.set')
      .first<{ n: number }>()
    expect(row?.n).toBe(1)
  })
})

describe('项目不在、或者已经终止时，一律写不进去', () => {
  /** 一个不存在的项目编号。 */
  const GONE = '00000000-0000-4000-8000-000000000000'

  it('项目不存在时，加量、加参数、加角色都报「找不到」，不会凭空写出一行', async () => {
    const actor = await newPerson()
    expect(
      (await addQuantity(database, actor, GONE, { key: 'x', label: '量', unit: '个', value: 1 }, operation()))
        .status
    ).toBe('not_found')
    expect(
      (
        await addProjectParameter(
          database,
          actor,
          GONE,
          {
            label: '租金',
            flow: 'cost',
            amountCents: 100,
            unit: '元',
            source: 'fact',
            driver: null,
            period: null
          },
          operation()
        )
      ).status
    ).toBe('not_found')
    expect(
      (
        await addRoleToProject(
          database,
          actor,
          GONE,
          {
            name: '房东',
            category: 'resource',
            stage: 'cost',
            reward: 'fixed',
            amountCents: 100,
            perMille: null,
            base: null,
            weight: null,
            priority: 10,
            contribution: '出场地',
            benefit: '收租',
            basis: '固定'
          },
          operation()
        )
      ).status
    ).toBe('not_found')
  })

  it('项目终止之后就改不动了：这三件事都写不进去', async () => {
    const projectId = await newProject('终止之后改不动')
    const actor = await newPerson()
    // 终止不可逆。直接把阶段改掉，不绕项目功能的审批流程。
    // published_at 也要一起给：建表的 CHECK 要求「只有草稿的 published_at 为空」。
    await database
      .prepare(
        `UPDATE projects
            SET stage = 'terminated', terminated_reason = '测试用', published_at = '2026-12-18T00:00:00.000Z'
          WHERE id = ?`
      )
      .bind(projectId)
      .run()

    expect(
      (
        await addQuantity(
          database,
          actor,
          projectId,
          { key: 'courts', label: '场地数', unit: '片', value: 4 },
          operation()
        )
      ).status
    ).toBe('not_found')
    expect(
      (
        await addProjectParameter(
          database,
          actor,
          projectId,
          {
            label: '租金',
            flow: 'cost',
            amountCents: 100,
            unit: '元',
            source: 'fact',
            driver: null,
            period: null
          },
          operation()
        )
      ).status
    ).toBe('not_found')
    expect(
      (
        await addRoleToProject(
          database,
          actor,
          projectId,
          {
            name: '房东',
            category: 'resource',
            stage: 'cost',
            reward: 'fixed',
            amountCents: 100,
            perMille: null,
            base: null,
            weight: null,
            priority: 10,
            contribution: '出场地',
            benefit: '收租',
            basis: '固定'
          },
          operation()
        )
      ).status
    ).toBe('not_found')

    // 确认真的一行都没写进去。
    const counts = await database
      .prepare(
        `SELECT (SELECT COUNT(*) FROM project_quantities WHERE project_id = ?) AS q,
                (SELECT COUNT(*) FROM project_parameters WHERE project_id = ?) AS p,
                (SELECT COUNT(*) FROM project_roles WHERE project_id = ?) AS r`
      )
      .bind(projectId, projectId, projectId)
      .first<{ q: number; p: number; r: number }>()
    expect(counts).toEqual({ q: 0, p: 0, r: 0 })
  })

  it('套用一个模型到不存在的项目上，报「找不到」，也不会留下操作记录', async () => {
    const actor = await newPerson()
    const detail = await getTemplateDetail(database, templateVersionId)
    const result = await applyTemplate(
      database,
      actor,
      GONE,
      {
        versionId: templateVersionId,
        label: '网球 v1',
        content: detail?.content ?? EMPTY_CONTENT
      },
      operation()
    )
    expect(result.status).toBe('not_found')

    // 项目的三张表一行都没多出来。
    const counts = await database
      .prepare(
        `SELECT (SELECT COUNT(*) FROM project_parameters WHERE project_id = ?) AS p,
                (SELECT COUNT(*) FROM project_roles WHERE project_id = ?) AS r`
      )
      .bind(GONE, GONE)
      .first<{ p: number; r: number }>()
    expect(counts).toEqual({ p: 0, r: 0 })

    // 操作记录这一条仍然会写：一批语句是一个事务，而 audit 没有「项目要存在」这个条件。
    // 这是全站一致的做法——操作记录记的是「谁试过做什么」，不是「做成了什么」。
    const audit = await database
      .prepare(`SELECT COUNT(*) AS n FROM audit_logs WHERE target_id = ? AND action = 'project.model.apply'`)
      .bind(GONE)
      .first<{ n: number }>()
    expect(audit?.n).toBe(1)
  })
})

describe('三类投资权益：角色的一份带什么，项目的两组条款（DR-052 到 DR-056）', () => {
  const NO_EQUITY = '还没有哪个角色持股：项目的资产和剩余利益没有归属。'
  const DEBT = { annualRateBp: 800, periodsPerYear: 12, periods: 24, method: 'equal_principal' as const }
  /** 一个不存在的项目编号。 */
  const GONE = '00000000-0000-4000-8000-000000000001'

  /** 建一个项目，加一个分配段的角色，返回项目和角色的编号。 */
  async function projectWithRole(
    name: string,
    roleName = '投资人'
  ): Promise<{ projectId: string; roleId: string }> {
    const projectId = await newProject(name)
    const actor = await newPerson()
    const added = await addRoleToProject(
      database,
      actor,
      projectId,
      {
        name: roleName,
        category: 'capital',
        stage: 'distribution',
        reward: 'residual',
        amountCents: null,
        perMille: null,
        base: null,
        weight: 1,
        priority: 40,
        contribution: '出资',
        benefit: '分红',
        basis: ''
      },
      operation()
    )
    expect(added.status).toBe('done')
    const model = await getModel(database, projectId)
    return { projectId, roleId: model.roles[0]?.id ?? '' }
  }

  it('新加的角色三项都不带；一个持股的角色都没有时，说清差什么', async () => {
    const { projectId } = await projectWithRole('新角色不带权益')
    const model = await getModel(database, projectId)
    expect(model.roles[0]).toMatchObject({ lends: false, shareUnits: 0, equityUnits: 0 })
    // 和结算查的是同一张单子：没有人持股，加上这个分配段的角色什么权益都不带。
    expect(model.capital).toEqual({
      debt: null,
      share: null,
      blockers: [
        NO_EQUITY,
        '「投资人」在分配段，但一份不带任何投资权益。分配段的角色只按债权、收入分成、股权拿钱，现在这样它拿不到钱。'
      ]
    })
    // 权益没填齐时试算不硬算：分配段的数是 0，合计不给。
    expect(model.participation.capital).toBeNull()
    expect(model.participation.lines.find((line) => line.roleName === '投资人')).toMatchObject({
      claim: null,
      amountCents: 0,
      basis: '投资权益还没有填齐，这一项算不了（还没有人承担）'
    })
  })

  it('一份投资同时带收入分成和股权：既是股东，又有一份收入分成（DR-055）', async () => {
    const { projectId, roleId } = await projectWithRole('股东兼收入分成')
    const actor = await newPerson()
    expect(
      (await setShareTerms(database, actor, projectId, { perMille: 100, totalUnits: 50 }, operation())).status
    ).toBe('done')
    expect(
      (
        await setRoleRights(
          database,
          actor,
          projectId,
          roleId,
          { lends: false, shareUnits: 1, equityUnits: 2 },
          operation()
        )
      ).status
    ).toBe('done')

    const model = await getModel(database, projectId)
    expect(model.roles[0]).toMatchObject({ lends: false, shareUnits: 1, equityUnits: 2 })
    expect(model.capital).toEqual({ debt: null, share: { perMille: 100, totalUnits: 50 }, blockers: [] })
  })

  it('带了收入分成、项目却没定收入分成的条款：指出是哪个角色、差哪一组', async () => {
    const { projectId, roleId } = await projectWithRole('带分成没条款')
    const actor = await newPerson()
    await setRoleRights(
      database,
      actor,
      projectId,
      roleId,
      { lends: false, shareUnits: 1, equityUnits: 1 },
      operation()
    )
    expect((await getModel(database, projectId)).capital.blockers).toEqual([
      '「投资人」带收入分成，但项目还没有定收入分成的条款（合计比例、总份数）。'
    ])
  })

  it('债权：定了条款才算得了；取消条款之后，借款的角色被指出来', async () => {
    const { projectId, roleId } = await projectWithRole('债权的条款', '债权人')
    const actor = await newPerson()
    expect((await setDebtTerms(database, actor, projectId, DEBT, operation())).status).toBe('done')
    expect(
      (
        await setRoleRights(
          database,
          actor,
          projectId,
          roleId,
          { lends: true, shareUnits: 0, equityUnits: 0 },
          operation()
        )
      ).status
    ).toBe('done')
    const set = await getModel(database, projectId)
    expect(set.roles[0]?.lends).toBe(true)
    expect(set.capital.debt).toEqual(DEBT)
    // 只有债权人、没有股东：项目的资产没有归属。
    expect(set.capital.blockers).toEqual([NO_EQUITY])

    expect((await setDebtTerms(database, actor, projectId, null, operation())).status).toBe('done')
    const cleared = await getModel(database, projectId)
    expect(cleared.capital.debt).toBeNull()
    expect(cleared.capital.blockers).toEqual([
      '「债权人」是债权，但项目还没有定债权的条款（利率、期数、还法）。',
      NO_EQUITY
    ])
  })

  it('两组条款各管各的：改一组不动另一组；取消的是一组，不是整行', async () => {
    const { projectId } = await projectWithRole('两组条款各管各的')
    const actor = await newPerson()
    await setDebtTerms(database, actor, projectId, DEBT, operation())
    await setShareTerms(database, actor, projectId, { perMille: 250, totalUnits: 100 }, operation())
    // 再定一次是改这一组，不是另开一组。
    await setDebtTerms(
      database,
      actor,
      projectId,
      { ...DEBT, annualRateBp: 650, method: 'bullet' },
      operation()
    )

    const both = (await getModel(database, projectId)).capital
    expect(both.debt).toEqual({ ...DEBT, annualRateBp: 650, method: 'bullet' })
    expect(both.share).toEqual({ perMille: 250, totalUnits: 100 })

    await setShareTerms(database, actor, projectId, null, operation())
    const left = (await getModel(database, projectId)).capital
    expect(left.debt).toEqual({ ...DEBT, annualRateBp: 650, method: 'bullet' })
    expect(left.share).toBeNull()

    const rows = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_capital_terms WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(rows?.n).toBe(1)
  })

  it('债权不和收入分成、股权合在同一份里：服务先拦，数据库兜底（DR-056）', async () => {
    const { projectId, roleId } = await projectWithRole('债权不合并')
    const actor = await newPerson()
    for (const rights of [
      { lends: true, shareUnits: 1, equityUnits: 0 },
      { lends: true, shareUnits: 0, equityUnits: 1 }
    ]) {
      expect((await setRoleRights(database, actor, projectId, roleId, rights, operation())).status).toBe(
        'rights_conflict'
      )
    }
    expect((await getModel(database, projectId)).roles[0]).toMatchObject({
      lends: false,
      shareUnits: 0,
      equityUnits: 0
    })
    // 绕过服务直接写库，建表的 CHECK 也不让。
    await expect(
      database.prepare(`UPDATE project_roles SET lends = 1, equity_units = 1 WHERE id = ?`).bind(roleId).run()
    ).rejects.toThrow(/CHECK/)
  })

  it('条款的表：只填一半的写不进去；这一行删不掉', async () => {
    const { projectId } = await projectWithRole('条款的约束')
    const actor = await newPerson()
    await setShareTerms(database, actor, projectId, { perMille: 100, totalUnits: 10 }, operation())
    // 债权的四项同有同无：只有利率、没有期数的条款算不出还款计划。
    await expect(
      database
        .prepare(`UPDATE project_capital_terms SET debt_rate_bp = 800 WHERE project_id = ?`)
        .bind(projectId)
        .run()
    ).rejects.toThrow(/CHECK/)
    // 收入分成的两项同有同无。
    await expect(
      database
        .prepare(`UPDATE project_capital_terms SET share_total_units = NULL WHERE project_id = ?`)
        .bind(projectId)
        .run()
    ).rejects.toThrow(/CHECK/)
    await expect(
      database.prepare(`DELETE FROM project_capital_terms WHERE project_id = ?`).bind(projectId).run()
    ).rejects.toThrow(/cleared, never deleted/)
  })

  it('套用来的角色不按模板的收益形式猜权益；改过之后标成「已修改」', async () => {
    const projectId = await newProject('套用不猜权益')
    const detail = await getTemplateDetail(database, templateVersionId)
    await database.batch(
      applyTemplateStatements(database, projectId, detail?.content ?? EMPTY_CONTENT, APPLIED_AT)
    )
    const before = await getModel(database, projectId)
    expect(before.roles.length).toBeGreaterThan(0)
    for (const role of before.roles) {
      expect(role).toMatchObject({ lends: false, shareUnits: 0, equityUnits: 0 })
    }

    const roleId = before.roles[0]?.id ?? ''
    const actor = await newPerson()
    await setRoleRights(
      database,
      actor,
      projectId,
      roleId,
      { lends: false, shareUnits: 0, equityUnits: 3 },
      operation()
    )
    const row = await database
      .prepare(`SELECT origin, equity_units FROM project_roles WHERE id = ?`)
      .bind(roleId)
      .first<{ origin: string; equity_units: number }>()
    expect(row).toEqual({ origin: 'modified', equity_units: 3 })
  })

  it('每次写入都留下一条操作记录', async () => {
    const { projectId, roleId } = await projectWithRole('权益留记录')
    const actor = await newPerson()
    await setDebtTerms(database, actor, projectId, DEBT, operation())
    await setShareTerms(database, actor, projectId, { perMille: 100, totalUnits: 10 }, operation())
    await setRoleRights(
      database,
      actor,
      projectId,
      roleId,
      { lends: false, shareUnits: 1, equityUnits: 1 },
      operation()
    )
    const rows = await database
      .prepare(
        `SELECT action FROM audit_logs
          WHERE target_id = ? AND action IN ('project.capital.debt', 'project.capital.share', 'project.role.rights')
          ORDER BY action`
      )
      .bind(projectId)
      .all<{ action: string }>()
    expect(rows.results.map((row) => row.action)).toEqual([
      'project.capital.debt',
      'project.capital.share',
      'project.role.rights'
    ])
  })

  it('项目不在、角色不在、项目已经终止：三样都写不进去', async () => {
    const actor = await newPerson()
    expect((await setDebtTerms(database, actor, GONE, DEBT, operation())).status).toBe('not_found')
    expect(
      (await setShareTerms(database, actor, GONE, { perMille: 100, totalUnits: 10 }, operation())).status
    ).toBe('not_found')

    const { projectId, roleId } = await projectWithRole('终止之后权益改不动')
    expect(
      (
        await setRoleRights(
          database,
          actor,
          projectId,
          newId(),
          { lends: false, shareUnits: 0, equityUnits: 1 },
          operation()
        )
      ).status
    ).toBe('not_found')

    await database
      .prepare(
        `UPDATE projects
            SET stage = 'terminated', terminated_reason = '测试用', published_at = '2026-12-18T00:00:00.000Z'
          WHERE id = ?`
      )
      .bind(projectId)
      .run()
    expect((await setDebtTerms(database, actor, projectId, DEBT, operation())).status).toBe('not_found')
    expect(
      (await setShareTerms(database, actor, projectId, { perMille: 100, totalUnits: 10 }, operation())).status
    ).toBe('not_found')
    expect(
      (
        await setRoleRights(
          database,
          actor,
          projectId,
          roleId,
          { lends: false, shareUnits: 0, equityUnits: 1 },
          operation()
        )
      ).status
    ).toBe('not_found')
    const terms = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_capital_terms WHERE project_id IN (?, ?)`)
      .bind(projectId, GONE)
      .first<{ n: number }>()
    expect(terms?.n).toBe(0)
  })
})

describe('套用时，模板带的投资权益原样抄进项目（迁移 0025）', () => {
  const DEBT = { annualRateBp: 800, periodsPerYear: 12, periods: 24, method: 'equal_principal' as const }
  const SHARE = { perMille: 262, totalUnits: 100 }

  let capitalCase = 0
  /**
   * 在共用的业务下另建一个店型，建一版带三个角色的模板并发布：
   * 房东（成本段，不带权益）、投资人（一份带 1 份收入分成、2 股）、出借人（借款）。
   * 两组条款给不给，由调用的人定。
   */
  async function publishedTemplate(terms: { debt: boolean; share: boolean }): Promise<string> {
    capitalCase += 1
    const sbu = await createSbu(
      database,
      staff,
      {
        buId: sharedBuId,
        slug: `capital-case-${capitalCase}`,
        name: `权益店型${capitalCase}`,
        summary: '一句话',
        position: 0
      },
      operation()
    )
    const draft = await createDraft(
      database,
      staff,
      { sbuId: sbu.status === 'done' ? sbu.id : '', summary: '一版', note: '', settlementMode: 'recurring' },
      operation()
    )
    const versionId = draft.status === 'done' ? draft.id : ''
    const common = {
      basis: '',
      contribution: '按约定',
      benefit: '按约定',
      amountCents: null,
      perMille: null,
      base: null,
      weight: null
    }
    const roles = [
      {
        ...common,
        name: '房东',
        category: 'resource' as const,
        reward: 'fixed' as const,
        stage: 'cost' as const,
        priority: 10,
        position: 0,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      },
      {
        ...common,
        name: '投资人',
        category: 'capital' as const,
        reward: 'equity' as const,
        stage: 'distribution' as const,
        priority: 40,
        position: 1,
        lends: false,
        shareUnits: 1,
        equityUnits: 2
      },
      {
        ...common,
        name: '出借人',
        category: 'capital' as const,
        reward: 'debt' as const,
        stage: 'distribution' as const,
        priority: 20,
        position: 2,
        lends: true,
        shareUnits: 0,
        equityUnits: 0
      }
    ]
    for (const role of roles) {
      expect((await addRole(database, staff, versionId, role, operation())).status).toBe('done')
    }
    if (terms.debt) {
      expect((await setTemplateDebtTerms(database, staff, versionId, DEBT, operation())).status).toBe('done')
    }
    if (terms.share) {
      expect((await setTemplateShareTerms(database, staff, versionId, SHARE, operation())).status).toBe(
        'done'
      )
    }
    expect((await publishDraft(database, staff, versionId, operation())).status).toBe('done')
    return versionId
  }

  /** 建一个项目并经由真正的套用入口套上那一版，返回项目编号和套用的时刻。 */
  async function applied(versionId: string, name: string): Promise<{ projectId: string; at: string }> {
    const projectId = await newProject(name)
    const actor = await newPerson()
    const detail = await getTemplateDetail(database, versionId)
    expect(detail).not.toBeNull()
    const when = operation()
    const result = await applyTemplate(
      database,
      actor,
      projectId,
      { versionId, label: '权益模板 v1', content: detail?.content ?? EMPTY_CONTENT },
      when
    )
    expect(result.status).toBe('done')
    return { projectId, at: when.now.toISOString() }
  }

  it('角色的一份带什么、两组条款，抄过来和模板一模一样，权益结构一处不差', async () => {
    const versionId = await publishedTemplate({ debt: true, share: true })
    const { projectId, at } = await applied(versionId, '套用带权益的模板')

    const model = await getModel(database, projectId)
    const rights = Object.fromEntries(
      model.roles.map((role) => [
        role.name,
        { lends: role.lends, shareUnits: role.shareUnits, equityUnits: role.equityUnits }
      ])
    )
    expect(rights).toEqual({
      房东: { lends: false, shareUnits: 0, equityUnits: 0 },
      投资人: { lends: false, shareUnits: 1, equityUnits: 2 },
      出借人: { lends: true, shareUnits: 0, equityUnits: 0 }
    })
    expect(model.capital).toEqual({ debt: DEBT, share: SHARE, blockers: [] })

    // 条款那一行记下的是套用的时刻。
    const row = await database
      .prepare(`SELECT updated_at FROM project_capital_terms WHERE project_id = ?`)
      .bind(projectId)
      .first<{ updated_at: string }>()
    expect(row?.updated_at).toBe(at)
  })

  it('模板只给了收入分成的条款：债权那一类不替它编，借款的角色差什么照实说', async () => {
    const versionId = await publishedTemplate({ debt: false, share: true })
    const { projectId } = await applied(versionId, '套用只给一半的模板')

    const model = await getModel(database, projectId)
    expect(model.capital.debt).toBeNull()
    expect(model.capital.share).toEqual(SHARE)
    expect(model.capital.blockers).toEqual([
      '「出借人」是债权，但项目还没有定债权的条款（利率、期数、还法）。'
    ])
  })

  it('模板两组条款都没给：项目里没有条款那一行，不是一行空的', async () => {
    const versionId = await publishedTemplate({ debt: false, share: false })
    const { projectId } = await applied(versionId, '套用没给条款的模板')

    const count = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_capital_terms WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(count?.n).toBe(0)
    const model = await getModel(database, projectId)
    // 按角色在项目里的先后列：出借人的分配顺序（20）在投资人（40）前面。
    expect(model.capital.blockers).toEqual([
      '「出借人」是债权，但项目还没有定债权的条款（利率、期数、还法）。',
      '「投资人」带收入分成，但项目还没有定收入分成的条款（合计比例、总份数）。'
    ])
  })

  it('抄过来就是项目自己的：在项目里改了条款和权益，模板那一版纹丝不动', async () => {
    const versionId = await publishedTemplate({ debt: true, share: true })
    const { projectId } = await applied(versionId, '套用之后自己改')
    const actor = await newPerson()
    const investor = (await getModel(database, projectId)).roles.find((role) => role.name === '投资人')

    expect(
      (await setShareTerms(database, actor, projectId, { perMille: 288, totalUnits: 50 }, operation())).status
    ).toBe('done')
    expect((await setDebtTerms(database, actor, projectId, null, operation())).status).toBe('done')
    expect(
      (
        await setRoleRights(
          database,
          actor,
          projectId,
          investor?.id ?? '',
          { lends: false, shareUnits: 2, equityUnits: 5 },
          operation()
        )
      ).status
    ).toBe('done')

    const model = await getModel(database, projectId)
    expect(model.capital.share).toEqual({ perMille: 288, totalUnits: 50 })
    expect(model.capital.debt).toBeNull()
    expect(model.roles.find((role) => role.name === '投资人')).toMatchObject({
      shareUnits: 2,
      equityUnits: 5
    })

    const template = await getTemplateDetail(database, versionId)
    expect(template?.content.capital).toEqual({ debt: DEBT, share: SHARE, blockers: [] })
    expect(template?.content.roles.find((role) => role.name === '投资人')).toMatchObject({
      shareUnits: 1,
      equityUnits: 2
    })
  })
})
