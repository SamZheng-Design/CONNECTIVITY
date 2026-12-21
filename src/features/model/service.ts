/**
 * 项目模型的业务流程：量、参数、角色，以及 apply 一个模板。
 *
 * 负责：把模板抄一份进项目并记下出处；增、改、删项目自己的量、参数、角色；
 *       记下三类投资权益（角色的一份带什么、项目的债权条款和收入分成条款）；把算好的两本账整理成页面要的内容。
 * 不负责：算账本身（见 src/domain/model、src/domain/terms）；数据库语句（见 repo.ts）。
 *
 * 这一块的核心是一句话：**apply 是复制，不是引用**（docs/PRE-SETTING.md 第 1.2 节）。
 * 抄完之后两边各走各的：SBU 改版不动已有项目，项目改参数也不会回头改 SBU。
 */
import { calculateAccount } from '../../domain/model'
import type { Account, AccountParameter, ParameterFlow, Quantities } from '../../domain/model'
import { calculateParticipation, rightsBlockers } from '../../domain/terms'
import type {
  CapitalClasses,
  DebtTerms,
  Participation,
  Participation_Account,
  RepaymentMethod,
  RewardKind,
  RoleTerms,
  SettlementStage
} from '../../domain/terms'
import { newId } from '../../platform/crypto'
import { auditStatement } from '../../platform/repo'
import type { Operation } from '../../platform/operation'
import type { Viewer } from '../../platform/viewer'
import type { ParameterView, QuantityView as TemplateQuantityView, RoleView } from '../library'
import { projectEventStatement, projectTemplateStatement } from '../projects'
import {
  deleteParameterStatement,
  deleteQuantityStatement,
  deleteRoleStatement,
  findCapitalTerms,
  insertParameterStatement,
  insertQuantityStatement,
  insertRoleStatement,
  listParameters,
  listQuantities,
  listRoles,
  setDebtTermsStatement,
  setShareTermsStatement,
  updateParameterAmountStatement,
  updateQuantityValueStatement,
  updateRoleNumberStatement,
  updateRoleRightsStatement
} from './repo'
import type {
  CapitalTermsRow,
  ParameterRow,
  QuantityRow,
  RoleBaseValue,
  RoleCategoryValue,
  RoleRow
} from './repo'

/** 一次写入的结果。 */
export type ModelWriteResult =
  | { status: 'done' }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  /** 还有参数跟着这个量变，删不掉。 */
  | { status: 'quantity_in_use' }
  /** 这个角色已经有人承担、发过邀请、开过募资或者挂在广场帖子上，删不掉。 */
  | { status: 'role_in_use' }
  /** 债权不和收入分成、股权合在同一份投资里（DR-056）。 */
  | { status: 'rights_conflict' }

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
  /**
   * 这个角色的一份带着什么投资权益（docs/PRE-SETTING.md 第 4.5 节）。
   * 三项都不带的是不参与分配的角色：场地、人工这些拿成本的。
   */
  lends: boolean
  shareUnits: number
  equityUnits: number
}

/**
 * 这个项目的三类投资权益：债权和收入分成各一组条款，以及权益结构还差什么。
 *
 * **现在只是记下来，结算还没有照它算**——结算用的仍是角色上的收益形式。
 * 切换在后面一步做（docs/WORKFLOW.md 积木记录里写着做到了哪一步）。
 */
export type CapitalView = {
  /** 债权的条款。这个项目没有债权这一类时为 null。 */
  debt: DebtTerms | null
  /** 收入分成的条款。这个项目没有这一类时为 null。 */
  share: { perMille: number; totalUnits: number } | null
  /** 权益结构还差什么，逐条说清。为空就是说得通。 */
  blockers: string[]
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
  /** 三类投资权益：条款，以及结构还差什么。 */
  capital: CapitalView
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
 * 把库里那一行整理成项目一级的两组条款。
 *
 * 债权的四项同有同无、收入分成的两项同有同无（建表的 CHECK 钉着，迁移 0024），
 * 所以各看一项是不是空就够了，另外几项必定跟它一致，不逐项再判（DR-017）。
 */
function classesOf(row: CapitalTermsRow | null): CapitalClasses {
  return {
    debt:
      row === null || row.debt_rate_bp === null
        ? null
        : {
            annualRateBp: row.debt_rate_bp,
            periodsPerYear: row.debt_periods_per_year as number,
            periods: row.debt_periods as number,
            method: row.debt_method as RepaymentMethod
          },
    share:
      row === null || row.share_per_mille === null
        ? null
        : { perMille: row.share_per_mille, totalUnits: row.share_total_units as number }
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
  const [quantityRows, parameterRows, roleRows, termsRow] = await Promise.all([
    listQuantities(database, projectId),
    listParameters(database, projectId),
    listRoles(database, projectId),
    findCapitalTerms(database, projectId)
  ])
  const classes = classesOf(termsRow)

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
        basis: row.basis,
        lends: row.lends === 1,
        shareUnits: row.share_units,
        equityUnits: row.equity_units
      }
    }),
    account,
    participation,
    capital: {
      ...classes,
      blockers: rightsBlockers(
        classes,
        roleRows.map((row) => ({
          roleId: row.id,
          roleName: row.name,
          lends: row.lends === 1,
          shareUnits: row.share_units,
          equityUnits: row.equity_units
        }))
      )
    },
    hasPending: parameterRows.some((row) => row.source === 'todo')
  }
}

