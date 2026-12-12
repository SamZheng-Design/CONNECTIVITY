/**
 * 认证功能的数据库访问。认证申请这张表的 SQL 在这里。
 * 主体、账户两张表归账户功能读写；这里只在查询里顺带读它们的名称、级别、手机号，不写。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts、review.service.ts）。
 */

/** 认证申请的一行。证件号码的摘要不读出来：它只在数据库里用来查重。 */
export type RequestRow = {
  id: string
  subject_id: string
  kind: string
  status: string
  legal_name: string
  document_display: string
  legal_representative: string | null
  provider_name: string
  provider_outcome: string
  submitted_by_account_id: string
  submitted_at: string
  reviewed_at: string | null
  review_note: string | null
  return_to: string | null
}

/** 审核用的一行：申请本身，加上这个身份现在的名称和级别、提交人的手机号。 */
export type ReviewRow = RequestRow & {
  subject_name: string
  subject_level: string
  submitter_phone: string
}

const REQUEST_COLUMNS = `r.id AS id, r.subject_id AS subject_id, r.kind AS kind, r.status AS status,
              r.legal_name AS legal_name, r.document_display AS document_display,
              r.legal_representative AS legal_representative,
              r.provider_name AS provider_name, r.provider_outcome AS provider_outcome,
              r.submitted_by_account_id AS submitted_by_account_id, r.submitted_at AS submitted_at,
              r.reviewed_at AS reviewed_at, r.review_note AS review_note, r.return_to AS return_to`

const REVIEW_SELECT = `SELECT ${REQUEST_COLUMNS},
              s.name AS subject_name, s.level AS subject_level, a.phone AS submitter_phone
         FROM verification_requests AS r
         JOIN subjects AS s ON s.id = r.subject_id
         JOIN accounts AS a ON a.id = r.submitted_by_account_id`

/**
 * 存下一份新的申请。五个条件在同一条语句里核对，全部满足才写入，所以同时来的请求不可能绕过：
 *   这个身份确实是这个种类、而且还是“已注册”；它没有待审核或已通过的申请；
 *   这个证件没有认证过别的身份；这个身份在限定时间内提交的次数还没到上限。
 * 执行结果的 changes 为 1 表示存下了。
 */
