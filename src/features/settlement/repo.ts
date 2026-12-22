/**
 * 结算与分账的数据库访问：settlement_periods、payout_lines、payout_debts、ledger_entries 四张表。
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
/**
 * 一行分账凭什么拿钱（迁移 0027）：cost 经营成本；debt 债权的本息；share 收入分成；equity 只持股，这一期不付。
 * 库里为空的是切换到三类权益之前算的旧分账。
 */
export type PayoutClaimValue = 'cost' | 'debt' | 'share' | 'equity'
export type EntryDirectionValue = 'in' | 'out'
/** 实付方案里没付的那部分怎么办（迁移 0023）：deferred 记欠款；waived 本人不要了。 */
export type PayoutRestValue = 'deferred' | 'waived'
/** 欠款的状态（迁移 0023）：open 还欠着；paid 补完了；waived 本人放弃了。 */
export type DebtStatusValue = 'open' | 'paid' | 'waived'
/**
 * 台账流水的种类（迁移 0016、0022）。
 *   contribution 出资到位（由「到位」那一步在核验时记）
 *   revenue      一期的经营收款
 *   payout       分给项目里各方的钱（成本段和分配段都算）
 *   expense      一期成本里付给项目外的那一部分
 *   correction   冲正
 */
export type EntryKindValue = 'contribution' | 'revenue' | 'payout' | 'expense' | 'correction'
/**
 * 一笔流水的钱是什么性质（迁移 0026；docs/PRE-SETTING.md 第 4.5 节）。种类说的是哪一类事，性质说的是哪一种钱。
 *   investment    投资款到位：买股权、收入分成的钱，不退
 *   loan          借款到位：债权人借给项目的，要还
 *   revenue       一期的经营收款
 *   cost          经营成本里付给项目内角色的
 *   expense       经营成本里付给项目外的
 *   distribution  旧算法下分配段角色拿的钱
 *   interest、principal、share、dividend  债务利息、归还本金、收入分成、分红。
 *                 **现在还没有地方写这四种**：结算切到三类权益、做分红入口时才开始记。
 *   correction    冲正
 */
export type EntryNatureValue =
  | 'investment'
  | 'loan'
  | 'revenue'
  | 'cost'
  | 'expense'
  | 'distribution'
  | 'interest'
  | 'principal'
  | 'share'
  | 'dividend'
  | 'correction'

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
  /** 这一期拿出多少钱补以前的欠款。 */
  repay_cents: number
  /** 各方谈定的实付方案。plan_at 为空就是没有方案。 */
  plan_note: string
  plan_at: string | null
  /** 可分配收入。还没核算的、切换到三类权益之前算的各期为空。 */
  distributable_cents: number | null
  /** 本期归股东的结果，亏了是负数。留在项目里，不付。空的情况同上。 */
  to_equity_cents: number | null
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
  /** 付款顺位。数字小的先付；同一个角色的几方相同。 */
  position: number
  /** 实付方案里这一期付多少。没有方案时为空，照应得的全额付。 */
  pay_cents: number | null
  rest: PayoutRestValue | null
  /** 凭什么拿钱。切换之前的旧分账为空。 */
  claim: PayoutClaimValue | null
  /** 债权那一行里本金是多少，其余是利息。别的行是 0。 */
  principal_cents: number
  /** 本期归股东的结果里，按这一方的持股对应多少。不付。不持股的为空。 */
  equity_cents: number | null
  subject_name: string
}

/** 一笔台账流水。 */
export type EntryRow = {
  id: string
  project_id: string
  direction: EntryDirectionValue
  kind: EntryKindValue
  nature: EntryNatureValue
  amount_cents: number
  summary: string
  period_id: string | null
  subject_id: string | null
  external_id: string
  occurred_at: string
}

