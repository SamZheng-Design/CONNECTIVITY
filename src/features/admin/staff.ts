/**
 * 认出运营人员。后台的每个网址开头都调用它，认证审核和模板管理共用这一份。
 *
 * 负责：是运营人员就放行；没登录的带去登录；登录了但不是运营人员的，按“页面不存在”处理。
 * 不负责：某个栏目自己的事。
 *
 * 登录了却不是运营人员时返回“页面不存在”而不是“没有权限”，是为了不透露后台里有什么。
 */
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { GATE_PATHS } from '../../platform/gate'
import { viewerOf } from '../../platform/http'
import { withReturnTo } from '../../platform/return-to'
import type { Viewer } from '../../platform/viewer'

const SEE_OTHER = 303

/**
 * @param returnTo 没登录时，登录之后回到哪一页。提交表单时要传那张表单所在的页面
 * @returns 是运营人员时返回他；没登录时返回一个去登录的跳转
 * @throws AppError 登录了但不是运营人员时，按“页面不存在”处理
 */
export function staffOrResponse(context: Context<AppEnv>, returnTo: string): Viewer | Response {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return context.req.method === 'GET'
      ? loginRedirect(context)
      : context.redirect(withReturnTo(GATE_PATHS.signIn, returnTo), SEE_OTHER)
  }
  if (!viewer.staff) {
    throw notFoundError()
  }
  return viewer
}
