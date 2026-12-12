/**
 * 门槛：一件事要求当前身份达到某个认证级别。没达到时不是简单地拒绝，
 * 而是带他去办下一步（登录，或者认证），并记下原处，办完之后回来。
 * 对应 docs/PRE-SETTING.md 第 3.3 节。全站只有这一处，各功能在自己的入口调用它。
 *
 * 负责：按判定结果带人走，或者放行。
 * 不负责：判定本身（见 src/domain/permissions/access.ts）；哪个动作要求哪个级别（见 src/domain/permissions/actions.ts）。
 */
import type { Context } from 'hono'
import { decideAccess } from '../domain/permissions/access'
import { requiredLevelFor } from '../domain/permissions/actions'
import type { GatedAction } from '../domain/permissions/actions'
import { ACCESS_LEVEL_LABELS } from '../domain/permissions/levels'
import type { AccessLevel } from '../domain/permissions/levels'
import type { AppEnv } from './env'
import { forbiddenError } from './errors'
import { viewerOf } from './http'
import { locationOf, withReturnTo } from './return-to'

/** 门槛把人带去的两个地方。全站导航里“登录”“认证”两个入口的网址取自这里，两边不会写岔。 */
export const GATE_PATHS = {
  /** 登录。 */
  signIn: '/login',
  /** 认证：个人实名、企业认证。 */
  verify: '/verify'
} as const

/**
 * 要求当前身份达到某个级别。
 *
 * 用法：在路由开头写
 *   const blocked = requireLevel(context, 'verified')
 *   if (blocked !== null) return blocked
 *
 * @param required 这件事要求的最低级别
 * @param returnTo 办完之后回到哪里。打开页面时不用传，默认回到当前这一页；
 *                 提交表单时要传那张表单所在的页面，因为“提交”这个网址本身回不去
 * @returns 达到了返回 null；没达到返回一个跳转：去登录，或者去认证
 * @throws AppError 需要“已开户”而当前身份只是“已实名”时。开户的入口随合约功能开放
 */
export function requireLevel(
  context: Context<AppEnv>,
  required: AccessLevel,
  returnTo?: string
): Response | null {
  const viewer = viewerOf(context)
  const actual: AccessLevel = viewer === null ? 'visitor' : viewer.acting.level
  const isRead = context.req.method === 'GET' || context.req.method === 'HEAD'
  const back = returnTo ?? (isRead ? locationOf(context.req.url) : null)
  // 提交表单之后的跳转用 303：浏览器改用 GET 去打开下一页，不会把表单再提交一遍。
  const status = isRead ? 302 : 303
  switch (decideAccess(actual, required)) {
    case 'allowed':
      return null
    case 'sign_in':
      return context.redirect(withReturnTo(GATE_PATHS.signIn, back), status)
    case 'verify':
      return context.redirect(withReturnTo(GATE_PATHS.verify, back), status)
    case 'onboard':
      throw forbiddenError(
        `这件事需要当前身份达到“${ACCESS_LEVEL_LABELS.onboarded}”级别。`,
        '电子签和支付开户随合约功能开放，届时可以办理。'
      )
  }
}

/**
 * 要求当前身份可以做某个动作。动作要求的级别取自动作清单，不在各功能里另写一份。
 * 其余与 requireLevel 相同。
 *
 * @param action 受级别约束的动作，例如 project.create
 * @param returnTo 办完之后回到哪里，含义同 requireLevel
 */
export function requireAction(
  context: Context<AppEnv>,
  action: GatedAction,
  returnTo?: string
): Response | null {
  return requireLevel(context, requiredLevelFor(action), returnTo)
}
