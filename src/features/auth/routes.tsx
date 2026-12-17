/**
 * 账户功能的网址。
 *
 * GET  /login                  登录第一步：填手机号
 * POST /login                  发验证码，然后去第二步
 * GET  /login/code?id=xxx      登录第二步：填验证码
 * POST /login/code             核对验证码并登录；新号码同时注册。之后回到原处
 * POST /logout                 退出登录
 * POST /identity               切换“我现在代表谁”，之后回到原处
 * GET  /me/account             账户与身份页（需要登录）
 * POST /me/account/companies   添加企业
 * POST /me/account/name        改个人身份的称呼
 *
 * 表单提交成功后一律跳转（303），所以刷新页面不会重复提交。
 * 表单填错时原页重新显示，带着填过的内容和出错提示，状态码 422。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import type { AppEnv } from '../../platform/env'
import { forbiddenError, notFoundError } from '../../platform/errors'
import { readForm } from '../../platform/forms'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { RETURN_TO_PARAMETER, sanitizeReturnTo, withReturnTo } from '../../platform/return-to'
import { getSmsProvider } from '../../providers/sms'
import { NOTICE_PARAMETER, resolveNotice, withNotice } from './notices'
import type { PageNotice } from './notices'
import { AccountPage } from './pages/AccountPage'
import { LoginCodePage } from './pages/LoginCodePage'
import { LoginPage } from './pages/LoginPage'
import { AUTH_PATHS } from './paths'
import {
  companyNameSchema,
  idSchema,
  loginCodeSchema,
  parseField,
  personNameSchema,
  phoneSchema
} from './schema'
import { getLoginChallenge, requestLoginCode, signOut, switchIdentity, verifyLoginCode } from './service'
import { endSession, loginRedirect, startSession } from './session'
import { addCompany, MAX_COMPANIES_PER_ACCOUNT, renamePerson } from './subjects.service'

export const authRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422
const TOO_MANY_REQUESTS = 429
const SERVICE_UNAVAILABLE = 503

const RATE_LIMITED: PageNotice = {
  tone: 'warning',
  title: '这个手机号请求验证码太频繁了。',
  text: '请过十分钟再试。之前已经拿到、还没过期的验证码仍然可以用。'
}

const SEND_FAILED: PageNotice = {
  tone: 'error',
  title: '验证码没有发出去。',
  text: '请稍后再试一次。'
}

/** 需要登录的表单被没登录的人提交时：带去登录，登录之后到账户页。 */
function loginFirst(context: Context<AppEnv>): Response {
  return context.redirect(withReturnTo(AUTH_PATHS.login, AUTH_PATHS.account), SEE_OTHER)
}

