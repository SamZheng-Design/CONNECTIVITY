/**
 * 运营后台的业务流程。
 *
 * 负责：把后台首页和认证审核列表需要的内容整理好。
 * 不负责：审核本身（业务流程在认证功能里，见 src/features/verification 的 review.service.ts）。
 */
import { countReviewQueue, listReviewQueue, REQUEST_STATUS_LABELS, REQUEST_STATUSES } from '../verification'
import type { RequestStatus, ReviewCounts, ReviewItem } from '../verification'
import type { Viewer } from '../../platform/viewer'
import { ADMIN_PATHS } from './paths'
import { ADMIN_SECTIONS } from './sections'
import type { AdminSection } from './sections'

/** 后台首页上的一个栏目：栏目本身，加上现在有多少件事等着处理。 */
export type AdminHomeEntry = AdminSection & {
  /** 等着处理的件数。这个栏目没有“待处理”这个说法、或者还没开放时为 null。 */
  waiting: number | null
}

/** 后台首页需要的全部数据。 */
export async function getAdminHome(database: D1Database): Promise<AdminHomeEntry[]> {
  const counts = await countReviewQueue(database)
  return ADMIN_SECTIONS.map((section) => ({
    ...section,
    waiting: section.key === 'verifications' ? counts.pending : null
  }))
}

/** 认证审核列表上的一个页签。 */
export type ReviewTab = {
  status: RequestStatus
  label: string
  href: string
  count: number
  active: boolean
}

/** 认证审核列表需要的全部数据。 */
export type ReviewListView = {
  status: RequestStatus
  tabs: ReviewTab[]
  items: ReviewItem[]
  counts: ReviewCounts
}

/** 某个状态的列表的网址。待审核是默认的，不带参数。 */
export function reviewListHref(status: RequestStatus): string {
  return status === 'pending' ? ADMIN_PATHS.verifications : `${ADMIN_PATHS.verifications}?status=${status}`
}

/**
 * 取认证审核列表。
 * @param status 看哪个状态的申请
 * @param reviewer 当前的运营人员
 */
export async function getReviewList(
  database: D1Database,
  status: RequestStatus,
  reviewer: Viewer
): Promise<ReviewListView> {
  const counts = await countReviewQueue(database)
  const items = await listReviewQueue(database, status, reviewer)
  return {
    status,
    counts,
    items,
    tabs: REQUEST_STATUSES.map((candidate) => ({
      status: candidate,
      label: REQUEST_STATUS_LABELS[candidate],
      href: reviewListHref(candidate),
      count: counts[candidate],
      active: candidate === status
    }))
  }
}
