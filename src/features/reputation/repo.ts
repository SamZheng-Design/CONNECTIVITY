/**
 * 声誉的数据库访问。
 *
 * 负责：读履约事实、读写互评。
 * 不负责：怎么算分（见 src/domain/reputation）；业务判断（见 service.ts）。
 *
 * **这个文件最该说清楚的一件事：履约事实不存在这里，也不存在任何一张新表。**
 *
 * 它们分散在前面几块积木留下的痕迹里：
 *   contracts.status = 'signed'               签了（B09）
 *   contributions.status = 'verified'         到位了（B11）
 *   contributions.status <> 'verified'        该到位的没到位（B11）
 *   payout_lines.status in confirmed/paid     认了那一笔账（B12）
 *   payout_lines.status = 'disputed'          提了异议
 *
 * 这些行当初是为了把事办成而写下的，不是为了打分而填的。
 * 为打分填的东西会被优化，办事留下的痕迹不会——声誉能站得住，全靠这一点。
 */

/** 一条履约事实，从已有的几张表里读出来。 */
export type PerformanceRow = {
  kind: 'sign' | 'deliver' | 'confirm'
  /** 守约了没有。1 守约，0 失约。SQLite 没有布尔。 */
  kept: number
  project_id: string
}

/**
 * 一个主体的全部履约事实。
 *
 * 三段 UNION ALL，分别对应签约、到位、确认分账。
 *
 * **只数走到分账的项目**：一个项目要是停在半路，谁也没真的交付过什么，
 * 拿它去算守约率等于凭空造样本。所以每一段都要求这个项目至少有一期已结算。
 */
export async function listPerformance(database: D1Database, subjectIds: string[]): Promise<PerformanceRow[]> {
  const slots = subjectIds.map(() => '?').join(', ')
  // 三段都要绑一次主体清单。
  const binds = [...subjectIds, ...subjectIds, ...subjectIds]
  const result = await database
    .prepare(
      `WITH counted AS (
         SELECT DISTINCT project_id FROM settlement_periods WHERE status = 'settled'
       )
       SELECT 'sign' AS kind,
              CASE WHEN c.status = 'signed' THEN 1 ELSE 0 END AS kept,
              c.project_id AS project_id
         FROM contracts AS c
         JOIN counted ON counted.project_id = c.project_id
        WHERE c.subject_id IN (${slots}) AND c.status <> 'void'
       UNION ALL
       SELECT 'deliver' AS kind,
              CASE WHEN n.status = 'verified' THEN 1 ELSE 0 END AS kept,
              n.project_id AS project_id
         FROM contributions AS n
         JOIN counted ON counted.project_id = n.project_id
        WHERE n.subject_id IN (${slots})
       UNION ALL
       SELECT 'confirm' AS kind,
              CASE WHEN l.status IN ('confirmed', 'paid') THEN 1 ELSE 0 END AS kept,
              l.project_id AS project_id
         FROM payout_lines AS l
         JOIN counted ON counted.project_id = l.project_id
        WHERE l.subject_id IN (${slots})`
    )
    .bind(...binds)
    .all<PerformanceRow>()
  return result.results
}

/** 一条互评。 */
export type RatingRow = {
  id: string
  project_id: string
  project_name: string
  rater_subject_id: string
  rater_name: string
  rated_subject_id: string
  category: string
  stars: number
  note: string
  created_at: string
}

const RATING_COLUMNS = `r.id AS id, r.project_id AS project_id, p.name AS project_name,
              r.rater_subject_id AS rater_subject_id, s.name AS rater_name,
              r.rated_subject_id AS rated_subject_id, r.category AS category,
              r.stars AS stars, r.note AS note, r.created_at AS created_at`

/** 一个主体收到的全部互评。 */
export async function listRatingsOf(database: D1Database, subjectIds: string[]): Promise<RatingRow[]> {
  const slots = subjectIds.map(() => '?').join(', ')
  const result = await database
    .prepare(
      `SELECT ${RATING_COLUMNS}
         FROM peer_ratings AS r
         JOIN projects AS p ON p.id = r.project_id
         JOIN subjects AS s ON s.id = r.rater_subject_id
        WHERE r.rated_subject_id IN (${slots})
        ORDER BY r.created_at DESC`
    )
    .bind(...subjectIds)
    .all<RatingRow>()
  return result.results
}

