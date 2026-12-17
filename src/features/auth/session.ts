/**
 * 登录状态怎样放进浏览器、怎样从每个请求里读出来。
 *
 * 负责：登录凭证的 Cookie；每个请求开始时认出访问者；没登录时把人带去登录并记下原处。
 * 不负责：凭证的生成和核对（见 service.ts）。
 *
 * 凭证放在 HttpOnly 的 Cookie 里，页面上的脚本读不到它。SameSite=Lax：别的网站发起的表单提交不会带上它。
 */
import type { Context, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { AppEnv } from '../../platform/env'
import { locationOf, withReturnTo } from '../../platform/return-to'
import { AUTH_PATHS } from './paths'
import { getUnreadCount } from '../notifications'
import { resolveViewer } from './service'

/** 登录凭证所在的 Cookie 的名字。 */
export const SESSION_COOKIE = 'dc_session'

/** 这个请求是不是经由 https 到达的。本地用 http 时不能给 Cookie 加 Secure，否则有的浏览器不保存。 */
function isSecureRequest(context: Context<AppEnv>): boolean {
  return context.req.url.startsWith('https:') || context.req.header('X-Forwarded-Proto') === 'https'
}

/**
 * 在每个请求开始时认出访问者，放进请求变量 viewer。
 * 没带登录凭证的请求不访问数据库。必须在各功能的路由之前调用。
 */
export function installSession(app: Hono<AppEnv>): void {
  app.use('*', async (context, next) => {
    const token = getCookie(context, SESSION_COOKIE)
    const viewer = token === undefined ? null : await resolveViewer(context.env.DB, token, new Date())
    context.set('viewer', viewer)
    // 页头上的未读数。消息入口**每一页都有**，所以在这里取一次，
    // 而不是让各功能的路由各查一次——那样总会有人忘记传，那一页的小红点就不见了。
    // 没登录的请求不查这一下。
    context.set('unreadCount', viewer === null ? 0 : await getUnreadCount(context.env.DB, viewer.accountId))
    await next()
  })
}

/** 登录成功后，把登录凭证交给浏览器。 */
export function startSession(context: Context<AppEnv>, token: string, expiresAt: Date): void {
  setCookie(context, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecureRequest(context),
    sameSite: 'Lax',
    path: '/',
    expires: expiresAt
  })
}

/** 退出后，让浏览器丢掉登录凭证。 */
export function endSession(context: Context<AppEnv>): void {
  deleteCookie(context, SESSION_COOKIE, { path: '/', secure: isSecureRequest(context) })
}

/**
 * 把没登录的人带去登录，并记下他现在在哪一页；登录之后回到这一页。
 * 需要登录才能看的页面，在发现访问者是 null 时返回它。
 *
 * 跳转用哪个状态码按请求方法来，和 src/platform/gate.ts 的门槛一致：
 * 打开页面用 302，提交表单用 303——303 会让浏览器改用 GET 去打开登录页，
 * 不会把刚才那份表单再提交一遍。
 */
export function loginRedirect(context: Context<AppEnv>): Response {
  const isRead = context.req.method === 'GET' || context.req.method === 'HEAD'
  return context.redirect(withReturnTo(AUTH_PATHS.login, locationOf(context.req.url)), isRead ? 302 : 303)
}
