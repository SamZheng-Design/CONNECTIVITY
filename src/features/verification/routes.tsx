/**
 * 认证功能的网址。
 *
 * GET  /verify                    认证页（需要登录）：当前身份的认证状态和办理入口
 * POST /verify/person             提交个人实名
 * POST /verify/company            提交企业认证
 * POST /verify/operators          授权经办人
 * POST /verify/operators/revoke   撤销经办人
 * POST /verify/onboard            办理开户（模拟的：点一下即视为办完）
 *
 * 表单提交成功后一律跳转（303），所以刷新页面不会重复提交。
 * 表单填错时原页重新显示，带着填过的内容和出错提示，状态码 422。
 * 审核在运营后台（src/features/admin），不在这里。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import {
  authorizeOperator,
  listRepresentatives,
  loginRedirect,
  MAX_OPERATORS_PER_COMPANY,
  phoneSchema,
  revokeOperator
} from '../auth'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { forbiddenError, notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { GATE_PATHS } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import { RETURN_TO_PARAMETER, sanitizeReturnTo, withReturnTo } from '../../platform/return-to'
import type { Viewer } from '../../platform/viewer'
import { getEsignProvider } from '../../providers/esign'
import { getIdentityProvider } from '../../providers/identity'
import { getPaymentProvider } from '../../providers/payment'
import type { CompanyDraft } from './components/CompanyForm'
import type { PersonDraft } from './components/PersonForm'
import { resolveVerifyNotice } from './notices'
import type { VerifyNoticeKey } from './notices'
import { completeOnboarding, getOnboardingState } from './onboard.service'
import type { OnboardingBlock, OnboardingProviders } from './onboard.service'
import { VerifyPage } from './pages/VerifyPage'
import { ONBOARD_STEP, STEP_PARAMETER, VERIFY_PATHS } from './paths'
import { creditCodeSchema, idNumberSchema, legalNameSchema, representativeNameSchema } from './schema'
import { getVerificationState, submitCompanyVerification, submitPersonVerification } from './service'
import type { SubmitBlock, SubmitResult } from './service'

export const verificationRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422
const TOO_MANY_REQUESTS = 429

/** 页面重新显示时，除了当前状态之外要带上的东西。 */
type PageExtras = {
  returnTo: string | null
  notice?: NoticeMessage | null
  person?: PersonDraft
  company?: CompanyDraft
  operator?: { phone: string; error: string }
}

/** 一个回去的地址能不能用：是站内路径，而且不是认证页自己（否则会在认证页原地打转）。 */
function usableReturnTo(value: string | null | undefined): string | null {
  const safe = sanitizeReturnTo(value)
  return safe === null || safe.startsWith(VERIFY_PATHS.verify) ? null : safe
}

/** 办开户要用到的两家外部服务。 */
function onboardingProviders(): OnboardingProviders {
  return { esign: getEsignProvider(), payment: getPaymentProvider() }
}

/** 取出认证页需要的全部数据，输出页面。 */
async function showPage(
  context: Context<AppEnv>,
  viewer: Viewer,
  extras: PageExtras,
  status: 200 | 422 | 429 = 200
): Promise<Response> {
  const database = context.env.DB
  const state = await getVerificationState(database, viewer, getIdentityProvider())
  const representatives = await listRepresentatives(database, viewer)
  return context.html(
    <VerifyPage
      viewer={viewer}
      unreadCount={visitOf(context).unreadCount}
      state={state}
      onboarding={getOnboardingState(viewer, onboardingProviders())}
      representatives={representatives}
      maxOperators={MAX_OPERATORS_PER_COMPANY}
      returnTo={extras.returnTo}
      resumeHref={extras.returnTo ?? usableReturnTo(state.latest?.returnTo)}
      notice={extras.notice}
      person={extras.person}
      company={extras.company}
      operator={extras.operator}
    />,
    status
  )
}

/** 需要登录的表单被没登录的人提交时：带去登录，登录之后到认证页。 */
function loginFirst(context: Context<AppEnv>): Response {
  return context.redirect(withReturnTo(GATE_PATHS.signIn, VERIFY_PATHS.verify), SEE_OTHER)
}

function done(context: Context<AppEnv>, notice: VerifyNoticeKey): Response {
  return context.redirect(appendNotice(VERIFY_PATHS.verify, notice), SEE_OTHER)
}

