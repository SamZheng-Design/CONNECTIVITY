/**
 * 结算与分账的数据库访问：settlement_periods、payout_lines、ledger_entries 三张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；算账本身（见 src/domain/terms）。
 *
 * 台账只追加（R8）：这里**没有**更新或删除 ledger_entries 的语句，
 * 数据库那边还有触发器拦着。要更正就追加一条 correction。
 */

/** 和建表时的 CHECK 是同一套词（迁移 0016）。 */
export type PeriodStatusValue = 'collecting' | 'confirming' | 'settled'
export type PayoutStatusValue = 'pending' | 'confirmed' | 'disputed' | 'paid'
export type PayoutStageValue = 'cost' | 'distribution'
export type EntryDirectionValue = 'in' | 'out'
/**
 * 台账流水的种类（迁移 0016、0022）。
 *   contribution 出资到位（由「到位」那一步在核验时记）
 *   revenue      一期的经营收款
 *   payout       分给项目里各方的钱（成本段和分配段都算）
 *   expense      一期成本里付给项目外的那一部分
 *   correction   冲正
 */
export type EntryKindValue = 'contribution' | 'revenue' | 'payout' | 'expense' | 'correction'

/** 一期结算。 */
export type PeriodRow = {
  id: string
  project_id: string
  sequence: number
  label: string
  revenue_cents: number
  cost_cents: number
  source: string
  status: PeriodStatusValue
  snapshot: string
  computed_at: string | null
  settled_at: string | null
  created_at: string
}

/** 一行分账明细，连带当事方的名字。 */
export type PayoutRow = {
  id: string
  period_id: string
  project_id: string
  participation_id: string
  subject_id: string
  role_name: string
  stage: PayoutStageValue
  amount_cents: number
  basis: string
  status: PayoutStatusValue
  note: string
  responded_at: string | null
  paid_at: string | null
  external_id: string
  subject_name: string
}

/** 一笔台账流水。 */
export type EntryRow = {
  id: string
  project_id: string
  direction: EntryDirectionValue
  kind: EntryKindValue
  amount_cents: number
  summary: string
  period_id: string | null
  subject_id: string | null
  external_id: string
  occurred_at: string
}

const PERIOD_COLUMNS = `id, project_id, sequence, label, revenue_cents, cost_cents,
              source, status, snapshot, computed_at, settled_at, created_at`

/** 一个项目的全部结算期，新的在前。 */
export async function listPeriods(database: D1Database, projectId: string): Promise<PeriodRow[]> {
  const result = await database
    .prepare(
      `SELECT ${PERIOD_COLUMNS} FROM settlement_periods
        WHERE project_id = ? ORDER BY sequence DESC`
    )
    .bind(projectId)
    .all<PeriodRow>()
  return result.results
}

/** 找一期。不存在或者不属于这个项目时返回 null。 */
export async function findPeriod(
  database: D1Database,
  projectId: string,
  periodId: string
): Promise<PeriodRow | null> {
  return await database
    .prepare(`SELECT ${PERIOD_COLUMNS} FROM settlement_periods WHERE id = ? AND project_id = ?`)
    .bind(periodId, projectId)
    .first<PeriodRow>()
}

/** 下一期是第几期。还没有结算期时是 1。 */
export async function nextSequence(database: D1Database, projectId: string): Promise<number> {
  const row = await database
    .prepare(`SELECT COALESCE(MAX(sequence), 0) AS top FROM settlement_periods WHERE project_id = ?`)
    .bind(projectId)
    .first<{ top: number }>()
  // COALESCE(MAX(...), 0) 这条聚合查询恒有一行，一个项目都没开过期时它返回 0。
  // 所以 row 不会是 null，不写兜底分支（DR-017）。
  return (row as { top: number }).top + 1
}

const PAYOUT_COLUMNS = `l.id AS id, l.period_id AS period_id, l.project_id AS project_id,
              l.participation_id AS participation_id, l.subject_id AS subject_id,
              l.role_name AS role_name, l.stage AS stage, l.amount_cents AS amount_cents,
              l.basis AS basis, l.status AS status, l.note AS note,
              l.responded_at AS responded_at, l.paid_at AS paid_at,
              l.external_id AS external_id,
              s.name AS subject_name`

/** 一期里的全部分账明细。成本段在前，和参与账引擎的顺序一致。 */
export async function listPayouts(database: D1Database, periodId: string): Promise<PayoutRow[]> {
  const result = await database
    .prepare(
      `SELECT ${PAYOUT_COLUMNS}
         FROM payout_lines AS l
         JOIN subjects AS s ON s.id = l.subject_id
        WHERE l.period_id = ?
        ORDER BY CASE l.stage WHEN 'cost' THEN 0 ELSE 1 END, l.role_name, l.id`
    )
    .bind(periodId)
    .all<PayoutRow>()
  return result.results
}