export function insertRequestStatement(
  database: D1Database,
  request: {
    id: string
    subjectId: string
    kind: string
    legalName: string
    documentDisplay: string
    documentHash: string
    legalRepresentative: string | null
    providerName: string
    providerOutcome: string
    submittedByAccountId: string
    submittedAt: string
    returnTo: string | null
  },
  limit: { sinceIso: string; maxRequests: number }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO verification_requests
         (id, subject_id, kind, status, legal_name, document_display, document_hash, legal_representative,
          provider_name, provider_outcome, submitted_by_account_id, submitted_at, return_to)
       SELECT ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM subjects WHERE id = ? AND kind = ? AND level = 'registered')
          AND NOT EXISTS (SELECT 1 FROM verification_requests
                           WHERE subject_id = ? AND status IN ('pending', 'approved'))
          AND NOT EXISTS (SELECT 1 FROM verification_requests
                           WHERE kind = ? AND document_hash = ? AND status = 'approved')
          AND (SELECT COUNT(*) FROM verification_requests WHERE subject_id = ? AND submitted_at > ?) < ?`
    )
    .bind(
      request.id,
      request.subjectId,
      request.kind,
      request.legalName,
      request.documentDisplay,
      request.documentHash,
      request.legalRepresentative,
      request.providerName,
      request.providerOutcome,
      request.submittedByAccountId,
      request.submittedAt,
      request.returnTo,
      request.subjectId,
      request.kind,
      request.subjectId,
      request.kind,
      request.documentHash,
      request.subjectId,
      limit.sinceIso,
      limit.maxRequests
    )
}

/** 取一个身份最近的一份申请。从没提交过时返回 null。 */
export async function findLatestRequestForSubject(
  database: D1Database,
  subjectId: string
): Promise<RequestRow | null> {
  return database
    .prepare(
      `SELECT ${REQUEST_COLUMNS}
         FROM verification_requests AS r
        WHERE r.subject_id = ?
        ORDER BY r.submitted_at DESC, r.rowid DESC
        LIMIT 1`
    )
    .bind(subjectId)
    .first<RequestRow>()
}

/** 这个证件是不是已经认证过某个身份。 */
export async function isDocumentApproved(
  database: D1Database,
  kind: string,
  documentHash: string
): Promise<boolean> {
  const row = await database
    .prepare(
      `SELECT 1 AS found FROM verification_requests
        WHERE kind = ? AND document_hash = ? AND status = 'approved'`
    )
    .bind(kind, documentHash)
    .first<{ found: number }>()
  return row !== null
}

/** 按编号取一份申请，供审核。不存在时返回 null。 */
export async function findRequestForReview(database: D1Database, id: string): Promise<ReviewRow | null> {
  return database.prepare(`${REVIEW_SELECT} WHERE r.id = ?`).bind(id).first<ReviewRow>()
}

/** 待审核的按提交的先后排，先来的先审；审过的按审核的时间倒着排，最近审的在前。 */
const REVIEW_ORDER = {
  oldestSubmittedFirst: 'r.submitted_at ASC, r.rowid ASC',
  latestReviewedFirst: 'r.reviewed_at DESC, r.rowid DESC'
} as const

/**
 * 列出某个状态的申请，供审核。
 * @param order 排序方式，只能是 REVIEW_ORDER 里的名字
 * @param limit 最多列多少份
 */
export async function listRequestsForReview(
  database: D1Database,
  status: string,
  order: keyof typeof REVIEW_ORDER,
  limit: number
): Promise<ReviewRow[]> {
  const rows = await database
    .prepare(`${REVIEW_SELECT} WHERE r.status = ? ORDER BY ${REVIEW_ORDER[order]} LIMIT ?`)
    .bind(status, limit)
    .all<ReviewRow>()
  return rows.results
}

/** 各个状态各有多少份申请。没有申请的状态不出现在结果里。 */
export async function countRequestsByStatus(
  database: D1Database
): Promise<{ status: string; total: number }[]> {
  const rows = await database
    .prepare('SELECT status, COUNT(*) AS total FROM verification_requests GROUP BY status')
    .all<{ status: string; total: number }>()
  return rows.results
}

/** 一次审核：哪份申请、这次审核的编号、谁审的、什么时候、写了什么。 */
export type ReviewStamp = {
  requestId: string
  reviewId: string
  reviewerAccountId: string
  reviewedAt: string
  note: string | null
}

/**
 * 通过一份申请。四个条件在同一条语句里核对，全部满足才改：
 *   它还在待审核；审核的人不是提交的人；这个身份还是“已注册”；这个证件没有认证过别的身份。
 * 执行结果的 changes 为 1 表示通过了。之后同一批里的语句靠 review_id 确认申请正是被这一次审核通过的。
 */
export function approveRequestStatement(database: D1Database, stamp: ReviewStamp): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE verification_requests
          SET status = 'approved', review_id = ?, reviewed_by_account_id = ?, reviewed_at = ?, review_note = ?
        WHERE id = ? AND status = 'pending' AND submitted_by_account_id <> ?
          AND EXISTS (SELECT 1 FROM subjects
                       WHERE subjects.id = verification_requests.subject_id AND subjects.level = 'registered')
          AND NOT EXISTS (SELECT 1 FROM verification_requests AS other
                           WHERE other.kind = verification_requests.kind
                             AND other.document_hash = verification_requests.document_hash
                             AND other.status = 'approved')`
    )
    .bind(
      stamp.reviewId,
      stamp.reviewerAccountId,
      stamp.reviewedAt,
      stamp.note,
      stamp.requestId,
      stamp.reviewerAccountId
    )
}

/**
 * 驳回一份申请。它还在待审核、审核的人不是提交的人时才改。
 * 执行结果的 changes 为 1 表示驳回了。
 */
export function rejectRequestStatement(database: D1Database, stamp: ReviewStamp): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE verification_requests
          SET status = 'rejected', review_id = ?, reviewed_by_account_id = ?, reviewed_at = ?, review_note = ?
        WHERE id = ? AND status = 'pending' AND submitted_by_account_id <> ?`
    )
    .bind(
      stamp.reviewId,
      stamp.reviewerAccountId,
      stamp.reviewedAt,
      stamp.note,
      stamp.requestId,
      stamp.reviewerAccountId
    )
}
