/**
 * 项目模型的数据库访问。四张表的 SQL 在这里：
 * project_quantities、project_parameters、project_roles、project_capital_terms。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；算账本身（见 src/domain/model、src/domain/terms）。
 */
import { newId } from '../../platform/crypto'

/**
 * 下面几个联合类型，和建表时的 CHECK 约束是同一套词
 * （见 migrations/0009_project_model.sql）。
 *
 * 写成联合类型而不是 string，是为了不在上层再写一遍「万一不是这几个词怎么办」的兜底。
 * 那种兜底永远走不到——数据库先一步就拒了——留着只会让人以为它在起作用（DR-017）。
 * 改 CHECK 的那一天，这里也要跟着改，tests/platform/migrations.test.ts 会提醒。
 */
export type ParameterFlowValue = 'revenue' | 'cost' | 'investment' | 'info'
export type RoleStageValue = 'cost' | 'distribution'
export type RoleRewardValue = 'fixed' | 'share_of_base' | 'residual'
export type RoleBaseValue = 'revenue' | 'profit' | 'distributable'
export type RoleCategoryValue = 'capital' | 'labor' | 'resource' | 'coordination'

/** 一个量：这个项目用什么描述规模。 */
export type QuantityRow = {
  id: string
  project_id: string
  key: string
  label: string
  unit: string
  base_value: number
  current_value: number
  position: number
}

/** 一条经营账参数。 */
export type ParameterRow = {
  id: string
  project_id: string
  position: number
  label: string
  flow: ParameterFlowValue
  amount_cents: number
  unit: string
  source: string
  driver: string | null
  period: number | null
  origin: string
  origin_amount_cents: number | null
  note: string
}

/** 一个角色及其条款。这张表里没有主体：条款只挂在角色上（R1）。 */
export type RoleRow = {
  id: string
  project_id: string
  position: number
  name: string
  category: RoleCategoryValue
  stage: RoleStageValue
  reward: RoleRewardValue
  amount_cents: number | null
  per_mille: number | null
  base: RoleBaseValue | null
  weight: number | null
  priority: number
  contribution: string
  benefit: string
  basis: string
  origin: string
  /**
   * 这个角色的一份带着什么投资权益（迁移 0024，规则见 src/domain/terms/rights.ts）。
   * lends 是 0 或 1；另外两项是每一份带几份收入分成、带几股，0 就是不带。
   */
  lends: number
  share_units: number
  equity_units: number
}

/** 还本的方式。和建表时的 CHECK 是同一套词（迁移 0024）。 */
export type RepaymentMethodValue = 'bullet' | 'equal_principal'

/**
 * 项目一级的两组条款：债权、收入分成。一个项目一行。
 * 债权的四项同有同无，收入分成的两项同有同无（建表的 CHECK 钉着）。
 */
export type CapitalTermsRow = {
  project_id: string
  debt_rate_bp: number | null
  debt_periods_per_year: number | null
  debt_periods: number | null
  debt_method: RepaymentMethodValue | null
  share_per_mille: number | null
  share_total_units: number | null
  updated_at: string
}

// ---------------------------------------------------------------- 读

/** 一个项目的全部量，按顺序。 */
export async function listQuantities(database: D1Database, projectId: string): Promise<QuantityRow[]> {
  const result = await database
    .prepare(`SELECT * FROM project_quantities WHERE project_id = ? ORDER BY position, key`)
    .bind(projectId)
    .all<QuantityRow>()
  return result.results
}

/** 一个项目的全部参数，按顺序。 */
export async function listParameters(database: D1Database, projectId: string): Promise<ParameterRow[]> {
  const result = await database
    .prepare(`SELECT * FROM project_parameters WHERE project_id = ? ORDER BY position, rowid`)
    .bind(projectId)
    .all<ParameterRow>()
  return result.results
}

/** 一个项目的全部角色。成本段在前、分配段在后，段内按分配顺序。 */
export async function listRoles(database: D1Database, projectId: string): Promise<RoleRow[]> {
  const result = await database
    .prepare(
      `SELECT * FROM project_roles WHERE project_id = ?
        ORDER BY CASE stage WHEN 'cost' THEN 0 ELSE 1 END, priority, position, rowid`
    )
    .bind(projectId)
    .all<RoleRow>()
  return result.results
}

/** 一个项目的债权条款和收入分成条款。两类都还没定过时返回 null。 */
export async function findCapitalTerms(
  database: D1Database,
  projectId: string
): Promise<CapitalTermsRow | null> {
  return await database
    .prepare(`SELECT * FROM project_capital_terms WHERE project_id = ?`)
    .bind(projectId)
    .first<CapitalTermsRow>()
}

