/**
 * 到位与项目账户的数据库访问：project_accounts、contributions 两张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；**真的收钱**（在支付机构，见 src/providers/payment）。
 *
 * 这里没有「余额」这一列：余额由台账流水推算（R8）。
 * 现金出资核验的那一刻往 ledger_entries 追加一笔「出资到位」（迁移 0022），
 * 「已到位多少」读的就是这些流水的合计——同一笔钱不存两处，就没有对不上的那一天。
 */

/** 到位的种类。和建表时的 CHECK 是同一套词（迁移 0015）。 */
export type ContributionKindValue = 'cash' | 'in_kind'

/** 到位的状态。 */
export type ContributionStatusValue = 'pending' | 'delivered' | 'verified'

/** 项目的那个虚拟账户。 */
export type AccountRow = {
  id: string
  project_id: string
  provider: string
  external_id: string
  opened_at: string
}

/** 应到位的一项，连带贡献方的名字。 */
export type ContributionRow = {
  id: string
  project_id: string
  participation_id: string
  subject_id: string
  role_name: string
  kind: ContributionKindValue
  amount_cents: number
  what: string
  status: ContributionStatusValue
  delivered_at: string | null
  delivered_note: string
  external_id: string
  verified_at: string | null
  created_at: string
  subject_name: string
}

/** 这个项目的账户。还没开时返回 null。 */
export async function findAccount(database: D1Database, projectId: string): Promise<AccountRow | null> {
  return await database
    .prepare(
      `SELECT id, project_id, provider, external_id, opened_at
         FROM project_accounts WHERE project_id = ?`
    )
    .bind(projectId)
    .first<AccountRow>()
}

const CONTRIBUTION_COLUMNS = `c.id AS id, c.project_id AS project_id,
              c.participation_id AS participation_id, c.subject_id AS subject_id,
              c.role_name AS role_name, c.kind AS kind, c.amount_cents AS amount_cents,
              c.what AS what, c.status AS status,
              c.delivered_at AS delivered_at, c.delivered_note AS delivered_note,
              c.external_id AS external_id, c.verified_at AS verified_at,
              c.created_at AS created_at,
              s.name AS subject_name`

const CONTRIBUTION_FROM = `FROM contributions AS c
         JOIN subjects AS s ON s.id = c.subject_id`

/**
 * 一个项目里应到位的全部项目。
 * 出钱的排在前面：它是进度条上的大头，也是最容易卡住的一项。
 */
export async function listContributions(database: D1Database, projectId: string): Promise<ContributionRow[]> {
  const result = await database
    .prepare(
      `SELECT ${CONTRIBUTION_COLUMNS} ${CONTRIBUTION_FROM}
        WHERE c.project_id = ?
        ORDER BY CASE c.kind WHEN 'cash' THEN 0 ELSE 1 END, c.created_at`
    )
    .bind(projectId)
    .all<ContributionRow>()
  return result.results
}

/** 找一项应到位。不存在或者不属于这个项目时返回 null。 */
export async function findContribution(
  database: D1Database,
  projectId: string,
  contributionId: string
): Promise<ContributionRow | null> {
  return await database
    .prepare(`SELECT ${CONTRIBUTION_COLUMNS} ${CONTRIBUTION_FROM} WHERE c.id = ? AND c.project_id = ?`)
    .bind(contributionId, projectId)
    .first<ContributionRow>()
}

/** 开账户要填的东西。 */
export type NewAccount = {
  id: string
  projectId: string
  provider: string
  externalId: string
  openedAt: string
  accountId: string
}

/**
 * 记下支付机构开好的那个账户。
 *
 * 条件写在 SQL 里：同时来的两个请求不会都成功，
 * 而且终止的项目开不了账户。一个项目只有一个账户（UNIQUE 钉着）。
 */
export function insertAccountStatement(database: D1Database, input: NewAccount): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_accounts
         (id, project_id, provider, external_id, opened_at, opened_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      input.id,
      input.projectId,
      input.provider,
      input.externalId,
      input.openedAt,
      input.accountId,
      input.projectId
    )
}

/** 列一项应到位要填的东西。 */
export type NewContribution = {
  id: string
  projectId: string
  participationId: string
  subjectId: string
  roleName: string
  kind: ContributionKindValue
  amountCents: number
  what: string
  accountId: string
  at: string
}

/**
 * 列一项应到位。
 *
 * 条件里要求这一行参与确实属于这个项目——触发器也拦着，
 * 但在 SQL 里挡住的话返回的是「没写进去」，而不是一句数据库报错。
 */
export function insertContributionStatement(
  database: D1Database,
  input: NewContribution
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO contributions
         (id, project_id, participation_id, subject_id, role_name, kind,
          amount_cents, what, status, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
          AND EXISTS (
            SELECT 1 FROM project_participations WHERE id = ? AND project_id = ?
          )`
    )
    .bind(
      input.id,
      input.projectId,
      input.participationId,
      input.subjectId,
      input.roleName,
      input.kind,
      input.amountCents,
      input.what,
      input.at,
      input.accountId,
      input.projectId,
      input.participationId,
      input.projectId
    )
}

/**
 * 贡献方说「我交了」。
 *
 * **只有本人做得了**：条件里带着 subject_id。
 * 和签合约、撤回认购那两条是同一个道理——别人替不了你说你交了没有。
 *
 * 只有 pending 的那几项才标得动：已经核验过的不能退回去（触发器也拦着）。
 */
export function markDeliveredStatement(
  database: D1Database,
  input: {
    projectId: string
    contributionId: string
    subjectId: string
    note: string
    externalId: string
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE contributions
          SET status = 'delivered', delivered_at = ?, delivered_note = ?, external_id = ?
        WHERE id = ? AND project_id = ? AND subject_id = ? AND status = 'pending'`
    )
    .bind(input.at, input.note, input.externalId, input.contributionId, input.projectId, input.subjectId)
}