/** 一个项目里的全部互评。用来显示「我已经评过谁」。 */
export async function listRatingsIn(database: D1Database, projectId: string): Promise<RatingRow[]> {
  const result = await database
    .prepare(
      `SELECT ${RATING_COLUMNS}
         FROM peer_ratings AS r
         JOIN projects AS p ON p.id = r.project_id
         JOIN subjects AS s ON s.id = r.rater_subject_id
        WHERE r.project_id = ?
        ORDER BY r.created_at DESC`
    )
    .bind(projectId)
    .all<RatingRow>()
  return result.results
}

/** 一个主体的公开名片要显示的基本信息。 */
export type CardRow = {
  id: string
  name: string
  kind: string
  level: string
  /** 是不是演示主体。0 或 1。 */
  is_demo: number
}

export async function findSubject(database: D1Database, subjectId: string): Promise<CardRow | null> {
  return await database
    .prepare(`SELECT id, name, kind, level, is_demo FROM subjects WHERE id = ?`)
    .bind(subjectId)
    .first<CardRow>()
}

/** 一个主体在哪些项目里担任过什么角色。只列走到分账的项目。 */
export type TrackRow = {
  project_id: string
  project_name: string
  project_code: string
  stage: string
  role_name: string
  category: string
}

export async function listTrack(database: D1Database, subjectId: string): Promise<TrackRow[]> {
  const result = await database
    .prepare(
      `SELECT p.id AS project_id, p.name AS project_name, p.code AS project_code,
              p.stage AS stage, o.name AS role_name, o.category AS category
         FROM project_participations AS t
         JOIN projects AS p ON p.id = t.project_id
         JOIN project_roles AS o ON o.id = t.role_id
        WHERE t.subject_id = ?
          AND EXISTS (
            SELECT 1 FROM settlement_periods
             WHERE project_id = p.id AND status = 'settled'
          )
        ORDER BY p.name, o.name`
    )
    .bind(subjectId)
    .all<TrackRow>()
  return result.results
}

/** 有分账记录的项目数。只有走到分账的项目才计分。 */
export async function countSettledProjects(database: D1Database, subjectIds: string[]): Promise<number> {
  const slots = subjectIds.map(() => '?').join(', ')
  const row = await database
    .prepare(
      `SELECT COUNT(DISTINCT t.project_id) AS n
         FROM project_participations AS t
        WHERE t.subject_id IN (${slots})
          AND EXISTS (
            SELECT 1 FROM settlement_periods
             WHERE project_id = t.project_id AND status = 'settled'
          )`
    )
    .bind(...subjectIds)
    .all<{ n: number }>()
  // COUNT 这条聚合查询恒有一行，不写兜底分支（DR-017）。
  return (row.results[0] as { n: number }).n
}

/** 平台累计：Track record 那一页的几个数。 */
export type PlatformTotals = {
  settled_projects: number
  settled_periods: number
  distributed_cents: number
  subjects: number
}

/**
 * 真实项目和演示项目**分开数**，一次只数一边（docs/PRE-SETTING.md 第 1.6 节）。
 *
 * 这一页回答的是「平台上真的分出过钱吗」。演示项目的分账是为了展示功能跑出来的，
 * 混进来一分钱，这个问题的答案就是假的。所以没有「全部加起来」这个口径。
 */
