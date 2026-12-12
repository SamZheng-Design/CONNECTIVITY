/**
 * 运营后台的网址。只有运营人员能进。
 *
 * GET  /admin                              后台首页
 * GET  /admin/verifications?status=xxx     认证审核 · 列表
 * GET  /admin/verifications/:id            认证审核 · 一份申请
 * POST /admin/verifications/:id/approve    通过
 * POST /admin/verifications/:id/reject     驳回
 *
 * 没登录的人被带去登录；登录了但不是运营人员的，一律返回“页面不存在”，不透露后台里有什么。
 * 表单提交成功后一律跳转（303）；填错时原页重新显示（422）。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import {
  approveRequest,
  getReviewItem,
  isRequestStatus,
  optionalNoteSchema,
  rejectRequest,
  reviewNoteSchema
} from '../verification'
import type { ReviewItem, ReviewResult } from '../verification'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { forbiddenError, notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { GATE_PATHS } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import { withReturnTo } from '../../platform/return-to'
import type { Viewer } from '../../platform/viewer'
import { getIdentityProvider } from '../../providers/identity'
import type { DecisionDraft } from './components/DecisionForms'
import { resolveAdminNotice } from './notices'
import type { AdminNoticeKey } from './notices'
import { AdminHomePage } from './pages/AdminHomePage'
import { ReviewDetailPage } from './pages/ReviewDetailPage'
import { ReviewListPage } from './pages/ReviewListPage'
import { ADMIN_PATHS } from './paths'
import { getAdminHome, getReviewList } from './service'

export const adminRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/**
 * 认出运营人员。
 * @returns 是运营人员时返回他；没登录时返回一个去登录的跳转
 * @throws AppError 登录了但不是运营人员时，按“页面不存在”处理
 */
function staffOrResponse(context: Context<AppEnv>): Viewer | Response {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return context.req.method === 'GET'
      ? loginRedirect(context)
      : context.redirect(withReturnTo(GATE_PATHS.signIn, ADMIN_PATHS.home), SEE_OTHER)
  }
  if (!viewer.staff) {
    throw notFoundError()
  }
  return viewer
}

/** 取出网址里的申请编号对应的那份申请。编号不合规或者没有这份申请时，按“页面不存在”处理。 */
async function loadItem(context: Context<AppEnv>, reviewer: Viewer): Promise<ReviewItem> {
  const id = parseField(idSchema, context.req.param('id') ?? '')
  const item = id.ok ? await getReviewItem(context.env.DB, id.value, reviewer) : null
  if (item === null) {
    throw notFoundError()
  }
  return item
}

const ALREADY_REVIEWED: NoticeMessage = {
  tone: 'warning',
  title: '这份申请已经被审过了，这一次没有执行。',
  text: '可能是另一位运营人员刚刚处理了它。结果见下面。'
}

const DOCUMENT_TAKEN: NoticeMessage = {
  tone: 'error',
  title: '不能通过：同一个证件已经认证过另一个身份。',
  text: '一个证件只能认证一个身份。请驳回这份申请，并写明原因。'
}

/**
 * 审核之后怎么办。成功就跳回这份申请并说一句结果；不成功的几种情况各自处理。
 * @param decision 这一次是通过还是驳回
 */
async function afterReview(
  context: Context<AppEnv>,
  reviewer: Viewer,
  requestId: string,
  result: ReviewResult,
  decision: AdminNoticeKey
): Promise<Response> {
  switch (result.status) {
    case 'done':
      return context.redirect(appendNotice(ADMIN_PATHS.verification(requestId), decision), SEE_OTHER)
    case 'not_staff':
    case 'not_found':
      throw notFoundError()
    case 'own_request':
      throw forbiddenError('这份申请是你自己提交的，不能自己审核。', '请另一位运营人员处理。')
    case 'already_reviewed':
    case 'document_taken': {
      const item = await loadItem(context, reviewer)
      return context.html(
        <ReviewDetailPage
          visit={visitOf(context)}
          item={item}
          simulated={getIdentityProvider().simulated}
          notice={result.status === 'already_reviewed' ? ALREADY_REVIEWED : DOCUMENT_TAKEN}
        />,
        UNPROCESSABLE
      )
    }
  }
}

adminRoutes.get(ADMIN_PATHS.home, async (context) => {
  const staff = staffOrResponse(context)
  if (staff instanceof Response) {
    return staff
  }
  return context.html(<AdminHomePage visit={visitOf(context)} entries={await getAdminHome(context.env.DB)} />)
})

adminRoutes.get(ADMIN_PATHS.verifications, async (context) => {
  const staff = staffOrResponse(context)
  if (staff instanceof Response) {
    return staff
  }
  const requested = context.req.query('status') ?? 'pending'
  if (!isRequestStatus(requested)) {
    throw notFoundError()
  }
  const view = await getReviewList(context.env.DB, requested, staff)
  return context.html(<ReviewListPage visit={visitOf(context)} view={view} />)
})

adminRoutes.get(ADMIN_PATHS.verification(':id'), async (context) => {
  const staff = staffOrResponse(context)
  if (staff instanceof Response) {
    return staff
  }
  const item = await loadItem(context, staff)
  return context.html(
    <ReviewDetailPage
      visit={visitOf(context)}
      item={item}
      simulated={getIdentityProvider().simulated}
      notice={resolveAdminNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

/** 表单填错时，原页重新显示，带着填过的内容和出错提示。 */
async function showDraft(
  context: Context<AppEnv>,
  reviewer: Viewer,
  drafts: { approve?: DecisionDraft; reject?: DecisionDraft }
): Promise<Response> {
  const item = await loadItem(context, reviewer)
  return context.html(
    <ReviewDetailPage
      visit={visitOf(context)}
      item={item}
      simulated={getIdentityProvider().simulated}
      approve={drafts.approve}
      reject={drafts.reject}
    />,
    UNPROCESSABLE
  )
}

adminRoutes.post(ADMIN_PATHS.approve(':id'), async (context) => {
  const staff = staffOrResponse(context)
  if (staff instanceof Response) {
    return staff
  }
  const item = await loadItem(context, staff)
  const form = await readForm(context)
  const note = parseField(optionalNoteSchema, form('note'))
  if (!note.ok) {
    return showDraft(context, staff, { approve: { value: form('note'), error: note.message } })
  }
  const result = await approveRequest(
    context.env.DB,
    staff,
    item.id,
    note.value === '' ? null : note.value,
    operationOf(context)
  )
  return afterReview(context, staff, item.id, result, 'approved')
})

adminRoutes.post(ADMIN_PATHS.reject(':id'), async (context) => {
  const staff = staffOrResponse(context)
  if (staff instanceof Response) {
    return staff
  }
  const item = await loadItem(context, staff)
  const form = await readForm(context)
  const note = parseField(reviewNoteSchema, form('note'))
  if (!note.ok) {
    return showDraft(context, staff, { reject: { value: form('note'), error: note.message } })
  }
  const result = await rejectRequest(context.env.DB, staff, item.id, note.value, operationOf(context))
  return afterReview(context, staff, item.id, result, 'rejected')
})
