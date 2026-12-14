/**
 * 项目模型的业务流程：量、参数、角色，以及 apply 一个模板。
 *
 * 负责：把模板抄一份进项目；维护项目自己的量、参数、角色；把算好的两本账整理成页面要的内容。
 * 不负责：算账本身（见 src/domain/model、src/domain/terms）；数据库语句（见 repo.ts）。
 *
 * 这一块的核心是一句话：**apply 是复制，不是引用**（docs/PRE-SETTING.md 第 1.2 节）。
 * 抄完之后两边各走各的：SBU 改版不动已有项目，项目改参数也不会回头改 SBU。
 */
import { calculateAccount } from '../../domain/model'
import type { Account, AccountParameter, ParameterFlow, Quantities } from '../../domain/model'
import { calculateParticipation } from '../../domain/terms'
import type {
  Participation,
  Participation_Account,
  RewardKind,
  RoleTerms,
  SettlementStage
} from '../../domain/terms'
import { newId } from '../../platform/crypto'
import { auditStatement } from '../../platform/repo'
import type { Operation } from '../../platform/operation'
import type { Viewer } from '../../platform/viewer'
import type { ParameterView, RoleView } from '../library'
import { projectEventStatement } from '../projects'
import {
  deleteParameterStatement,
  deleteRoleStatement,
  insertParameterStatement,
  insertQuantityStatement,
  insertRoleStatement,
  listParameters,
  listQuantities,
  listRoles,
  updateParameterAmountStatement,
  updateQuantityValueStatement
} from './repo'
import type { ParameterRow, QuantityRow, RoleBaseValue, RoleCategoryValue, RoleRow } from './repo'

/** 一次写入的结果。 */
export type ModelWriteResult = { status: 'done' } | { status: 'not_found' } | { status: 'not_allowed' }

/** 页面上的一个量。 */
export type QuantityView = {
  key: string
  label: string
  unit: string
  baseValue: number
  currentValue: number
  /** 现在的规模相对基准是不是动过。动过的在页面上标出来。 */
  changed: boolean
}

/** 页面上的一条参数。 */
export type ParameterItemView = {
  id: string
  label: string
  flow: ParameterFlow
  flowLabel: string
  amountCents: number
  unit: string
  source: string
  /** 标着「待补」的不当作零（R10）。 */
  pending: boolean
  driver: string | null
  driverLabel: string | null
  period: number | null
  origin: string
  /** 抄过来时的原值。显示「标准假设 → 本案」用。没改过或自建的为 null。 */
  originAmountCents: number | null
}

/** 页面上的一个角色。条款挂在角色上，不挂在人身上（R1）。 */
export type RoleItemView = {
  id: string
  name: string
  category: RoleCategoryValue
  stage: SettlementStage
  stageLabel: string
  reward: RewardKind
  amountCents: number | null
  perMille: number | null
  base: RoleBaseValue | null
  weight: number | null
  priority: number
  contribution: string
  benefit: string
  basis: string
}

/** 项目页·生意要显示的全部内容。 */
export type ModelView = {
  quantities: QuantityView[]
  parameters: ParameterItemView[]
  roles: RoleItemView[]
  /** 经营账：这门生意本身赚不赚钱。 */
  account: Account
  /** 参与账：各方分多少。引用上面那份经营账（R4）。 */
  participation: Participation_Account
  /** 有没有标着「待补」的参数。有的话页面上要提醒。 */
  hasPending: boolean
}

const FLOW_LABELS: Record<ParameterFlow, string> = {
  revenue: '收入',
  cost: '成本',
  investment: '一次性投入',
  info: '备注'
}

const STAGE_LABELS: Record<SettlementStage, string> = {
  cost: '成本段',
  distribution: '分配段'
}

/** 把量的行整理成「量的 key → 取值」，交给引擎。 */
function quantitiesOf(rows: QuantityRow[], pick: (row: QuantityRow) => number): Quantities {
  const result: Record<string, number> = {}
  for (const row of rows) {
    result[row.key] = pick(row)
  }
  return result
}

/** 把参数的行整理成引擎要的形状。 */
function toAccountParameter(row: ParameterRow): AccountParameter {
  return {
    id: row.id,
    label: row.label,
    flow: row.flow,
    amountCents: row.amount_cents,
    driver: row.driver,
    source: row.source === 'todo' ? 'todo' : undefined,
    period: row.period ?? undefined
  }
}