/** 「我的权益」里的一行：一个人在某个项目某个角色上，某一期应得多少。 */
export type HoldingRow = {
  project_id: string
  project_name: string
  project_code: string
  role_name: string
  stage: PayoutStageValue
  amount_cents: number
  status: PayoutStatusValue
  basis: string
  period_label: string
  period_sequence: number
}

/**
 * 一个人名下全部身份、全部项目的分账行。
 *
 * 只取已经核算出来的那些期（collecting 那一期还没有分账行）。
 * 按项目、按期倒序——最近的那一期在最上面。
 */
export async function listHoldings(database: D1Database, subjectIds: string[]): Promise<HoldingRow[]> {
  if (subjectIds.length === 0) {
    return []
  }
  const slots = subjectIds.map(() => '?').join(', ')
  const result = await database
    .prepare(
      `SELECT l.project_id AS project_id, p.name AS project_name, p.code AS project_code,
              l.role_name AS role_name, l.stage AS stage, l.amount_cents AS amount_cents,
              l.status AS status, l.basis AS basis,
              d.label AS period_label, d.sequence AS period_sequence
         FROM payout_lines AS l
         JOIN projects AS p ON p.id = l.project_id
         JOIN settlement_periods AS d ON d.id = l.period_id
        WHERE l.subject_id IN (${slots})
        ORDER BY p.name, d.sequence DESC,
                 CASE l.stage WHEN 'cost' THEN 0 ELSE 1 END, l.role_name, l.id`
    )
    .bind(...subjectIds)
    .all<HoldingRow>()
  return result.results
}

/** 首页「最近分账」里的一行：某个公开项目的某一期，分出去多少、分给了几方。 */
export type RecentSettlementRow = {
  project_id: string
  project_name: string
  project_is_demo: number
  period_label: string
  settled_at: string
  total_cents: number
  parties: number
}

/**
 * 最近几期已经分完的账，新的在前。
 *
 * **只取公开项目**：首页是对所有人的，仅邀请的项目连存在都不该让外人知道（R12）。
 * 只取已经执行分配的那些期：算出来但还没分的，钱还没到任何人手上，
 * 说成「分账记录」就是夸大。
 */
export async function listRecentSettlements(
  database: D1Database,
  limit: number
): Promise<RecentSettlementRow[]> {
  const result = await database
    .prepare(
      `SELECT d.project_id AS project_id, p.name AS project_name, p.is_demo AS project_is_demo,
              d.label AS period_label, d.settled_at AS settled_at,
              COALESCE(SUM(l.amount_cents), 0) AS total_cents,
              COUNT(DISTINCT l.subject_id) AS parties
         FROM settlement_periods AS d
         JOIN projects AS p ON p.id = d.project_id
         LEFT JOIN payout_lines AS l ON l.period_id = d.id
        WHERE d.status = 'settled' AND p.visibility = 'public'
        GROUP BY d.id
        ORDER BY d.settled_at DESC
        LIMIT ?`
    )
    .bind(limit)
    .all<RecentSettlementRow>()
  return result.results
}

/** 找一行分账。 */
export async function findPayout(
  database: D1Database,
  projectId: string,
  payoutId: string
): Promise<PayoutRow | null> {
  return await database
    .prepare(
      `SELECT ${PAYOUT_COLUMNS}
         FROM payout_lines AS l
         JOIN subjects AS s ON s.id = l.subject_id
        WHERE l.id = ? AND l.project_id = ?`
    )
    .bind(payoutId, projectId)
    .first<PayoutRow>()
}

/** 一个项目的台账流水，新的在前。 */
export async function listEntries(database: D1Database, projectId: string): Promise<EntryRow[]> {
  const result = await database
    .prepare(
      `SELECT id, project_id, direction, kind, amount_cents, summary,
              period_id, subject_id, external_id, occurred_at
         FROM ledger_entries
        WHERE project_id = ?
        ORDER BY occurred_at DESC, id DESC`
    )
    .bind(projectId)
    .all<EntryRow>()
  return result.results
}

/** 开一期要填的东西。 */
export type NewPeriod = {
  id: string
  projectId: string
  sequence: number
  label: string
  accountId: string
  at: string
}

/**
 * 开一期结算。
 *
 * 条件写在 SQL 里：终止的项目开不了新的一期，而且同时来的两个请求
 * 不会都成功（UNIQUE (project_id, sequence) 钉着）。
 */
export function insertPeriodStatement(database: D1Database, input: NewPeriod): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO settlement_periods
         (id, project_id, sequence, label, revenue_cents, cost_cents, source,
          status, snapshot, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, 0, 0, '', 'collecting', '', ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(input.id, input.projectId, input.sequence, input.label, input.at, input.accountId, input.projectId)
}