const PERIOD_COLUMNS = `id, project_id, sequence, label, revenue_cents, cost_cents,
              source, status, snapshot, computed_at, settled_at, created_at,
              repay_cents, plan_note, plan_at, distributable_cents, to_equity_cents`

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
              l.external_id AS external_id, l.position AS position,
              l.pay_cents AS pay_cents, l.rest AS rest,
              l.claim AS claim, l.principal_cents AS principal_cents, l.equity_cents AS equity_cents,
              s.name AS subject_name`

/** 一期里的全部分账明细，按付款顺位排。成本段在前，和参与账引擎的顺序一致。 */
export async function listPayouts(database: D1Database, periodId: string): Promise<PayoutRow[]> {
  const result = await database
    .prepare(
      `SELECT ${PAYOUT_COLUMNS}
         FROM payout_lines AS l
         JOIN subjects AS s ON s.id = l.subject_id
        WHERE l.period_id = ?
        ORDER BY l.position, CASE l.stage WHEN 'cost' THEN 0 ELSE 1 END, l.role_name, l.id`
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
  pay_cents: number | null
  rest: PayoutRestValue | null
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
              l.pay_cents AS pay_cents, l.rest AS rest, l.status AS status, l.basis AS basis,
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
              COALESCE(SUM(COALESCE(l.pay_cents, l.amount_cents)), 0) AS total_cents,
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
      `SELECT id, project_id, direction, kind, nature, amount_cents, summary,
              period_id, subject_id, external_id, occurred_at
         FROM ledger_entries
        WHERE project_id = ?
        ORDER BY occurred_at DESC, id DESC`
    )
    .bind(projectId)
    .all<EntryRow>()
  return result.results
}

/**
 * 每一行参与借给项目、已经到位多少钱：台账上性质是「借款」的出资流水，按参与加总。
 * 债权的本息照它算。没有借款的参与不在结果里。
 */
export async function listLoans(database: D1Database, projectId: string): Promise<Map<string, number>> {
  const result = await database
    .prepare(
      `SELECT c.participation_id AS participation_id, SUM(e.amount_cents) AS cents
         FROM ledger_entries AS e
         JOIN contributions AS c ON c.id = e.contribution_id
        WHERE e.project_id = ? AND e.nature = 'loan'
        GROUP BY c.participation_id`
    )
    .bind(projectId)
    .all<{ participation_id: string; cents: number }>()
  return new Map(result.results.map((row) => [row.participation_id, row.cents]))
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

/** 核算：存下快照和这一期先补多少欠款，转入各方确认。 */
export function markComputedStatement(
  database: D1Database,
  input: {
    projectId: string
    periodId: string
    snapshot: string
    repayCents: number
    distributableCents: number
    toEquityCents: number
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods
          SET status = 'confirming', snapshot = ?, computed_at = ?, repay_cents = ?,
              distributable_cents = ?, to_equity_cents = ?
        WHERE id = ? AND project_id = ? AND status = 'collecting'`
    )
    .bind(
      input.snapshot,
      input.at,
      input.repayCents,
      input.distributableCents,
      input.toEquityCents,
      input.periodId,
      input.projectId
    )
}

/**
 * 退回重算：从 confirming 回到 collecting。
 *
 * 有人提异议、或者发现数录错了，就退回去。退回时把快照清掉——
 * 留着一份已经不作数的快照，只会让人以为它还有效。实付方案和补欠款的数也一并清掉。
 */
export function markReopenedStatement(
  database: D1Database,
  projectId: string,
  periodId: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods
          SET status = 'collecting', snapshot = '', computed_at = NULL,
              repay_cents = 0, plan_note = '', plan_at = NULL,
              distributable_cents = NULL, to_equity_cents = NULL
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
  position: number
  claim: PayoutClaimValue
  principalCents: number
  equityCents: number | null
}

/** 写一行分账明细。 */
export function insertPayoutStatement(database: D1Database, input: NewPayout): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO payout_lines
         (id, period_id, project_id, participation_id, subject_id, role_name,
          stage, amount_cents, basis, position, claim, principal_cents, equity_cents, status, note)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ''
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
      input.position,
      input.claim,
      input.principalCents,
      input.equityCents,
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
  /** 这笔钱的性质。和种类要对得上，数据库的 CHECK 钉着。 */
  nature: EntryNatureValue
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
         (id, project_id, direction, kind, nature, amount_cents, summary,
          period_id, subject_id, external_id, occurred_at, created_by_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      input.id,
      input.projectId,
      input.direction,
      input.kind,
      input.nature,
      input.amountCents,
      input.summary,
      input.periodId,
      input.subjectId,
      input.externalId,
      input.occurredAt,
      input.accountId
    )
}

/** 记下这一期各方谈定的实付方案。只有确认中的那一期记得了。 */
export function planPeriodStatement(
  database: D1Database,
  input: { projectId: string; periodId: string; note: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE settlement_periods SET plan_note = ?, plan_at = ?
        WHERE id = ? AND project_id = ? AND status = 'confirming'`
    )
    .bind(input.note, input.at, input.periodId, input.projectId)
}

/**
 * 把方案落到一行分账上：这一期实付多少、没付的那部分怎么办。
 *
 * **之前的表态一并作废**，回到待确认——他当初认的是全额，现在要认的是另一个数（R5 的同一个道理）。
 */
export function planPayoutStatement(
  database: D1Database,
  input: { periodId: string; payoutId: string; payCents: number; rest: PayoutRestValue | null }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE payout_lines
          SET pay_cents = ?, rest = ?, status = 'pending', note = '', responded_at = NULL
        WHERE id = ? AND period_id = ? AND status <> 'paid'`
    )
    .bind(input.payCents, input.rest, input.payoutId, input.periodId)
}