/** 把角色的行整理成引擎要的形状。 */
function toRoleTerms(row: RoleRow): RoleTerms {
  return {
    id: row.id,
    name: row.name,
    stage: row.stage,
    reward: row.reward,
    amountCents: row.amount_cents ?? undefined,
    perMille: row.per_mille ?? undefined,
    base: row.base ?? undefined,
    weight: row.weight ?? undefined,
    priority: row.priority
  }
}

/**
 * 取项目页·生意要显示的全部内容：两本账一起算好。
 *
 * 顺序是规定死的（核心规则 R4）：先算经营账，再拿它算参与账。
 *
 * **「谁承担了哪个角色」由调用方传进来，这一层自己不去读。**
 * 本来这里直接调 roles 功能取参与，但那样依赖是反的：
 * R4 说参与账依赖经营账，不是经营账依赖参与。方向一反，
 * 「各方」那一页要读条款时就会绕成一个环（model → roles → model）。
 * 所以参与从外面传进来：不传就是「条款已定、人还没到」，照样算得出账。
 *
 * @param projectId 项目编号
 * @param options.versionId 这份经营账的版本号，参与账要引用它
 * @param options.participations 谁承担了哪个角色。不传表示还没有人承担
 */
export async function getModel(
  database: D1Database,
  projectId: string,
  options: {
    versionId?: string
    periodCount?: number
    participations?: readonly Participation[]
  } = {}
): Promise<ModelView> {
  const [quantityRows, parameterRows, roleRows] = await Promise.all([
    listQuantities(database, projectId),
    listParameters(database, projectId),
    listRoles(database, projectId)
  ])

  const account = calculateAccount({
    parameters: parameterRows.map(toAccountParameter),
    quantities: quantitiesOf(quantityRows, (row) => row.current_value),
    baseQuantities: quantitiesOf(quantityRows, (row) => row.base_value),
    periodCount: options.periodCount
  })

  const participation = calculateParticipation({
    basis: {
      versionId: options.versionId ?? `live:${projectId}`,
      revenueCents: account.revenueCents,
      profitCents: account.profitCents,
      distributableCents: account.distributableCents
    },
    roles: roleRows.map(toRoleTerms),
    // 一个主体兼几个角色就有几条，各自分开算（R3）；
    // 同一个角色由几方分担时按份数线性换算（R2）。
    participations: options.participations ?? []
  })

  const labelOf = (key: string | null): string | null =>
    key === null ? null : (quantityRows.find((row) => row.key === key)?.label ?? key)

  return {
    quantities: quantityRows.map((row) => ({
      key: row.key,
      label: row.label,
      unit: row.unit,
      baseValue: row.base_value,
      currentValue: row.current_value,
      changed: row.current_value !== row.base_value
    })),
    parameters: parameterRows.map((row) => ({
      id: row.id,
      label: row.label,
      flow: row.flow,
      flowLabel: FLOW_LABELS[row.flow],
      amountCents: row.amount_cents,
      unit: row.unit,
      source: row.source,
      pending: row.source === 'todo',
      driver: row.driver,
      driverLabel: labelOf(row.driver),
      period: row.period,
      origin: row.origin,
      originAmountCents: row.origin_amount_cents
    })),
    roles: roleRows.map((row) => {
      return {
        id: row.id,
        name: row.name,
        category: row.category,
        stage: row.stage,
        stageLabel: STAGE_LABELS[row.stage],
        reward: row.reward,
        amountCents: row.amount_cents,
        perMille: row.per_mille,
        base: row.base,
        weight: row.weight,
        priority: row.priority,
        contribution: row.contribution,
        benefit: row.benefit,
        basis: row.basis
      }
    }),
    account,
    participation,
    hasPending: parameterRows.some((row) => row.source === 'todo')
  }
}

/** apply 一个模板版本时，把那一版的内容整理成要抄进项目的东西。 */
export type TemplateContent = {
  parameters: readonly ParameterView[]
  roles: readonly RoleView[]
}

/**
 * 把一个模板版本抄一份进项目：**apply 即复制**。
 *
 * 抄完之后两边各走各的。模板改版不影响这个项目（R5），项目改参数也不会回头改模板。
 * 每一条都标上 origin='inherited'，之后改过的会变成 'modified'，
 * 这样页面上能显示「标准假设 → 本案」改了哪几项（R10）。
 *
 * 量不在模板里（模板的 driver 是旧的固定枚举），所以由调用方另外给。
 * 这是刻意的：量属于项目，不属于模板。
 *
 * @returns 要放进同一批提交的语句。一条都没有时返回空数组
 */