/** 录这一期的实际经营数据。只有 collecting 的那一期改得动。 */
export function updateFiguresStatement(
  database: D1Database,
  input: {
    projectId: string
    periodId: string
    revenueCents: number
    costCents: number
    source: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods
          SET revenue_cents = ?, cost_cents = ?, source = ?
        WHERE id = ? AND project_id = ? AND status = 'collecting'`
    )
    .bind(input.revenueCents, input.costCents, input.source, input.periodId, input.projectId)
}

/** 核算：存下快照，转入各方确认。 */
export function markComputedStatement(
  database: D1Database,
  input: { projectId: string; periodId: string; snapshot: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods
          SET status = 'confirming', snapshot = ?, computed_at = ?
        WHERE id = ? AND project_id = ? AND status = 'collecting'`
    )
    .bind(input.snapshot, input.at, input.periodId, input.projectId)
}

/**
 * 退回重算：从 confirming 回到 collecting。
 *
 * 有人提异议、或者发现数录错了，就退回去。退回时把快照清掉——
 * 留着一份已经不作数的快照，只会让人以为它还有效。
 */
export function markReopenedStatement(
  database: D1Database,
  projectId: string,
  periodId: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods
          SET status = 'collecting', snapshot = '', computed_at = NULL
        WHERE id = ? AND project_id = ? AND status = 'confirming'`
    )
    .bind(periodId, projectId)
}

/** 执行分配：这一期就此定格。 */
export function markSettledStatement(
  database: D1Database,
  input: { projectId: string; periodId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods SET status = 'settled', settled_at = ?
        WHERE id = ? AND project_id = ? AND status = 'confirming'`
    )
    .bind(input.at, input.periodId, input.projectId)
}

/** 一行分账要填的东西。 */
export type NewPayout = {
  id: string
  periodId: string
  projectId: string
  participationId: string
  subjectId: string
  roleName: string
  stage: PayoutStageValue
  amountCents: number
  basis: string
}

/** 写一行分账明细。 */
export function insertPayoutStatement(database: D1Database, input: NewPayout): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO payout_lines
         (id, period_id, project_id, participation_id, subject_id, role_name,
          stage, amount_cents, basis, status, note)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ''
        WHERE EXISTS (SELECT 1 FROM settlement_periods WHERE id = ? AND project_id = ?)`
    )
    .bind(
      input.id,
      input.periodId,
      input.projectId,
      input.participationId,
      input.subjectId,
      input.roleName,
      input.stage,
      input.amountCents,
      input.basis,
      input.periodId,
      input.projectId
    )
}

/**
 * 退回重算时，把这一期的旧分账清掉。
 *
 * 这是 payout_lines 唯一一处删除。为什么这里可以删、别处不行：
 * 这一期还没结算、一分钱没付，这些行只是一次还没被接受的提议。
 * 付过的那几行删不掉——SQL 条件里排除了 paid，触发器也拦着。
 */
export function deletePendingPayoutsStatement(database: D1Database, periodId: string): D1PreparedStatement {
  return database.prepare(`DELETE FROM payout_lines WHERE period_id = ? AND status <> 'paid'`).bind(periodId)
}

/**
 * 当事方对自己那一行表态：认了，或者有异议。
 *
 * **只有本人做得了**：条件里带着 subject_id。
 * 和签合约、撤回认购、说「我交了」是同一个写法——这是整条链路反复出现的那一条。
 */
export function respondPayoutStatement(
  database: D1Database,
  input: {
    projectId: string
    payoutId: string
    subjectId: string
    status: 'confirmed' | 'disputed'
    note: string
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE payout_lines
          SET status = ?, note = ?, responded_at = ?
        WHERE id = ? AND project_id = ? AND subject_id = ?
          AND status IN ('pending', 'confirmed', 'disputed')`
    )
    .bind(input.status, input.note, input.at, input.payoutId, input.projectId, input.subjectId)
}

/** 把这一期已确认的几行标成已付。 */
export function markPaidStatement(
  database: D1Database,
  input: { periodId: string; payoutId: string; externalId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE payout_lines SET status = 'paid', paid_at = ?, external_id = ?
        WHERE id = ? AND period_id = ? AND status = 'confirmed'`
    )
    .bind(input.at, input.externalId, input.payoutId, input.periodId)
}

/** 记一笔台账流水要填的东西。 */
export type NewEntry = {
  id: string
  projectId: string
  direction: EntryDirectionValue
  kind: EntryKindValue
  amountCents: number
  summary: string
  periodId: string | null
  subjectId: string | null
  externalId: string
  occurredAt: string
  accountId: string
}

/**
 * 记一笔台账流水。只追加（R8）——这里没有对应的更新和删除语句。
 */
export function insertEntryStatement(database: D1Database, input: NewEntry): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO ledger_entries
         (id, project_id, direction, kind, amount_cents, summary,
          period_id, subject_id, external_id, occurred_at, created_by_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      input.id,
      input.projectId,
      input.direction,
      input.kind,
      input.amountCents,
      input.summary,
      input.periodId,
      input.subjectId,
      input.externalId,
      input.occurredAt,
      input.accountId
    )
}