export async function readPlatformTotals(database: D1Database, demo: boolean): Promise<PlatformTotals> {
  const flag = demo ? 1 : 0
  const row = await database
    .prepare(
      `SELECT
         (SELECT COUNT(DISTINCT d.project_id) FROM settlement_periods AS d
            JOIN projects AS p ON p.id = d.project_id
           WHERE d.status = 'settled' AND p.is_demo = ?) AS settled_projects,
         (SELECT COUNT(*) FROM settlement_periods AS d
            JOIN projects AS p ON p.id = d.project_id
           WHERE d.status = 'settled' AND p.is_demo = ?) AS settled_periods,
         (SELECT COALESCE(SUM(e.amount_cents), 0) FROM ledger_entries AS e
            JOIN projects AS p ON p.id = e.project_id
           WHERE e.kind = 'payout' AND p.is_demo = ?) AS distributed_cents,
         (SELECT COUNT(DISTINCT l.subject_id) FROM payout_lines AS l
            JOIN projects AS p ON p.id = l.project_id
           WHERE p.is_demo = ?) AS subjects`
    )
    .bind(flag, flag, flag, flag)
    .all<PlatformTotals>()
  // 四个标量子查询恒有一行，不写兜底分支（DR-017）。
  return row.results[0] as PlatformTotals
}

/** Track record 上的一个已完成项目。 */
export type CompletedRow = {
  project_id: string
  project_name: string
  project_code: string
  /** 是不是演示项目。0 或 1。 */
  is_demo: number
  periods: number
  distributed_cents: number
  parties: number
}

export async function listCompleted(database: D1Database): Promise<CompletedRow[]> {
  const result = await database
    .prepare(
      `SELECT p.id AS project_id, p.name AS project_name, p.code AS project_code,
              p.is_demo AS is_demo,
              COUNT(DISTINCT d.id) AS periods,
              COALESCE(SUM(l.amount_cents), 0) AS distributed_cents,
              COUNT(DISTINCT l.subject_id) AS parties
         FROM projects AS p
         JOIN settlement_periods AS d ON d.project_id = p.id AND d.status = 'settled'
         LEFT JOIN payout_lines AS l ON l.period_id = d.id
        WHERE p.visibility = 'public'
        GROUP BY p.id
        ORDER BY distributed_cents DESC`
    )
    .all<CompletedRow>()
  return result.results
}

/** 写一条互评；同一个人同一类角色再评一次就改那一行。 */
export type NewRating = {
  id: string
  projectId: string
  raterSubjectId: string
  ratedSubjectId: string
  category: string
  stars: number
  note: string
  at: string
  accountId: string
}

export function upsertRatingStatement(database: D1Database, input: NewRating): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO peer_ratings
         (id, project_id, rater_subject_id, rated_subject_id, category,
          stars, note, created_at, updated_at, created_by_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (project_id, rater_subject_id, rated_subject_id, category)
       DO UPDATE SET stars = excluded.stars, note = excluded.note, updated_at = excluded.updated_at`
    )
    .bind(
      input.id,
      input.projectId,
      input.raterSubjectId,
      input.ratedSubjectId,
      input.category,
      input.stars,
      input.note,
      input.at,
      input.at,
      input.accountId
    )
}

/** 这个项目里承担了角色的人。只服务互评：评价的对象必须真的做过事。 */
export type ParticipantRow = {
  subject_id: string
  subject_name: string
  role_name: string
  category: string
}

export async function listParticipants(database: D1Database, projectId: string): Promise<ParticipantRow[]> {
  const result = await database
    .prepare(
      `SELECT t.subject_id AS subject_id, s.name AS subject_name,
              o.name AS role_name, o.category AS category
         FROM project_participations AS t
         JOIN subjects AS s ON s.id = t.subject_id
         JOIN project_roles AS o ON o.id = t.role_id
        WHERE t.project_id = ?
        ORDER BY o.name, s.name`
    )
    .bind(projectId)
    .all<ParticipantRow>()
  return result.results
}

/** 这个主体是不是这个项目的成员。互评的第一道门。 */
export async function isMemberOf(
  database: D1Database,
  projectId: string,
  subjectId: string
): Promise<boolean> {
  const row = await database
    .prepare(`SELECT 1 AS hit FROM project_members WHERE project_id = ? AND subject_id = ?`)
    .bind(projectId, subjectId)
    .first<{ hit: number }>()
  return row !== null
}