/** apply 一个模板版本时，那一版里要抄进项目的东西：规模项、参数、角色。 */
export type TemplateContent = {
  quantities: readonly TemplateQuantityView[]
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
 * 抄的是三样，原样抄，不替模板做任何猜测：
 *   规模项   模板用什么描述规模，项目就用什么。参数靠标识找到自己跟着谁变，所以标识原样带过来。
 *   参数     连同它在账上算什么（收入、成本、一次性投入、备注）和发生在第几期。
 *   角色     连同模板给的默认数。模板没给的，固定金额和比例先记 0、权重先记 1，由发起方在页面上改。
 *
 * @returns 要放进同一批提交的语句。一条都没有时返回空数组
 */
export function applyTemplateStatements(
  database: D1Database,
  projectId: string,
  content: TemplateContent
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = []
  const keys = new Set(content.quantities.map((quantity) => quantity.key))

  content.quantities.forEach((quantity, index) => {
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
    // 金额之外的形式（百分比、数量、文字）在模板里只能是备注，不参与计算，所以金额记 0 不会算错账。
    const amountCents = parameter.amountCents ?? 0
    statements.push(
      insertParameterStatement(database, projectId, {
        label: parameter.label,
        flow: parameter.flow,
        amountCents,
        unit: parameter.unit,
        source: parameter.source,
        // 模板保证参数跟着的规模项就在这一版里（数据库的触发器钉着）。这里再核一遍：
        // 万一对不上，宁可不缩放，也不让它跟着一个项目里没有的量。
        driver: parameter.driver !== null && keys.has(parameter.driver) ? parameter.driver : null,
        period: parameter.period,
        origin: 'inherited',
        originAmountCents: amountCents,
        // 备注类的参数把模板里那句文字带过来，不然抄过来只剩一个名字。
        note: parameter.text ?? '',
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
        amountCents: reward === 'fixed' ? (role.amountCents ?? 0) : null,
        perMille: reward === 'share_of_base' ? (role.perMille ?? 0) : null,
        base: reward === 'share_of_base' ? (role.base ?? 'revenue') : null,
        weight: reward === 'residual' ? (role.weight ?? 1) : null,
        priority: role.priority,
        contribution: role.contribution,
        benefit: role.benefit,
        basis: role.basis,
        origin: 'inherited',
        position: index,
        // 模板现在还不带「一份带什么权益」这几项，所以抄过来都是不带，由发起方在页面上定。
        // 不按模板的收益形式猜：模板里的「收入分成」也可能是艺人按票房提成，那是成本，不是投资权益。
        lends: false,
        shareUnits: 0,
        equityUnits: 0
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

/** 一次写入是不是被外键拦住了：要删的那一行还被别的表引用着。 */
function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Error && /FOREIGN KEY constraint failed/i.test(error.message)
}

/**
 * 删一个角色。
 *
 * 已经有人承担、发过定向邀请、开过募资、或者挂在广场帖子上的角色删不掉：
 * 那些记录都指着它，数据库的外键拦着。这里把那句数据库错误换成一个说得清的结果，
 * 而不是让页面报 500。
 */
export async function removeRole(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  roleId: string,
  operation: Operation
): Promise<ModelWriteResult> {
  try {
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
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      return { status: 'role_in_use' }
    }
    throw error
  }
}

/**
 * 删一个量。还有参数跟着它变时删不掉，要先把那几条参数删掉。
 *
 * 先查一遍是为了说得清原因；删除语句自己也带着这个条件，
 * 所以先查后删之间有人加了一条跟着它变的参数，这一次照样删不掉。
 */
export async function removeQuantity(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  key: string,
  operation: Operation
): Promise<ModelWriteResult> {
  const parameters = await listParameters(database, projectId)
  if (parameters.some((parameter) => parameter.driver === key)) {
    return { status: 'quantity_in_use' }
  }
  const results = await database.batch([
    deleteQuantityStatement(database, projectId, key),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.quantity.remove',
      targetType: 'project',
      targetId: projectId,
      detail: { key },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/**
 * 改一个角色拿多少。改的是哪个数由收益形式决定：
 * 固定金额改金额（整数分），按基数分成改比例（千分数），分剩下的改权重。
 *
 * @param reward 调用方看到的这个角色的收益形式。和库里的对不上时这一次不生效
 * @param value 新的数：分、千分数或权重
 */
export async function setRoleNumber(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  roleId: string,
  reward: RewardKind,
  value: number,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    updateRoleNumberStatement(database, projectId, roleId, reward, value),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.role.set',
      targetType: 'project',
      targetId: projectId,
      detail: { roleId, reward, value },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

// ---------------------------------------------------------------- 三类投资权益

/** 一个角色的一份带着什么投资权益。 */
export type RoleRightsChange = {
  lends: boolean
  shareUnits: number
  equityUnits: number
}

/**
 * 改一个角色的一份带着什么投资权益：是不是借款、带几份收入分成、带几股。
 *
 * 债权不和另外两类合在同一份里（DR-056）：借的钱要还，买股权和分成的钱不退，
 * 各种投资方式各有各的协议。数据库的 CHECK 也拦这一条，
 * 但那样用户看到的是一句数据库错误；在这里拦住，才说得清为什么不行。
 */
export async function setRoleRights(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  roleId: string,
  rights: RoleRightsChange,
  operation: Operation
): Promise<ModelWriteResult> {
  if (rights.lends && (rights.shareUnits > 0 || rights.equityUnits > 0)) {
    return { status: 'rights_conflict' }
  }
  const results = await database.batch([
    updateRoleRightsStatement(database, projectId, roleId, rights),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.role.rights',
      targetType: 'project',
      targetId: projectId,
      detail: {
        roleId,
        lends: rights.lends,
        shareUnits: rights.shareUnits,
        equityUnits: rights.equityUnits
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/**
 * 定下项目的债权条款；给 null 就是这个项目不设债权这一类。
 *
 * 一个项目只有一组债权条款：所有债权人照同一份条款、按各自的本金算（R1、R2）。
 * 再定一次是改这一组，不是另开一组。
 */
export async function setDebtTerms(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  terms: DebtTerms | null,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    setDebtTermsStatement(database, projectId, terms, operation.now.toISOString()),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.capital.debt',
      targetType: 'project',
      targetId: projectId,
      detail: {
        set: terms !== null,
        annualRateBp: terms?.annualRateBp ?? null,
        periodsPerYear: terms?.periodsPerYear ?? null,
        periods: terms?.periods ?? null,
        method: terms?.method ?? null
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}

/**
 * 定下项目的收入分成条款；给 null 就是这个项目不设收入分成这一类。
 *
 * @param terms.perMille 全部认满时，合计分可分配收入的千分之几
 * @param terms.totalUnits 一共多少份。没认满时，只分认掉的那几份对应的比例
 */
export async function setShareTerms(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  terms: { perMille: number; totalUnits: number } | null,
  operation: Operation
): Promise<ModelWriteResult> {
  const results = await database.batch([
    setShareTermsStatement(database, projectId, terms, operation.now.toISOString()),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'project.capital.share',
      targetType: 'project',
      targetId: projectId,
      detail: {
        set: terms !== null,
        perMille: terms?.perMille ?? null,
        totalUnits: terms?.totalUnits ?? null
      },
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
      position: existing.length,
      // 新加的角色先不带投资权益。带不带、带几份，在「投资权益」那一栏里定。
      lends: false,
      shareUnits: 0,
      equityUnits: 0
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
 * 套用一个模型：把那一版抄一份进这个项目，记下出处，并留痕。
 *
 * 为什么不让路由自己 batch 那堆语句：套用是一次写入，
 * 和建项目、改参数一样要有操作记录和项目动态。路由只管网址，留痕是业务流程的事。
 *
 * 只在空项目上做。已经有内容时不覆盖：
 * 悄悄盖掉别人填了一半的参数，比报错难查得多。
 *
 * 「记下出处」是这一步里最要紧的一句：项目从此知道自己照的是哪一版，
 * 项目页上才有「看它依据的模型」，店型页上才列得出照它发起的项目。
 * 那一版的结算方式（按月反复结算，还是一次性结清）也一并带过来。
 *
 * 调用方要先确认那一版是已发布的。记出处的语句自己也带着这个条件：
 * 确认之后、写入之前那一版恰好被停用时，出处记不上，这里返回「没办成」；
 * 那一瞬间内容已经抄进来了——极少见，发起方再套用一次会被告知项目已经有内容。
 *
 * @param content 那一版的规模项、参数和角色，由调用方从生意库取好
 * @param label 那一版叫什么，写进项目动态给人看
 */
export async function applyTemplate(
  database: D1Database,
  viewer: Viewer,
  projectId: string,
  input: { versionId: string; label: string; content: TemplateContent },
  operation: Operation
): Promise<ModelWriteResult> {
  const at = operation.now.toISOString()
  const results = await database.batch([
    projectTemplateStatement(database, projectId, input.versionId, at),
    ...applyTemplateStatements(database, projectId, input.content),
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
        quantities: input.content.quantities.length,
        parameters: input.content.parameters.length,
        roles: input.content.roles.length
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  // 项目不在、已经终止、或者那一版不是已发布的：出处记不上。
  return (results[0]?.meta.changes ?? 0) > 0 ? { status: 'done' } : { status: 'not_found' }
}
