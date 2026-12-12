/**
 * 操作记录的数据库访问。
 *
 * 负责：生成“追加一条操作记录”的语句；按对象查出它的操作记录。
 * 不负责：什么时候记、记什么（由各功能的 service 决定）。
 *
 * 操作记录只追加：数据库里有触发器拒绝一切修改和删除（见 migrations/0001_audit_logs.sql）。
 * 所以这里没有修改和删除的函数。
 */
import { newId } from './crypto'
import { rowExistsClause } from './database'
import type { RowProof } from './database'
import { toIso } from './time'

/** 一条待写入的操作记录。 */
export type AuditEntry = {
  /** 做这件事的账户。还没登录时为 null，例如请求验证码。 */
  accountId: string | null
  /** 以哪个主体的身份做的。不涉及主体时为 null。 */
  subjectId: string | null
  /** 做了什么，写成“对象.动作”，例如 session.started。 */
  action: string
  /** 对什么做的：对象的种类和编号。 */
  targetType: string
  targetId: string
  /** 补充信息。不得包含验证码、登录凭证这类秘密。 */
  detail: Record<string, string | number | boolean | null>
  /** 这次请求的编号，用来把操作记录和日志对上。 */
  requestId: string
  occurredAt: Date
}

/** 一条已经写入的操作记录。 */
export type AuditRecord = {
  id: string
  occurredAt: string
  accountId: string | null
  subjectId: string | null
  action: string
  targetType: string
  targetId: string
  detail: Record<string, unknown>
  requestId: string
}

type AuditRow = {
  id: string
  occurred_at: string
  account_id: string | null
  subject_id: string | null
  action: string
  target_type: string
  target_id: string
  detail: string
  request_id: string
}

/**
 * 生成“追加一条操作记录”的语句。
 * 返回的是语句而不是直接执行，这样它可以和业务写入放进同一批里整体提交。
 */
export function auditStatement(database: D1Database, entry: AuditEntry): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO audit_logs
         (id, occurred_at, account_id, subject_id, action, target_type, target_id, detail, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      newId(),
      toIso(entry.occurredAt),
      entry.accountId,
      entry.subjectId,
      entry.action,
      entry.targetType,
      entry.targetId,
      JSON.stringify(entry.detail),
      entry.requestId
    )
}

/**
 * 生成“只有当某一行确实存在时，才追加一条操作记录”的语句。
 *
 * 用在“有就不动、没有才新建”的写入后面：把它和那条写入放进同一批，
 * 这一行是本次新建的，记录才会写入；这一行早就有了（本次没有新建），就不记。
 * 凭据里还可以再多核对一列，见 src/platform/database.ts 的 RowProof。
 *
 * 也用在“先记、紧接着删”的写入前面（删掉之后那一行就不在了，没法再拿它当凭据）：
 * 这时删除语句核对的每一个条件，都要有一份凭据对应，否则会出现“没删成、却记了”。
 *
 * @param rows 要核对的那几行。至少一份；有几份时全部成立才记
 * @throws RangeError 表名或列名不合规时。它们是写在代码里的，不合规只可能是程序写错了
 */
export function auditStatementWhenRowExists(
  database: D1Database,
  entry: AuditEntry,
  ...rows: [RowProof, ...RowProof[]]
): D1PreparedStatement {
  const clauses = rows.map(rowExistsClause)
  const exists = {
    sql: clauses.map((clause) => clause.sql).join(' AND '),
    values: clauses.flatMap((clause) => clause.values)
  }
  return database
    .prepare(
      `INSERT INTO audit_logs
         (id, occurred_at, account_id, subject_id, action, target_type, target_id, detail, request_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE ${exists.sql}`
    )
    .bind(
      newId(),
      toIso(entry.occurredAt),
      entry.accountId,
      entry.subjectId,
      entry.action,
      entry.targetType,
      entry.targetId,
      JSON.stringify(entry.detail),
      entry.requestId,
      ...exists.values
    )
}

/**
 * 查出某个对象的全部操作记录，按时间先后排列。
 * @param targetType 对象的种类，例如 session
 * @param targetId 对象的编号
 */
export async function listAuditRecords(
  database: D1Database,
  targetType: string,
  targetId: string
): Promise<AuditRecord[]> {
  const rows = await database
    .prepare(
      `SELECT id, occurred_at, account_id, subject_id, action, target_type, target_id, detail, request_id
         FROM audit_logs
        WHERE target_type = ? AND target_id = ?
        ORDER BY occurred_at, rowid`
    )
    .bind(targetType, targetId)
    .all<AuditRow>()
  return rows.results.map((row) => ({
    id: row.id,
    occurredAt: row.occurred_at,
    accountId: row.account_id,
    subjectId: row.subject_id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    detail: JSON.parse(row.detail) as Record<string, unknown>,
    requestId: row.request_id
  }))
}
