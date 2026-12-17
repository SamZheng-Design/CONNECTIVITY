/**
 * 上架审核与内容管理的网址。只有运营人员能进。
 *
 * GET  /admin/listings             上架审核：开着要约的公开项目
 * POST /admin/listings/:projectId  下架一个项目，或把它放回去
 * GET  /admin/content              内容管理：广场上的全部帖子
 * POST /admin/content/:postId      下架一条帖子，或把它放回去
 *
 * 两条 POST 共用一个形状：表单里的 action 是 remove 还是 restore，reason 必填。
 * 理由必填不是客气——当事人看得到这句话，没有它他不知道该改什么。
 *
 * 没登录的人被带去登录；登录了但不是运营人员的，一律返回“页面不存在”。
 * 提交成功一律跳转（303）；理由没写时原页重新显示（422）。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { operationOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { moderationReasonSchema } from './moderation.schema'
import { resolveModerationNotice } from './moderation.notices'
import { MODERATION_PATHS } from './moderation.paths'
import { decideListing, decidePost, getContent, getListings } from './moderation.service'
import { ContentPage } from './pages/ContentPage'
import { ListingsPage } from './pages/ListingsPage'
import { staffOrResponse as staffGuard } from './staff'

export const moderationRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 表单里的那一项：拿下来还是放回去。认不出来的一律当作拿下来之外的另一种，不猜。 */
function wantsRemoval(value: string): boolean {
  return value === 'remove'
}

/** 取出网址里的编号。格式不对就按“页面不存在”处理，不去查库。 */
function idOrNotFound(context: Context<AppEnv>, name: string): string {
  const parsed = parseField(idSchema, context.req.param(name) ?? '')
  if (!parsed.ok) {
    throw notFoundError()
  }
  return parsed.value
}

moderationRoutes.get(MODERATION_PATHS.listings, async (context) => {
  const staff = staffGuard(context, MODERATION_PATHS.listings)
  if (staff instanceof Response) {
    return staff
  }
  return context.html(
    <ListingsPage
      visit={visitOf(context)}
      view={await getListings(context.env.DB)}
      notice={resolveModerationNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

moderationRoutes.post(MODERATION_PATHS.decideListing(':projectId'), async (context) => {
  const staff: Viewer | Response = staffGuard(context, MODERATION_PATHS.listings)
  if (staff instanceof Response) {
    return staff
  }
  const projectId = idOrNotFound(context, 'projectId')
  const form = await readForm(context)
  const reason = parseField(moderationReasonSchema, form('reason'))
  if (!reason.ok) {
    // 理由没写就什么都不做，原页重新显示。
    return context.html(
      <ListingsPage
        visit={visitOf(context)}
        view={await getListings(context.env.DB)}
        notice={{ tone: 'error', title: '要写明理由。', text: reason.message }}
      />,
      UNPROCESSABLE
    )
  }

  const remove = wantsRemoval(form('action'))
  const result = await decideListing(
    context.env.DB,
    staff,
    projectId,
    remove ? 'removed' : 'listed',
    reason.value,
    operationOf(context)
  )
  if (result.status === 'not_found') {
    throw notFoundError()
  }
  return context.redirect(
    appendNotice(MODERATION_PATHS.listings, remove ? 'listing_removed' : 'listing_restored'),
    SEE_OTHER
  )
})

moderationRoutes.get(MODERATION_PATHS.content, async (context) => {
  const staff = staffGuard(context, MODERATION_PATHS.content)
  if (staff instanceof Response) {
    return staff
  }
  return context.html(
    <ContentPage
      visit={visitOf(context)}
      view={await getContent(context.env.DB)}
      notice={resolveModerationNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

moderationRoutes.post(MODERATION_PATHS.decidePost(':postId'), async (context) => {
  const staff: Viewer | Response = staffGuard(context, MODERATION_PATHS.content)
  if (staff instanceof Response) {
    return staff
  }
  const postId = idOrNotFound(context, 'postId')
  const form = await readForm(context)
  const reason = parseField(moderationReasonSchema, form('reason'))
  if (!reason.ok) {
    return context.html(
      <ContentPage
        visit={visitOf(context)}
        view={await getContent(context.env.DB)}
        notice={{ tone: 'error', title: '要写明理由。', text: reason.message }}
      />,
      UNPROCESSABLE
    )
  }

  const remove = wantsRemoval(form('action'))
  const result = await decidePost(context.env.DB, staff, postId, remove, reason.value, operationOf(context))
  if (result.status === 'not_found') {
    throw notFoundError()
  }
  // 状态本来就对（多半是两位运营同时点了同一个按钮）：如实说这一次什么都没改。
  const notice = result.status === 'no_change' ? 'no_change' : remove ? 'post_removed' : 'post_restored'
  return context.redirect(appendNotice(MODERATION_PATHS.content, notice), SEE_OTHER)
})
