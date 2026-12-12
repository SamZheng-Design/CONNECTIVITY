/**
 * 认证功能的业务流程 · 审核这一侧。由运营后台调用。
 *
 * 负责：列出待审核和审过的申请；通过；驳回。
 * 不负责：后台的页面和网址（见 src/features/admin）。
 *
 * 通过一份申请时，“改申请的状态、把身份升为已实名、写两条操作记录”在同一批里提交：
 * 申请不是被这一次审核通过的，后面几条都不会写入；任何一条失败，整批都不生效。
 */
import { markSubjectVerifiedStatement, maskPhone } from '../auth'
import { isSubjectLevel } from '../../domain/permissions/levels'
import type { SubjectLevel } from '../../domain/permissions/levels'
import { newId } from '../../platform/crypto'
import { runAtomically } from '../../platform/database'
import type { RowProof } from '../../platform/database'
import type { Operation } from '../../platform/operation'
import { auditStatementWhenRowExists } from '../../platform/repo'
import { toIso } from '../../platform/time'
import type { Viewer } from '../../platform/viewer'
import { REQUEST_STATUSES } from './labels'
import type { RequestStatus } from './labels'
import {
  approveRequestStatement,
  countRequestsByStatus,
  findRequestForReview,
  listRequestsForReview,
  rejectRequestStatement
} from './repo'
import type { ReviewRow } from './repo'
import { toRequestSummary } from './service'
import type { RequestSummary } from './service'

/** 一页最多列多少份申请。 */
export const REVIEW_LIST_LIMIT = 200

/** 审核的人看到的一份申请。 */
export type ReviewItem = RequestSummary & {
  /** 这个身份现在在平台上的名称。 */
  subjectName: string
  /** 这个身份现在的认证级别。 */
  subjectLevel: SubjectLevel
  /** 提交人打了码的手机号。 */
  submitterPhoneMasked: string
  /** 是不是审核的人自己提交的。自己提交的不能自己审。 */
  ownSubmission: boolean
}

function toReviewItem(row: ReviewRow, reviewer: Viewer): ReviewItem {
  if (!isSubjectLevel(row.subject_level)) {
    throw new Error(`认证申请 ${row.id} 所属身份的级别不合约定：${row.subject_level}`)
  }
  return {
    ...toRequestSummary(row),
    subjectName: row.subject_name,
    subjectLevel: row.subject_level,
    submitterPhoneMasked: maskPhone(row.submitter_phone),
    ownSubmission: row.submitted_by_account_id === reviewer.accountId
  }
}

/** 各个状态各有多少份申请。 */
export type ReviewCounts = Record<RequestStatus, number>

/** 数一数各个状态各有多少份申请。 */
export async function countReviewQueue(database: D1Database): Promise<ReviewCounts> {
  const counts: ReviewCounts = { pending: 0, approved: 0, rejected: 0 }
  for (const row of await countRequestsByStatus(database)) {
    const status = REQUEST_STATUSES.find((candidate) => candidate === row.status)
    if (status !== undefined) {
      counts[status] = row.total
    }
  }
  return counts
}

/**
 * 列出某个状态的申请。待审核的先来的排前面；审过的最近审的排前面。
 * 访问者不是运营人员时返回空列表。
 */
export async function listReviewQueue(
  database: D1Database,
  status: RequestStatus,
  reviewer: Viewer
): Promise<ReviewItem[]> {
  if (!reviewer.staff) {
    return []
  }
  const rows = await listRequestsForReview(
    database,
    status,
    status === 'pending' ? 'oldestSubmittedFirst' : 'latestReviewedFirst',
    REVIEW_LIST_LIMIT
  )
  return rows.map((row) => toReviewItem(row, reviewer))
}

/** 按编号取一份申请。不存在、或者访问者不是运营人员时返回 null。 */
export async function getReviewItem(
  database: D1Database,
  requestId: string,
  reviewer: Viewer
): Promise<ReviewItem | null> {
  if (!reviewer.staff) {
    return null
  }
  const row = await findRequestForReview(database, requestId)
  return row === null ? null : toReviewItem(row, reviewer)
}

/** 审核的结果。 */
export type ReviewResult =
  | { status: 'done' }
  /** 访问者不是运营人员。 */
  | { status: 'not_staff' }
  | { status: 'not_found' }
  /** 这份申请已经被审过了。 */
  | { status: 'already_reviewed' }
  /** 这份申请是审核的人自己提交的。 */
  | { status: 'own_request' }
  /** 同一个证件已经认证过另一个身份，不能再通过。 */
  | { status: 'document_taken' }

