/**
 * 认证申请的几种取值，以及它们的中文名称。认证页和运营后台的审核页共用这一份。
 */
import type { MarkShape } from '../../design/ui/Mark'

/** 申请的种类：个人实名、企业认证。 */
export const REQUEST_KINDS = ['person', 'company'] as const
export type RequestKind = (typeof REQUEST_KINDS)[number]

/** 申请的状态：待审核、已通过、已驳回。 */
export const REQUEST_STATUSES = ['pending', 'approved', 'rejected'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

/**
 * 外部核验服务给的结论，只供审核的人参考。
 * unavailable 不是服务给的：提交的时候服务联系不上，照样收下申请，记成这个。
 */
export const PROVIDER_OUTCOMES = ['needs_review', 'matched', 'mismatched', 'unavailable'] as const
export type ProviderOutcome = (typeof PROVIDER_OUTCOMES)[number]

export const REQUEST_KIND_LABELS: Record<RequestKind, string> = {
  person: '个人实名',
  company: '企业认证'
}

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回'
}

/** 状态对应的图形标记：半实心是进行中，实心是完成，叉是没通过。 */
export const REQUEST_STATUS_SHAPES: Record<RequestStatus, MarkShape> = {
  pending: 'half',
  approved: 'solid',
  rejected: 'cross'
}

export const PROVIDER_OUTCOME_LABELS: Record<ProviderOutcome, string> = {
  needs_review: '核验服务没有给出结论，由人工审核',
  matched: '核验服务：姓名与证件号码对得上',
  mismatched: '核验服务：姓名与证件号码对不上',
  unavailable: '提交时核验服务联系不上，由人工审核'
}

/** 证件号码这一项，两种申请各叫什么。 */
export const DOCUMENT_LABELS: Record<RequestKind, string> = {
  person: '居民身份证号码',
  company: '统一社会信用代码'
}

export function isRequestKind(value: string): value is RequestKind {
  return (REQUEST_KINDS as readonly string[]).includes(value)
}

export function isRequestStatus(value: string): value is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(value)
}

export function isProviderOutcome(value: string): value is ProviderOutcome {
  return (PROVIDER_OUTCOMES as readonly string[]).includes(value)
}
