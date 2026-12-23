/**
 * 股东决议（分红、清算）的数据库访问：equity_resolutions、equity_resolution_lines 两张表（迁移 0028）。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 resolutions.service.ts）；怎么算（见 src/domain/terms/capital.ts）。
 *
 * 台账那张表归 repo.ts 读写，这里只多读一样：每个主体已经收回多少借款本金。
 */

export type ResolutionKindValue = 'dividend' | 'liquidation'
export type ResolutionStatusValue = 'proposed' | 'done' | 'void'
/** 这一行凭什么拿钱：principal 收回借款本金；equity 按持股分。 */
export type ResolutionClaimValue = 'principal' | 'equity'
export type ResolutionLineStatusValue = 'pending' | 'confirmed' | 'rejected' | 'paid'

export type ResolutionRow = {
  id: string
  project_id: string
  kind: ResolutionKindValue
  amount_cents: number
  note: string
  status: ResolutionStatusValue
  void_reason: string
  created_at: string
  closed_at: string | null
}

export type ResolutionLineRow = {
  id: string
  resolution_id: string
  project_id: string
  participation_id: string
  subject_id: string
  subject_name: string
  role_name: string
  claim: ResolutionClaimValue
  units: number
  amount_cents: number
  status: ResolutionLineStatusValue
  note: string
  paid_at: string | null
  external_id: string
}

const RESOLUTION_COLUMNS = `id, project_id, kind, amount_cents, note, status, void_reason, created_at, closed_at`

const LINE_COLUMNS = `l.id AS id, l.resolution_id AS resolution_id, l.project_id AS project_id,
              l.participation_id AS participation_id, l.subject_id AS subject_id, s.name AS subject_name,
              l.role_name AS role_name, l.claim AS claim, l.units AS units, l.amount_cents AS amount_cents,
              l.status AS status, l.note AS note, l.paid_at AS paid_at, l.external_id AS external_id`

/** 一个项目的全部决议，新的在前。 */
export async function listResolutions(database: D1Database, projectId: string): Promise<ResolutionRow[]> {
  const result = await database
    .prepare(
      `SELECT ${RESOLUTION_COLUMNS} FROM equity_resolutions
        WHERE project_id = ? ORDER BY created_at DESC, id DESC`
    )
    .bind(projectId)
    .all<ResolutionRow>()
  return result.results
}

/** 还等着股东确认的那一次。同一个项目同一时间最多一次（唯一索引钉着）。 */
export async function findOpenResolution(
  database: D1Database,
  projectId: string
): Promise<ResolutionRow | null> {
  return await database
    .prepare(
      `SELECT ${RESOLUTION_COLUMNS} FROM equity_resolutions WHERE project_id = ? AND status = 'proposed'`
    )
    .bind(projectId)
    .first<ResolutionRow>()
}

/** 一个项目全部决议的各行：先还本金的，再按持股分的。 */
export async function listResolutionLines(
  database: D1Database,
  projectId: string
): Promise<ResolutionLineRow[]> {
  const result = await database
    .prepare(
      `SELECT ${LINE_COLUMNS}
         FROM equity_resolution_lines AS l
         JOIN subjects AS s ON s.id = l.subject_id
        WHERE l.project_id = ?
        ORDER BY CASE l.claim WHEN 'principal' THEN 0 ELSE 1 END, l.role_name, s.name, l.id`
    )
    .bind(projectId)
    .all<ResolutionLineRow>()
  return result.results
}

/** 找一行。不存在或者不属于这个项目时返回 null。 */
export async function findResolutionLine(
  database: D1Database,
  projectId: string,
  lineId: string
): Promise<ResolutionLineRow | null> {
  return await database
    .prepare(
      `SELECT ${LINE_COLUMNS}
         FROM equity_resolution_lines AS l
         JOIN subjects AS s ON s.id = l.subject_id
        WHERE l.id = ? AND l.project_id = ?`
    )
    .bind(lineId, projectId)
    .first<ResolutionLineRow>()
}

/** 每个主体已经收回多少借款本金：台账上性质是「归还本金」的付款，按主体加总。 */
export async function listPrincipalRepaid(
  database: D1Database,
  projectId: string
): Promise<Map<string, number>> {
  const result = await database
    .prepare(
      `SELECT subject_id, SUM(amount_cents) AS cents FROM ledger_entries
        WHERE project_id = ? AND nature = 'principal' GROUP BY subject_id`
    )
    .bind(projectId)
    .all<{ subject_id: string; cents: number }>()
  return new Map(result.results.map((row) => [row.subject_id, row.cents]))
}

/** 提出一次决议。终止了的项目提不了。 */
export function insertResolutionStatement(
  database: D1Database,
  input: {
    id: string
    projectId: string
    kind: ResolutionKindValue
    amountCents: number
    note: string
    accountId: string
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO equity_resolutions
         (id, project_id, kind, amount_cents, note, status, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, 'proposed', ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      input.id,
      input.projectId,
      input.kind,
      input.amountCents,
      input.note,
      input.at,
      input.accountId,
      input.projectId
    )
}

/** 决议里的一行。还本金的那一行不用确认，建出来就是「已确认」。 */
export function insertResolutionLineStatement(
  database: D1Database,
  input: {
    id: string
    resolutionId: string
    projectId: string
    participationId: string
    subjectId: string
    roleName: string
    claim: ResolutionClaimValue
    units: number
    amountCents: number
    note: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO equity_resolution_lines
         (id, resolution_id, project_id, participation_id, subject_id, role_name,
          claim, units, amount_cents, status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      input.id,
      input.resolutionId,
      input.projectId,
      input.participationId,
      input.subjectId,
      input.roleName,
      input.claim,
      input.units,
      input.amountCents,
      input.claim === 'principal' ? 'confirmed' : 'pending',
      input.note
    )
}

/** 股东对自己那一行表态。**只有本人做得了**：条件里带着 subject_id。 */
export function respondLineStatement(
  database: D1Database,
  input: {
    projectId: string
    lineId: string
    subjectId: string
    status: 'confirmed' | 'rejected'
    note: string
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE equity_resolution_lines SET status = ?, note = ?, responded_at = ?
        WHERE id = ? AND project_id = ? AND subject_id = ? AND claim = 'equity'
          AND status IN ('pending', 'confirmed')`
    )
    .bind(input.status, input.note, input.at, input.lineId, input.projectId, input.subjectId)
}

/**
 * 了结一次决议：分完了，或者作废。
 * 条件里不带状态：已经了结的再来一次，触发器整批拒掉（resolutions_closed_is_final）——
 * 同时来的两个执行请求，后到的那个不会付第二遍。
 */
export function closeResolutionStatement(
  database: D1Database,
  input: { resolutionId: string; status: 'done' | 'void'; reason: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(`UPDATE equity_resolutions SET status = ?, void_reason = ?, closed_at = ? WHERE id = ?`)
    .bind(input.status, input.reason, input.at, input.resolutionId)
}

/** 把一行标成已付。付过的再标一次，触发器整批拒掉（resolution_line_is_final）。 */
export function payLineStatement(
  database: D1Database,
  input: { lineId: string; externalId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(`UPDATE equity_resolution_lines SET status = 'paid', paid_at = ?, external_id = ? WHERE id = ?`)
    .bind(input.at, input.externalId, input.lineId)
}