/**
 * 发起方核验：确实到了。
 *
 * 只有 delivered 的那几项才核验得了——没人说交了的东西，核验什么？
 * 核验之后这一行就定了，触发器 contributions_verified_is_final 不让再动。
 */
export function markVerifiedStatement(
  database: D1Database,
  input: { projectId: string; contributionId: string; bySubjectId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE contributions
          SET status = 'verified', verified_at = ?, verified_by_subject_id = ?
        WHERE id = ? AND project_id = ? AND status = 'delivered'`
    )
    .bind(input.at, input.bySubjectId, input.contributionId, input.projectId)
}

/**
 * 发起方打回：说交了但其实没到。
 *
 * 退回 pending，把交付时间和流水号一起清掉——
 * 留着一个「说交了」的时间戳会让人以为它还有效。
 */
export function markReturnedStatement(
  database: D1Database,
  projectId: string,
  contributionId: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE contributions
          SET status = 'pending', delivered_at = NULL, delivered_note = '', external_id = ''
        WHERE id = ? AND project_id = ? AND status = 'delivered'`
    )
    .bind(contributionId, projectId)
}

/**
 * 每一行参与各自认购了多少钱。
 *
 * 为什么这条查询在 ledger 的 repo 里，而不是从 funding 那边要：
 * 它读的是 funding 的表，按依赖规则 3 本该走 funding 的出口。
 * 但 funding 没有「按参与分组的认购额」这个概念——那是**到位**这一侧的问题：
 * 「这一行参与该出多少钱」。所以查询归这里，口径也归这里定。
 *
 * @returns 参与编号 → 认下的金额（分）。没有认购的那几行不出现在结果里。
 */
export async function listPledgedByParticipation(
  database: D1Database,
  projectId: string
): Promise<Map<string, number>> {
  const result = await database
    .prepare(
      `SELECT participation_id, amount_cents
         FROM funding_subscriptions WHERE project_id = ?`
    )
    .bind(projectId)
    .all<{ participation_id: string; amount_cents: number }>()
  return new Map(result.results.map((row) => [row.participation_id, row.amount_cents]))
}

/** 记一笔「出资到位」的流水要填的东西。 */
export type NewContributionEntry = {
  id: string
  projectId: string
  contributionId: string
  summary: string
  accountId: string
}

/**
 * 现金出资核验之后，往台账追加一笔「出资到位」。只追加（R8）。
 *
 * 金额、当事方、流水号、时间都从出资那一行里取，不由调用的人另给一份——
 * 另给一份就有抄错的可能，而这一笔是之后算余额的依据。
 *
 * **钱的性质也在这里定下**（迁移 0026）：这项出资所在的角色是借款的，记成借款（loan）；
 * 其余的记成投资款（investment）。记下之后不随角色以后怎么改而变——
 * 这笔钱进来时是借的，就一直是借的。
 *
 * 条件都写在语句里，所以它可以和「标记已核验」放进同一批：
 *   只有已核验的现金出资才记；非现金贡献（房子、时间）不走项目账户，不记；
 *   同一项出资已经记过就不再记（数据库那边还有唯一索引拦着）。
 */
export function insertContributionEntryStatement(
  database: D1Database,
  input: NewContributionEntry
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO ledger_entries
         (id, project_id, direction, kind, nature, amount_cents, summary,
          period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id)
       SELECT ?, c.project_id, 'in', 'contribution',
              CASE r.lends WHEN 1 THEN 'loan' ELSE 'investment' END,
              c.amount_cents, ?,
              NULL, c.subject_id, c.id, c.external_id, c.verified_at, ?
         FROM contributions AS c
         JOIN project_participations AS p ON p.id = c.participation_id
         JOIN project_roles AS r ON r.id = p.role_id
        WHERE c.id = ? AND c.project_id = ?
          AND c.status = 'verified' AND c.kind = 'cash' AND c.amount_cents > 0
          AND NOT EXISTS (SELECT 1 FROM ledger_entries AS e WHERE e.contribution_id = c.id)`
    )
    .bind(input.id, input.summary, input.accountId, input.contributionId, input.projectId)
}

/** 台账上「出资到位」的流水合计：项目账户里投入款这一本现在有多少。 */
export async function sumContributionEntries(database: D1Database, projectId: string): Promise<number> {
  const row = await database
    .prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS total
         FROM ledger_entries
        WHERE project_id = ? AND kind = 'contribution' AND direction = 'in'`
    )
    .bind(projectId)
    .first<{ total: number }>()
  // COALESCE(SUM(...), 0) 这条聚合查询恒有一行，一笔都没有时它返回 0。
  // 所以 row 不会是 null，不写兜底分支（DR-017）。
  return (row as { total: number }).total
}