// ---------------------------------------------------------------- 写

/** 新增一个量要填的东西。 */
export type QuantityInput = {
  key: string
  label: string
  unit: string
  baseValue: number
  currentValue: number
  position: number
}

/**
 * 加一个量。项目还在、而且没有终止时才写得进去。
 * 条件写在 SQL 里而不是先查后写，所以同时来的两个请求不会都成功。
 */
export function insertQuantityStatement(
  database: D1Database,
  projectId: string,
  input: QuantityInput
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_quantities
         (id, project_id, key, label, unit, base_value, current_value, position)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      newId(),
      projectId,
      input.key,
      input.label,
      input.unit,
      input.baseValue,
      input.currentValue,
      input.position,
      projectId
    )
}

/** 改一个量现在的取值。拉参数试算动的就是它，基准值不动。 */
export function updateQuantityValueStatement(
  database: D1Database,
  projectId: string,
  key: string,
  currentValue: number
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_quantities SET current_value = ?
        WHERE project_id = ? AND key = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(currentValue, projectId, key, projectId)
}

/**
 * 删一个量。还有参数跟着它变时删不掉：
 * 删了的话那些参数就跟着一个不存在的量，悄悄变成「不随规模变」，账算错了还看不出来。
 */
export function deleteQuantityStatement(
  database: D1Database,
  projectId: string,
  key: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM project_quantities
        WHERE project_id = ? AND key = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
          AND NOT EXISTS (SELECT 1 FROM project_parameters WHERE project_id = ? AND driver = ?)`
    )
    .bind(projectId, key, projectId, projectId, key)
}

/** 新增一条参数要填的东西。 */
export type ParameterInput = {
  label: string
  flow: string
  amountCents: number
  unit: string
  source: string
  driver: string | null
  period: number | null
  origin: string
  originAmountCents: number | null
  note: string
  position: number
}

/** 加一条参数。 */
export function insertParameterStatement(
  database: D1Database,
  projectId: string,
  input: ParameterInput
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_parameters
         (id, project_id, position, label, flow, amount_cents, unit, source,
          driver, period, origin, origin_amount_cents, note)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      newId(),
      projectId,
      input.position,
      input.label,
      input.flow,
      input.amountCents,
      input.unit,
      input.source,
      input.driver,
      input.period,
      input.origin,
      input.originAmountCents,
      input.note,
      projectId
    )
}

/**
 * 改一条参数的金额。
 *
 * 顺带把 origin 从「沿用模板」改成「已修改」：这样页面上能显示
 * 「标准假设 → 本案」改了哪几项（核心规则 R10）。本来就是新增的保持新增。
 *
 * 原先标着「待补」的，填上数之后来源记成「假设」：它不再是空着的了，
 * 但这个数是发起方自己填的、没有核实过，所以不记成「事实」。
 * 不这样做的话，套用一个带待补项的模型之后，那一项永远是待补，下面的账永远「不作数」。
 */
export function updateParameterAmountStatement(
  database: D1Database,
  projectId: string,
  parameterId: string,
  amountCents: number
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_parameters
          SET amount_cents = ?,
              source = CASE WHEN source = 'todo' THEN 'assumption' ELSE source END,
              origin = CASE WHEN origin = 'added' THEN 'added' ELSE 'modified' END
        WHERE id = ? AND project_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(amountCents, parameterId, projectId, projectId)
}

/** 删一条参数。 */
export function deleteParameterStatement(
  database: D1Database,
  projectId: string,
  parameterId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM project_parameters
        WHERE id = ? AND project_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(parameterId, projectId, projectId)
}

/** 新增一个角色要填的东西。 */
export type RoleInput = {
  name: string
  category: string
  stage: string
  reward: string
  amountCents: number | null
  perMille: number | null
  base: string | null
  weight: number | null
  priority: number
  contribution: string
  benefit: string
  basis: string
  origin: string
  position: number
  /** 这个角色的一份带着什么投资权益。 */
  lends: boolean
  shareUnits: number
  equityUnits: number
}

/** 加一个角色。这里不写谁承担它：角色可以先于人存在。 */
export function insertRoleStatement(
  database: D1Database,
  projectId: string,
  input: RoleInput
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_roles
         (id, project_id, position, name, category, stage, reward, amount_cents,
          per_mille, base, weight, priority, contribution, benefit, basis, origin,
          lends, share_units, equity_units)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      newId(),
      projectId,
      input.position,
      input.name,
      input.category,
      input.stage,
      input.reward,
      input.amountCents,
      input.perMille,
      input.base,
      input.weight,
      input.priority,
      input.contribution,
      input.benefit,
      input.basis,
      input.origin,
      input.lends ? 1 : 0,
      input.shareUnits,
      input.equityUnits,
      projectId
    )
}

/** 三种收益形式各自的那个数存在哪一列。列名是写在这里的常量，不来自用户输入。 */
const ROLE_NUMBER_COLUMNS: Record<RoleRewardValue, string> = {
  fixed: 'amount_cents',
  share_of_base: 'per_mille',
  residual: 'weight'
}

/**
 * 改一个角色拿多少：固定金额改金额，按基数分成改千分数，分剩下的改权重。
 *
 * 条件里带着收益形式：打开页面之后、提交之前这个角色被删掉重建成了另一种形式，
 * 这一次就不生效，不会把一个金额写进比例那一列。
 * 顺带把 origin 从「沿用模板」改成「已修改」，本来就是新增的保持新增。
 */
export function updateRoleNumberStatement(
  database: D1Database,
  projectId: string,
  roleId: string,
  reward: RoleRewardValue,
  value: number
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_roles
          SET ${ROLE_NUMBER_COLUMNS[reward]} = ?,
              origin = CASE WHEN origin = 'added' THEN 'added' ELSE 'modified' END
        WHERE id = ? AND project_id = ? AND reward = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(value, roleId, projectId, reward, projectId)
}

/** 删一个角色。 */
export function deleteRoleStatement(
  database: D1Database,
  projectId: string,
  roleId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM project_roles
        WHERE id = ? AND project_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(roleId, projectId, projectId)
}

/** 一个角色的一份带着什么投资权益。 */
export type RoleRightsInput = {
  lends: boolean
  shareUnits: number
  equityUnits: number
}

/**
 * 改一个角色的一份带着什么投资权益。
 * 顺带把 origin 从「沿用模板」改成「已修改」，本来就是新增的保持新增。
 */
export function updateRoleRightsStatement(
  database: D1Database,
  projectId: string,
  roleId: string,
  rights: RoleRightsInput
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_roles
          SET lends = ?, share_units = ?, equity_units = ?,
              origin = CASE WHEN origin = 'added' THEN 'added' ELSE 'modified' END
        WHERE id = ? AND project_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(rights.lends ? 1 : 0, rights.shareUnits, rights.equityUnits, roleId, projectId, projectId)
}

/** 债权的条款。 */
export type DebtTermsInput = {
  annualRateBp: number
  periodsPerYear: number
  periods: number
  method: RepaymentMethodValue
}

/**
 * 定下（或者清空）项目的债权条款。给 null 就是这个项目没有债权这一类。
 *
 * 一个项目只有一行，所以定第二次是改，不是再加一组：同类同权靠这张表的结构保证。
 * 条件写在语句里：项目还在、没有终止。
 */
export function setDebtTermsStatement(
  database: D1Database,
  projectId: string,
  terms: DebtTermsInput | null,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_capital_terms
         (project_id, debt_rate_bp, debt_periods_per_year, debt_periods, debt_method, updated_at)
       SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
       ON CONFLICT (project_id) DO UPDATE
          SET debt_rate_bp = excluded.debt_rate_bp,
              debt_periods_per_year = excluded.debt_periods_per_year,
              debt_periods = excluded.debt_periods,
              debt_method = excluded.debt_method,
              updated_at = excluded.updated_at`
    )
    .bind(
      projectId,
      terms?.annualRateBp ?? null,
      terms?.periodsPerYear ?? null,
      terms?.periods ?? null,
      terms?.method ?? null,
      at,
      projectId
    )
}

/** 收入分成的条款。 */
export type ShareTermsInput = {
  perMille: number
  totalUnits: number
}

/** 定下（或者清空）项目的收入分成条款。给 null 就是这个项目没有收入分成这一类。 */
export function setShareTermsStatement(
  database: D1Database,
  projectId: string,
  terms: ShareTermsInput | null,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_capital_terms (project_id, share_per_mille, share_total_units, updated_at)
       SELECT ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
       ON CONFLICT (project_id) DO UPDATE
          SET share_per_mille = excluded.share_per_mille,
              share_total_units = excluded.share_total_units,
              updated_at = excluded.updated_at`
    )
    .bind(projectId, terms?.perMille ?? null, terms?.totalUnits ?? null, at, projectId)
}