/** 审核之前先看清楚这份申请：不存在、已经审过、是自己提交的，各说各的。 */
async function openRequest(
  database: D1Database,
  reviewer: Viewer,
  requestId: string
): Promise<{ ok: true; row: ReviewRow } | { ok: false; result: ReviewResult }> {
  if (!reviewer.staff) {
    return { ok: false, result: { status: 'not_staff' } }
  }
  const row = await findRequestForReview(database, requestId)
  if (row === null) {
    return { ok: false, result: { status: 'not_found' } }
  }
  if (row.status !== 'pending') {
    return { ok: false, result: { status: 'already_reviewed' } }
  }
  if (row.submitted_by_account_id === reviewer.accountId) {
    return { ok: false, result: { status: 'own_request' } }
  }
  return { ok: true, row }
}

/**
 * 通过一份申请：这个身份升为“已实名”。个人身份的称呼同时换成认证的姓名；企业的名称不变。
 * @param note 审核的人写的备注，可以没有
 */
export async function approveRequest(
  database: D1Database,
  reviewer: Viewer,
  requestId: string,
  note: string | null,
  operation: Operation
): Promise<ReviewResult> {
  const opened = await openRequest(database, reviewer, requestId)
  if (!opened.ok) {
    return opened.result
  }
  const { row } = opened
  const reviewId = newId()
  const nowIso = toIso(operation.now)
  const proof: RowProof = {
    table: 'verification_requests',
    id: requestId,
    where: { column: 'review_id', equals: reviewId }
  }
  const record = {
    accountId: reviewer.accountId,
    subjectId: row.subject_id,
    requestId: operation.requestId,
    occurredAt: operation.now
  }
  const results = await runAtomically(database, [
    approveRequestStatement(database, {
      requestId,
      reviewId,
      reviewerAccountId: reviewer.accountId,
      reviewedAt: nowIso,
      note
    }),
    markSubjectVerifiedStatement(
      database,
      { id: row.subject_id, name: row.kind === 'person' ? row.legal_name : null, nowIso },
      proof
    ),
    auditStatementWhenRowExists(
      database,
      {
        ...record,
        action: 'verification.approved',
        targetType: 'verification_request',
        targetId: requestId,
        detail: { kind: row.kind, reviewId }
      },
      proof
    ),
    auditStatementWhenRowExists(
      database,
      {
        ...record,
        action: 'subject.level_changed',
        targetType: 'subject',
        targetId: row.subject_id,
        detail: { from: 'registered', to: 'verified', verificationRequestId: requestId }
      },
      proof
    )
  ])
  if (results[0]?.meta.changes === 1) {
    return { status: 'done' }
  }
  // 没通过。原因要现查：它可能刚被同时来的另一次审核处理掉；还在待审核的话，就是这个证件已经认证过别的身份。
  const latest = await findRequestForReview(database, requestId)
  return latest !== null && latest.status === 'pending'
    ? { status: 'document_taken' }
    : { status: 'already_reviewed' }
}

/**
 * 驳回一份申请。这个身份的级别不变，可以改了资料再提交。
 * @param note 驳回的原因，已经核对过不为空。申请人会看到它
 */
export async function rejectRequest(
  database: D1Database,
  reviewer: Viewer,
  requestId: string,
  note: string,
  operation: Operation
): Promise<ReviewResult> {
  const opened = await openRequest(database, reviewer, requestId)
  if (!opened.ok) {
    return opened.result
  }
  const reviewId = newId()
  const results = await runAtomically(database, [
    rejectRequestStatement(database, {
      requestId,
      reviewId,
      reviewerAccountId: reviewer.accountId,
      reviewedAt: toIso(operation.now),
      note
    }),
    auditStatementWhenRowExists(
      database,
      {
        accountId: reviewer.accountId,
        subjectId: opened.row.subject_id,
        action: 'verification.rejected',
        targetType: 'verification_request',
        targetId: requestId,
        detail: { kind: opened.row.kind, reviewId },
        requestId: operation.requestId,
        occurredAt: operation.now
      },
      { table: 'verification_requests', id: requestId, where: { column: 'review_id', equals: reviewId } }
    )
  ])
  return results[0]?.meta.changes === 1 ? { status: 'done' } : { status: 'already_reviewed' }
}