const BLOCK_NOTICES: Record<SubmitBlock, NoticeMessage> = {
  verified: { tone: 'warning', title: '这个身份已经通过认证，不需要再提交。' },
  pending: { tone: 'warning', title: '这个身份已经有一份申请正在审核，这一次没有提交。' },
  operator: { tone: 'error', title: '只有管理员可以替这家企业提交认证。' },
  person_first: { tone: 'error', title: '先完成你本人的个人实名，再办企业认证。' }
}

const RATE_LIMITED: NoticeMessage = {
  tone: 'warning',
  title: '这个身份提交认证太频繁了。',
  text: '请过一天再试。'
}

const WRONG_IDENTITY: Record<'person' | 'company', NoticeMessage> = {
  person: {
    tone: 'error',
    title: '当前身份是企业，不能办理个人实名。',
    text: '请先从页头右上角切换到你的个人身份。'
  },
  company: {
    tone: 'error',
    title: '当前身份是个人，不能办理企业认证。',
    text: '请先从页头右上角切换到要认证的那家企业。'
  }
}

/**
 * 提交没有成功时，按原因决定页面顶部说什么、用什么状态码。
 * “证件已经被用过”不在这里：那是某一项填的内容的问题，由各自的表单标在那一项上。
 */
function failureOf(
  result: Exclude<SubmitResult, { status: 'submitted' } | { status: 'document_taken' }>,
  kind: 'person' | 'company'
): { notice: NoticeMessage; status: 422 | 429 } {
  switch (result.status) {
    case 'wrong_identity':
      return { notice: WRONG_IDENTITY[kind], status: UNPROCESSABLE }
    case 'blocked':
      return { notice: BLOCK_NOTICES[result.block], status: UNPROCESSABLE }
    case 'rate_limited':
      return { notice: RATE_LIMITED, status: TOO_MANY_REQUESTS }
  }
}

verificationRoutes.get(VERIFY_PATHS.verify, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  const returnTo = usableReturnTo(context.req.query(RETURN_TO_PARAMETER))
  // 被带来办一步、而当前身份其实已经够了（例如刚切换到一个级别够的身份）：直接回到原处。
  // 来办开户的，要已开户才算够；来办认证的，不是“已注册”就算够。
  const level = viewer.acting.level
  const enough =
    context.req.query(STEP_PARAMETER) === ONBOARD_STEP ? level === 'onboarded' : level !== 'registered'
  if (returnTo !== null && enough) {
    return context.redirect(returnTo, 302)
  }
  return showPage(context, viewer, {
    returnTo,
    notice: resolveVerifyNotice(context.req.query(NOTICE_PARAMETER))
  })
})

verificationRoutes.post(VERIFY_PATHS.person, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const returnTo = usableReturnTo(form(RETURN_TO_PARAMETER))
  const legalName = parseField(legalNameSchema, form('legalName'))
  const idNumber = parseField(idNumberSchema, form('idNumber'))
  const draft = (errors: PersonDraft['errors']): PersonDraft => ({
    legalName: form('legalName'),
    idNumber: form('idNumber'),
    errors
  })
  if (!legalName.ok || !idNumber.ok) {
    return showPage(
      context,
      viewer,
      {
        returnTo,
        person: draft({
          ...(legalName.ok ? {} : { legalName: legalName.message }),
          ...(idNumber.ok ? {} : { idNumber: idNumber.message })
        })
      },
      UNPROCESSABLE
    )
  }
  const result = await submitPersonVerification(
    context.env.DB,
    getIdentityProvider(),
    viewer,
    { legalName: legalName.value, idNumber: idNumber.value, returnTo },
    operationOf(context)
  )
  if (result.status === 'submitted') {
    return done(context, 'submitted')
  }
  if (result.status === 'document_taken') {
    return showPage(
      context,
      viewer,
      { returnTo, person: draft({ idNumber: '这个身份证号码已经认证过另一个身份。' }) },
      UNPROCESSABLE
    )
  }
  const failure = failureOf(result, 'person')
  return showPage(context, viewer, { returnTo, notice: failure.notice, person: draft({}) }, failure.status)
})