export function applyTemplateStatements(
  database: D1Database,
  projectId: string,
  content: TemplateContent,
  quantities: readonly { key: string; label: string; unit: string; value: number }[]
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = []

  quantities.forEach((quantity, index) => {
    statements.push(
      insertQuantityStatement(database, projectId, {
        key: quantity.key,
        label: quantity.label,
        unit: quantity.unit,
        baseValue: quantity.value,
        currentValue: quantity.value,
        position: index
      })
    )
  })

  content.parameters.forEach((parameter, index) => {
    // 模板的参数只标了来源和旧的 driver，没标它在账上是收入还是成本。
    // 抄过来时一律先当成本：宁可让人改一下，也不要凭空把一笔钱算成收入。
    const amountCents = parameter.amountCents ?? 0
    statements.push(
      insertParameterStatement(database, projectId, {
        label: parameter.label,
        flow: 'cost',
        amountCents,
        unit: parameter.unit,
        source: parameter.source,
        driver: parameter.driver === 'none' ? null : parameter.driver,
        period: null,
        origin: 'inherited',
        originAmountCents: amountCents,
        note: '',
        position: index
      })
    )
  })

  content.roles.forEach((role, index) => {
    // 模板的四种收益形式映射到引擎的三种：
    // 固定报酬和债权都是先拿走一个确定的数；收入分成按基数；股权分剩下的。
    const reward: RewardKind =
      role.reward === 'fixed' || role.reward === 'debt'
        ? 'fixed'
        : role.reward === 'revenue_share'
          ? 'share_of_base'
          : 'residual'
    statements.push(
      insertRoleStatement(database, projectId, {
        name: role.name,
        category: role.category,
        stage: role.stage,
        reward,
        // 模板只写了口径（basis 那句话），没有具体的数：抄过来之后由发起方填。
        amountCents: reward === 'fixed' ? 0 : null,
        perMille: reward === 'share_of_base' ? 0 : null,
        base: reward === 'share_of_base' ? 'revenue' : null,
        weight: reward === 'residual' ? 1 : null,
        priority: role.priority,
        contribution: role.contribution,
        benefit: role.benefit,
        basis: role.basis,
        origin: 'inherited',
        position: index
      })
    )
  })

  return statements
}

