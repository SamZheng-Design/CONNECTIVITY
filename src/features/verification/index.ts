/**
 * 认证功能的对外出口。其他功能只能从这里引用本功能。
 *
 * verificationRoutes   认证页和四个表单的网址
 * VERIFY_PATHS         本功能的网址
 *
 * 下面几样供运营后台使用。审核的业务流程在本功能里，后台只做页面和网址：
 * countReviewQueue、listReviewQueue、getReviewItem   待审核和审过的申请
 * approveRequest、rejectRequest                      通过、驳回
 * reviewNoteSchema、optionalNoteSchema               审核意见的入参结构
 * 各种取值的名称                                     申请的种类、状态、核验结论、证件号码的叫法
 */
export {
  DOCUMENT_LABELS,
  isRequestStatus,
  PROVIDER_OUTCOME_LABELS,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_SHAPES,
  REQUEST_STATUSES
} from './labels'
export type { RequestKind, RequestStatus } from './labels'
export { VERIFY_PATHS } from './paths'
export {
  approveRequest,
  countReviewQueue,
  getReviewItem,
  listReviewQueue,
  rejectRequest,
  REVIEW_LIST_LIMIT
} from './review.service'
export type { ReviewCounts, ReviewItem, ReviewResult } from './review.service'
export { verificationRoutes } from './routes'
export { optionalNoteSchema, reviewNoteSchema } from './schema'
