/**
 * 上架审核与内容管理的业务流程。
 *
 * 负责：把要审的东西整理成页面要的内容；下架、恢复的判断。
 * 不负责：SQL（见 moderation.repo.ts）；认出运营人员（见 staff.ts）。
 *
 * **这一块的分寸，比它的代码量重要得多，所以写在最前面。**
 *
 * 平台在这里只有一种权力：**把已经挂出去的东西拿下来。**
 * 没有「审过才准上」这一说——
 *
 *   项目能不能干、条件合不合算，是各方自己在线下谈的事（R13）。
 *   要是开了要约还得等运营点头才看得见，平台就成了审批机关，
 *   而且没人值班的那几天，项目就死在队列里。
 *
 * 那为什么还要有下架：Marketplace 和广场是**平台主动把东西
 * 推到陌生人面前**的橱窗。真冒出一个明显是假的项目、一条纯广告的帖子，
 * 平台的名字就在上面。所以要有拿下来的手，但只有这一只手。
 *
 * 由此派生两条，代码里都看得见：
 *
 *   **默认就是展示，表里只记例外。** 绝大多数项目一辈子不需要运营插手。
 *   **下架必须写理由。** 没有理由的下架，对发起方来说和平台耍脾气没区别。
 */
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import {
  decideListingStatement,
  findPostTitle,
  findProjectName,
  listAllPosts,
  listListings,
  removePostStatement,
  restorePostStatement
} from './moderation.repo'
import type { ListingStatusValue } from './moderation.repo'

/** 内容管理那一页最多列多少条。 */
const POST_LIMIT = 80

/** 一次下架或恢复的结果。 */
export type ModerationResult = { status: 'done' } | { status: 'not_found' } | { status: 'no_change' }

/** 上架审核那一页上的一个项目。 */
export type ListingView = {
  projectId: string
  name: string
  code: string
  stage: string
  initiatorName: string
  openOffers: number
  /** 现在在不在 Marketplace 上。 */
  listed: boolean
  /** 运营动过手没有。没动过时下面两项是 null。 */
  decided: boolean
  reason: string | null
  decidedAt: string | null
}

/** 上架审核那一页的全部内容。 */
export type ListingsView = {
  items: ListingView[]
  /** 被平台下架的有几个。页面上先说这个数——运营关心的是「我拿下来过什么」。 */
  removedCount: number
}

export async function getListings(database: D1Database): Promise<ListingsView> {
  const rows = await listListings(database)
  const items = rows.map((row) => ({
    projectId: row.project_id,
    name: row.project_name,
    code: row.project_code,
    stage: row.stage,
    initiatorName: row.initiator_name,
    openOffers: row.open_offers,
    // 没有这一行 = 正常展示。这就是「默认就是展示」在读取侧的样子。
    listed: row.status !== 'removed',
    decided: row.status !== null,
    reason: row.reason,
    decidedAt: row.decided_at
  }))
  return { items, removedCount: items.filter((item) => !item.listed).length }
}

/**
 * 下架一个项目，或者把下架过的放回去。
 *
 * @param status 'removed' 拿下来；'listed' 放回去
 * @param reason 为什么。两个方向都必须写——放回去也要交代，不然看不出是手误还是改主意
 */
export async function decideListing(
  database: D1Database,
  staff: Viewer,
  projectId: string,
  status: ListingStatusValue,
  reason: string,
  operation: Operation
): Promise<ModerationResult> {
  const name = await findProjectName(database, projectId)
  if (name === null) {
    return { status: 'not_found' }
  }

  const at = operation.now.toISOString()
  await database.batch([
    decideListingStatement(database, {
      projectId,
      status,
      reason,
      at,
      accountId: staff.accountId
    }),
    auditStatement(database, {
      accountId: staff.accountId,
      subjectId: staff.acting.id,
      action: status === 'removed' ? 'admin.listing.remove' : 'admin.listing.restore',
      targetType: 'project',
      targetId: projectId,
      detail: { reason },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return { status: 'done' }
}

/** 内容管理那一页上的一条帖子。 */
export type ModeratedPostView = {
  id: string
  kind: string
  title: string
  body: string
  authorName: string
  /** 发帖人自己关掉了没有。和下架是两回事。 */
  closed: boolean
  /** 平台拿下来了没有。 */
  removed: boolean
  removedReason: string | null
  createdAt: string
}

/** 内容管理那一页的全部内容。 */
export type ContentView = {
  posts: ModeratedPostView[]
  removedCount: number
}

export async function getContent(database: D1Database): Promise<ContentView> {
  const rows = await listAllPosts(database, POST_LIMIT)
  const posts = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    authorName: row.subject_name,
    closed: row.status === 'closed',
    removed: row.removed_at !== null,
    removedReason: row.removed_reason,
    createdAt: row.created_at
  }))
  return { posts, removedCount: posts.filter((post) => post.removed).length }
}

/**
 * 把一条帖子从广场上拿下来，或者放回去。
 *
 * **拿下来写的是 removed_at，不碰 status。**
 * status 是发帖人的地盘（他说「我不找了」）；removed_at 是平台的。
 * 两件事分开记，所以平台放回去之后，帖子回到发帖人原来留下的状态——
 * 他关着的还是关着的，平台没有替他重新打开。
 */
export async function decidePost(
  database: D1Database,
  staff: Viewer,
  postId: string,
  remove: boolean,
  reason: string,
  operation: Operation
): Promise<ModerationResult> {
  const title = await findPostTitle(database, postId)
  if (title === null) {
    return { status: 'not_found' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    remove
      ? removePostStatement(database, { postId, reason, at, accountId: staff.accountId })
      : restorePostStatement(database, { postId, at }),
    auditStatement(database, {
      accountId: staff.accountId,
      subjectId: staff.acting.id,
      action: remove ? 'admin.post.remove' : 'admin.post.restore',
      targetType: 'post',
      targetId: postId,
      detail: { reason },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])

  // 语句带着条件（下架只对还没下架的生效，恢复反之）。一行都没改说明状态本来就对，
  // 不是错误：多半是两位运营同时点了同一个按钮。
  const changed = results[0]
  return changed !== undefined && changed.meta.changes > 0 ? { status: 'done' } : { status: 'no_change' }
}