/** 改一个量现在的取值：拉参数试算。基准值不动，所以随时看得出改了多少。 */
export async function setQuantity(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  key: string,
  value: number,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    updateQuantityValueStatement(database, projectId, key, value),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.quantity.set',
      targetType: 'project',
      targetId: projectId,
      detail: { key, value },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/** 改一条参数的金额。顺带把它标成「已修改」。 */
export async function setParameterAmount(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  parameterId: string,
  amountCents: number,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    updateParameterAmountStatement(database, projectId, parameterId, amountCents),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.parameter.set',
      targetType: 'project',
      targetId: projectId,
      detail: { parameterId, amountCents },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/** 删一条参数。 */
export async function removeParameter(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  parameterId: string,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    deleteParameterStatement(database, projectId, parameterId),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.parameter.remove',
      targetType: 'project',
      targetId: projectId,
      detail: { parameterId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/** 删一个角色。 */
export async function removeRole(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  roleId: string,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    deleteRoleStatement(database, projectId, roleId),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.role.remove',
      targetType: 'project',
      targetId: projectId,
      detail: { roleId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

// ---------------------------------------------------------------- 项目页 · 生意

/**
 * 项目页·生意要显示的全部内容，连同访问者能不能改。
 *
 * 看得到和改得了是两件事：项目里的人都看得到这门生意怎么算，
 * 但只有发起方改得了（R13）。这一层在这里判完，页面不再自己判一遍。
 */
export type ProjectModelView = ModelView & {
  /** 这个项目现在依据哪一版模型。从零建的为 null。 */
  appliedTemplateId: string | null
  /** 访问者能不能改。看得到不等于改得了。 */
  editable: boolean
  /** 还没有量、没有参数、也没有角色：空项目，要显示两个口子让人选。 */
  empty: boolean
}

/**
 * 取项目页·生意的内容。看不到这个项目时返回 null，不透露它的存在。
 *
 * @param access.participations 谁承担了哪个角色。由路由从 roles 功能取好传进来——
 *   这一层不反过来调 roles，否则依赖方向和 R4 相反（见 getModel 的说明）。
 */
export async function getProjectModel(
  database: D1Database,
  projectId: string,
  access: {
    canView: boolean
    canEdit: boolean
    templateVersionId: string | null
    participations?: readonly Participation[]
  }
): Promise<ProjectModelView | null> {
  if (!access.canView) {
    return null
  }
  const model = await getModel(database, projectId, { participations: access.participations })
  return {
    ...model,
    appliedTemplateId: access.templateVersionId,
    editable: access.canEdit,
    empty: model.quantities.length === 0 && model.parameters.length === 0 && model.roles.length === 0
  }
}

/** 自己从零搭时，加一个量要填的东西。 */
export type NewQuantity = {
  key: string
  label: string
  unit: string
  value: number
}

/**
 * 自己加一个量。
 *
 * 这是「从零建一个项目」那条路的第一步：先说清楚这门生意用什么描述规模。
 * 量的名字由用户自己起——引擎不认识「场地」，也不认识「场次」（第 1.1.1 节）。
 */
export async function addQuantity(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  input: NewQuantity,
  operation: Operation
): Promise<ModelWriteResult> {
  const existing = await listQuantities(database, projectId)
  const results = await database.batch([
    insertQuantityStatement(database, projectId, {
      key: input.key,
      label: input.label,
      unit: input.unit,
      baseValue: input.value,
      currentValue: input.value,
      position: existing.length
    }),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.quantity.add',
      targetType: 'project',
      targetId: projectId,
      detail: { key: input.key, value: input.value },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/** 自己从零搭时，加一条参数要填的东西。 */
export type NewParameter = {
  label: string
  flow: ParameterFlow
  amountCents: number
  unit: string
  source: string
  /** 跟着哪个量变。为空表示不随规模变。这里存的是量的 key，不是固定枚举。 */
  driver: string | null
  period: number | null
}

/** 自己加一条参数。标成 added：不是从任何模型抄来的。 */
export async function addParameter(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  input: NewParameter,
  operation: Operation
): Promise<ModelWriteResult> {
  const existing = await listParameters(database, projectId)
  const results = await database.batch([
    insertParameterStatement(database, projectId, {
      label: input.label,
      flow: input.flow,
      amountCents: input.amountCents,
      unit: input.unit,
      source: input.source,
      driver: input.driver,
      period: input.period,
      origin: 'added',
      // 自建的没有「原值」可言：它不是从哪一版抄来的。
      originAmountCents: null,
      note: '',
      position: existing.length
    }),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.parameter.add',
      targetType: 'project',
      targetId: projectId,
      detail: { label: input.label, flow: input.flow, amountCents: input.amountCents },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/** 自己从零搭时，加一个角色要填的东西。这里不含主体：角色可以先于人存在（R1）。 */
export type NewRole = {
  name: string
  category: string
  stage: SettlementStage
  reward: RewardKind
  amountCents: number | null
  perMille: number | null
  base: string | null
  weight: number | null
  priority: number
  contribution: string
  benefit: string
  basis: string
}

/** 自己加一个角色。 */
export async function addRole(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  input: NewRole,
  operation: Operation
): Promise<ModelWriteResult> {
  const existing = await listRoles(database, projectId)
  const results = await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: input.category,
      stage: input.stage,
      reward: input.reward,
      amountCents: input.amountCents,
      perMille: input.perMille,
      base: input.base,
      weight: input.weight,
      priority: input.priority,
      contribution: input.contribution,
      benefit: input.benefit,
      basis: input.basis,
      origin: 'added',
      position: existing.length
    }),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.role.add',
      targetType: 'project',
      targetId: projectId,
      detail: { name: input.name, stage: input.stage, reward: input.reward },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/**
 * 套用一个模型：把那一版抄一份进这个项目，并留痕。
 *
 * 为什么不让路由自己 batch 那堆语句：套用是一次写入，
 * 和建项目、改参数一样要有操作记录和项目动态。路由只管网址，留痕是业务流程的事。
 *
 * 只在空项目上做。已经有内容时不覆盖：
 * 悄悄盖掉别人填了一半的参数，比报错难查得多。
 *
 * @param content 那一版的参数和角色，由调用方从生意库取好
 * @param label 那一版叫什么，写进项目动态给人看
 */
export async function applyTemplate(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  input: { versionId: string; label: string; content: TemplateContent },
  operation: Operation
): Promise<ModelWriteResult> {
  const statements = applyTemplateStatements(database, projectId, input.content, [])
  const at = operation.now.toISOString()
  const results = await database.batch([
    ...statements,
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'project.model.applied',
      actorSubjectId: viewer.acting.id,
      summary: `套用了「${input.label}」，抄了一份进这个项目`,
      at
    }),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.model.apply',
      targetType: 'project',
      targetId: projectId,
      detail: {
        versionId: input.versionId,
        parameters: input.content.parameters.length,
        roles: input.content.roles.length
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  // 项目不在、或者已经终止时，上面每一条的条件都不成立，一条都写不进去。
  return (results[statements.length]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}