authRoutes.get(AUTH_PATHS.login, (context) => {
  const returnTo = sanitizeReturnTo(context.req.query(RETURN_TO_PARAMETER))
  if (viewerOf(context) !== null) {
    return context.redirect(returnTo ?? AUTH_PATHS.account, 302)
  }
  return context.html(
    <LoginPage
      visit={visitOf(context)}
      returnTo={returnTo}
      notice={resolveNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

authRoutes.post(AUTH_PATHS.login, async (context) => {
  const form = await readForm(context)
  const returnTo = sanitizeReturnTo(form(RETURN_TO_PARAMETER))
  const phone = parseField(phoneSchema, form('phone'))
  if (!phone.ok) {
    return context.html(
      <LoginPage
        visit={visitOf(context)}
        returnTo={returnTo}
        phone={form('phone')}
        phoneError={phone.message}
      />,
      UNPROCESSABLE
    )
  }
  const result = await requestLoginCode(context.env.DB, getSmsProvider(), phone.value, operationOf(context))
  if (result.status === 'sent') {
    return context.redirect(
      withReturnTo(`${AUTH_PATHS.loginCode}?id=${result.loginCodeId}`, returnTo),
      SEE_OTHER
    )
  }
  const limited = result.status === 'rate_limited'
  return context.html(
    <LoginPage
      visit={visitOf(context)}
      returnTo={returnTo}
      phone={form('phone')}
      notice={limited ? RATE_LIMITED : SEND_FAILED}
    />,
    limited ? TOO_MANY_REQUESTS : SERVICE_UNAVAILABLE
  )
})

authRoutes.get(AUTH_PATHS.loginCode, async (context) => {
  const returnTo = sanitizeReturnTo(context.req.query(RETURN_TO_PARAMETER))
  if (viewerOf(context) !== null) {
    return context.redirect(returnTo ?? AUTH_PATHS.account, 302)
  }
  const id = parseField(idSchema, context.req.query('id') ?? '')
  const challenge = id.ok ? await getLoginChallenge(context.env.DB, id.value, new Date()) : null
  if (challenge === null) {
    throw notFoundError()
  }
  return context.html(<LoginCodePage visit={visitOf(context)} returnTo={returnTo} challenge={challenge} />)
})

authRoutes.post(AUTH_PATHS.loginCode, async (context) => {
  const form = await readForm(context)
  const returnTo = sanitizeReturnTo(form(RETURN_TO_PARAMETER))
  const id = parseField(idSchema, form('id'))
  if (!id.ok) {
    throw notFoundError()
  }
  /** 原页重新显示：验证码现在的状态，加上这一次的出错提示。 */
  const showAgain = async (codeError?: string): Promise<Response> => {
    const challenge = await getLoginChallenge(context.env.DB, id.value, new Date())
    if (challenge === null) {
      throw notFoundError()
    }
    return context.html(
      <LoginCodePage
        visit={visitOf(context)}
        returnTo={returnTo}
        challenge={challenge}
        codeError={codeError}
      />,
      UNPROCESSABLE
    )
  }

  const code = parseField(loginCodeSchema, form('code'))
  if (!code.ok) {
    return showAgain(code.message)
  }
  const result = await verifyLoginCode(
    context.env.DB,
    { loginCodeId: id.value, code: code.value },
    operationOf(context)
  )
  switch (result.status) {
    case 'signed_in':
      startSession(context, result.token, result.expiresAt)
      return context.redirect(
        returnTo ?? (result.created ? withNotice(AUTH_PATHS.account, 'welcome') : AUTH_PATHS.account),
        SEE_OTHER
      )
    case 'wrong_code':
      return showAgain('验证码不对，请核对后重新填写。')
    case 'closed':
      return showAgain()
    case 'not_found':
      throw notFoundError()
  }
})

authRoutes.post(AUTH_PATHS.logout, async (context) => {
  const viewer = viewerOf(context)
  if (viewer !== null) {
    await signOut(context.env.DB, viewer, operationOf(context))
  }
  endSession(context)
  return context.redirect(withNotice(AUTH_PATHS.login, 'signed_out'), SEE_OTHER)
})

authRoutes.post(AUTH_PATHS.identity, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const subject = parseField(idSchema, form('subject'))
  const result = subject.ok
    ? await switchIdentity(context.env.DB, viewer, subject.value, operationOf(context))
    : { status: 'not_allowed' as const }
  if (result.status === 'not_allowed') {
    throw forbiddenError('不能切换到这个身份。', '你只能切换到自己的个人身份，或者你所代表的企业。')
  }
  return context.redirect(sanitizeReturnTo(form(RETURN_TO_PARAMETER)) ?? AUTH_PATHS.account, SEE_OTHER)
})

authRoutes.get(AUTH_PATHS.account, (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  return context.html(
    <AccountPage
      viewer={viewer}
      unreadCount={visitOf(context).unreadCount}
      notice={resolveNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

authRoutes.post(AUTH_PATHS.companies, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const showError = (error: string): Response | Promise<Response> =>
    context.html(
      <AccountPage
        viewer={viewer}
        unreadCount={visitOf(context).unreadCount}
        company={{ value: form('name'), error }}
      />,
      UNPROCESSABLE
    )

  const name = parseField(companyNameSchema, form('name'))
  if (!name.ok) {
    return showError(name.message)
  }
  const result = await addCompany(context.env.DB, viewer, name.value, operationOf(context))
  switch (result.status) {
    case 'created':
      return context.redirect(withNotice(AUTH_PATHS.account, 'company_added'), SEE_OTHER)
    case 'duplicate':
      return showError('你已经添加过同名的企业。')
    case 'limit_reached':
      return showError(`一个账户最多添加 ${MAX_COMPANIES_PER_ACCOUNT} 家企业。`)
  }
})

authRoutes.post(AUTH_PATHS.personName, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginFirst(context)
  }
  const form = await readForm(context)
  const name = parseField(personNameSchema, form('name'))
  if (!name.ok) {
    return context.html(
      <AccountPage
        viewer={viewer}
        unreadCount={visitOf(context).unreadCount}
        rename={{ value: form('name'), error: name.message }}
      />,
      UNPROCESSABLE
    )
  }
  const result = await renamePerson(context.env.DB, viewer, name.value, operationOf(context))
  if (result.status === 'locked') {
    return context.html(
      <AccountPage
        viewer={viewer}
        unreadCount={visitOf(context).unreadCount}
        rename={{ value: form('name'), error: '这个身份已经实名，称呼以认证的姓名为准，不能修改。' }}
      />,
      UNPROCESSABLE
    )
  }
  return context.redirect(
    result.status === 'renamed' ? withNotice(AUTH_PATHS.account, 'renamed') : AUTH_PATHS.account,
    SEE_OTHER
  )
})