/** 一笔欠款，连带是谁的、出自哪一期。 */
export type DebtRow = {
  id: string
  project_id: string
  period_id: string
  subject_id: string
  role_name: string
  amount_cents: number
  paid_cents: number
  status: DebtStatusValue
  created_at: string
  closed_at: string | null
  subject_name: string
  period_sequence: number
  period_label: string
  /** 这笔欠款出自的那一行分账：在哪一段、凭什么拿钱、应得多少、其中本金多少、当期已经付了多少。补付时台账上照它记钱的性质。 */
  stage: PayoutStageValue
  claim: PayoutClaimValue | null
  line_amount_cents: number
  principal_cents: number
  line_paid_cents: number
}

const DEBT_COLUMNS = `d.id AS id, d.project_id AS project_id, d.period_id AS period_id,
              d.subject_id AS subject_id, d.role_name AS role_name,
              d.amount_cents AS amount_cents, d.paid_cents AS paid_cents, d.status AS status,
              d.created_at AS created_at, d.closed_at AS closed_at,
              s.name AS subject_name, p.sequence AS period_sequence, p.label AS period_label,
              l.stage AS stage, l.claim AS claim, l.amount_cents AS line_amount_cents,
              l.principal_cents AS principal_cents,
              COALESCE(l.pay_cents, l.amount_cents) AS line_paid_cents`

/** 一个项目的全部欠款，早的在前——补的时候就按这个顺序。 */
export async function listDebts(database: D1Database, projectId: string): Promise<DebtRow[]> {
  const result = await database
    .prepare(
      `SELECT ${DEBT_COLUMNS}
         FROM payout_debts AS d
         JOIN subjects AS s ON s.id = d.subject_id
         JOIN settlement_periods AS p ON p.id = d.period_id
         JOIN payout_lines AS l ON l.id = d.payout_id
        WHERE d.project_id = ?
        ORDER BY p.sequence, d.created_at, d.id`
    )
    .bind(projectId)
    .all<DebtRow>()
  return result.results
}

/** 找一笔欠款。不存在或者不属于这个项目时返回 null。 */
export async function findDebt(
  database: D1Database,
  projectId: string,
  debtId: string
): Promise<DebtRow | null> {
  return await database
    .prepare(
      `SELECT ${DEBT_COLUMNS}
         FROM payout_debts AS d
         JOIN subjects AS s ON s.id = d.subject_id
         JOIN settlement_periods AS p ON p.id = d.period_id
         JOIN payout_lines AS l ON l.id = d.payout_id
        WHERE d.id = ? AND d.project_id = ?`
    )
    .bind(debtId, projectId)
    .first<DebtRow>()
}

/** 记一笔欠款：照方案这一期没付、约好以后补的那部分。 */
export function insertDebtStatement(
  database: D1Database,
  input: {
    id: string
    projectId: string
    periodId: string
    payoutId: string
    subjectId: string
    roleName: string
    amountCents: number
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO payout_debts
         (id, project_id, period_id, payout_id, subject_id, role_name, amount_cents, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
    )
    .bind(
      input.id,
      input.projectId,
      input.periodId,
      input.payoutId,
      input.subjectId,
      input.roleName,
      input.amountCents,
      input.at
    )
}

/** 补一笔欠款。补满了就此了结，没补满接着欠。 */
export function repayDebtStatement(
  database: D1Database,
  input: { debtId: string; amountCents: number; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE payout_debts
          SET paid_cents = paid_cents + ?,
              status = CASE WHEN paid_cents + ? >= amount_cents THEN 'paid' ELSE 'open' END,
              closed_at = CASE WHEN paid_cents + ? >= amount_cents THEN ? ELSE NULL END
        WHERE id = ? AND status = 'open'`
    )
    .bind(input.amountCents, input.amountCents, input.amountCents, input.at, input.debtId)
}

/**
 * 放弃别人欠自己的一笔款。**只有本人做得了**：条件里带着 subject_id。
 */
export function waiveDebtStatement(
  database: D1Database,
  input: { projectId: string; debtId: string; subjectId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE payout_debts SET status = 'waived', closed_at = ?
        WHERE id = ? AND project_id = ? AND subject_id = ? AND status = 'open'`
    )
    .bind(input.at, input.debtId, input.projectId, input.subjectId)
}

/** 这个项目的发起方是哪个主体。钱不够、有人提异议时要提醒到他。 */
export async function findInitiator(database: D1Database, projectId: string): Promise<string> {
  const row = await database
    .prepare(`SELECT initiator_subject_id AS id FROM projects WHERE id = ?`)
    .bind(projectId)
    .first<{ id: string }>()
  // 调用方手里已经有这个项目的一期结算，而结算期有外键指着项目，所以这一行必定在（DR-017）。
  return (row as { id: string }).id
}