verificationRoutes.post(VERIFY_PATHS.company, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const returnTo = usableReturnTo(form(RETURN_TO_PARAMETER))
  const creditCode = parseField(creditCodeSchema, form('creditCode'))
  const legalRepresentative = parseField(representativeNameSchema, form('legalRepresentative'))
  const draft = (errors: CompanyDraft['errors']): CompanyDraft => ({
    creditCode: form('creditCode'),
    legalRepresentative: form('legalRepresentative'),
    errors
  })
  if (!creditCode.ok || !legalRepresentative.ok) {
    return showPage(
      context,
      viewer,
      {
        returnTo,
        company: draft({
          ...(creditCode.ok ? {} : { creditCode: creditCode.message }),
          ...(legalRepresentative.ok ? {} : { legalRepresentative: legalRepresentative.message })
        })
      },
      UNPROCESSABLE
    )
  }
  const result = await submitCompanyVerification(
    context.env.DB,
    getIdentityProvider(),
    viewer,
    { creditCode: creditCode.value, legalRepresentative: legalRepresentative.value, returnTo },
    operationOf(context)
  )
  if (result.status === 'submitted') {
    return done(context, 'submitted')
  }
  if (result.status === 'document_taken') {
    return showPage(
      context,
      viewer,
      { returnTo, company: draft({ creditCode: '这个统一社会信用代码已经认证过另一家企业。' }) },
      UNPROCESSABLE
    )
  }
  const failure = failureOf(result, 'company')
  return showPage(context, viewer, { returnTo, notice: failure.notice, company: draft({}) }, failure.status)
})

verificationRoutes.post(VERIFY_PATHS.operators, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const showError = (error: string): Promise<Response> =>
    showPage(context, viewer, { returnTo: null, operator: { phone: form('phone'), error } }, UNPROCESSABLE)

  const phone = parseField(phoneSchema, form('phone'))
  if (!phone.ok) {
    return showError(phone.message)
  }
  const result = await authorizeOperator(context.env.DB, viewer, phone.value, operationOf(context))
  switch (result.status) {
    case 'authorized':
      return done(context, 'operator_added')
    case 'not_company':
      throw forbiddenError('当前身份不是企业，不能授权经办人。', '请先切换到那家企业的身份。')
    case 'not_admin':
      throw forbiddenError('只有管理员可以授权经办人。', '请联系这家企业的管理员。')
    case 'company_unverified':
      throw forbiddenError('企业通过认证之后，才能授权经办人。', '请先办理企业认证。')
    case 'not_eligible':
      return showError('这个手机号还没有注册，或者对方还没有完成个人实名。')
    case 'already_representative':
      return showError('这个人已经是这家企业的代表。')
    case 'limit_reached':
      return showError(`一家企业最多 ${MAX_OPERATORS_PER_COMPANY} 位经办人。`)
  }
})

verificationRoutes.post(VERIFY_PATHS.operatorRevoke, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const representation = parseField(idSchema, form('representation'))
  const result = representation.ok
    ? await revokeOperator(context.env.DB, viewer, representation.value, operationOf(context))
    : { status: 'not_found' as const }
  switch (result.status) {
    case 'revoked':
      return done(context, 'operator_removed')
    case 'not_company':
      throw forbiddenError('当前身份不是企业，不能撤销经办人。', '请先切换到那家企业的身份。')
    case 'not_admin':
      throw forbiddenError('只有管理员可以撤销经办人。', '请联系这家企业的管理员。')
    case 'not_found':
      throw notFoundError()
  }
})

/** 开户没办成时页面顶部说什么。“已经开过户”不在这里：那等于办成了，直接回原处。 */
const ONBOARD_BLOCK_NOTICES: Record<Exclude<OnboardingBlock, 'done'>, NoticeMessage> = {
  unverified: { tone: 'error', title: '先完成认证，再办开户。', text: '级别一级一级升。' },
  operator: { tone: 'error', title: '只有管理员可以替这家企业办理开户。' },
  unavailable: {
    tone: 'warning',
    title: '开户现在办不了。',
    text: '真实的电子签和支付机构开户流程还没有接入。'
  }
}

verificationRoutes.post(VERIFY_PATHS.onboard, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const returnTo = usableReturnTo(form(RETURN_TO_PARAMETER))
  const result = await completeOnboarding(context.env.DB, viewer, onboardingProviders(), operationOf(context))
  // 办成了，或者其实早就办过了：有原处就回原处（他是为了签字、出资、收款才来的），没有就留在认证页。
  if (result.status === 'onboarded' || result.block === 'done') {
    return returnTo === null ? done(context, 'onboarded') : context.redirect(returnTo, SEE_OTHER)
  }
  return showPage(context, viewer, { returnTo, notice: ONBOARD_BLOCK_NOTICES[result.block] }, UNPROCESSABLE)
})
