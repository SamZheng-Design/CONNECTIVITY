/**
 * 请求级别的通用处理。
 *
 * 负责：给每个请求分配编号；把所有错误收拢成统一的输出；拦下从别的网站发来的写入请求；读出当前访问者。
 * 不负责：错误页面长什么样。页面由调用方传入的函数渲染，
 *         因为本目录不能依赖页面层（见 docs/PRE-SETTING.md 第 8.4 节）。
 */
import type { Context, Hono } from 'hono'
import type { AppEnv } from './env'
import { AppError, forbiddenError, internalError, notFoundError, toErrorBody } from './errors'
import type { Operation } from './operation'
import { locationOf } from './return-to'
import type { Viewer, Visit } from './viewer'

/** 把一个错误渲染成整页 HTML 的函数。 */
export type ErrorPageRenderer = (
  context: Context<AppEnv>,
  error: AppError,
  requestId: string
) => Response | Promise<Response>

const REQUEST_ID_HEADER = 'X-Request-Id'
const UNKNOWN_REQUEST_ID = 'unknown'

/** 判断一个路径是不是接口。接口返回数据，其余返回页面。 */
export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/')
}

/**
 * 给每个请求分配编号，并写进响应头。
 * 必须在其他路由之前调用。
 */
export function installRequestId(app: Hono<AppEnv>): void {
  app.use('*', async (context, next) => {
    const requestId = crypto.randomUUID()
    context.set('requestId', requestId)
    await next()
    context.header(REQUEST_ID_HEADER, requestId)
  })
}

/** 只读的请求方法。其余方法都会改动数据。 */
const READ_ONLY_METHODS = ['GET', 'HEAD', 'OPTIONS']
/** 浏览器在每个请求上标明它从哪里发出。这两种是本站页面自己发出的，或用户直接操作的。 */
const TRUSTED_FETCH_SITES = ['same-origin', 'none']

/**
 * 拦下从别的网站发来的写入请求，防止别的网站借用访问者的登录状态替他提交表单。
 * 判断依据是浏览器自动带上的 Sec-Fetch-Site 请求头，页面里的脚本改不了它。
 * 不带这个请求头的请求（旧浏览器、命令行工具）放行：这种情况由登录凭证的 SameSite 设置兜底。
 * 必须在其他路由之前调用。
 */
export function installWriteGuard(app: Hono<AppEnv>): void {
  app.use('*', async (context, next) => {
    const fetchSite = context.req.header('Sec-Fetch-Site')
    const isWrite = !READ_ONLY_METHODS.includes(context.req.method)
    if (isWrite && fetchSite !== undefined && !TRUSTED_FETCH_SITES.includes(fetchSite)) {
      throw forbiddenError('这次提交不是从本站页面发出的，没有执行。', '请回到本站页面重新操作。')
    }
    await next()
  })
}

/**
 * 读出当前登录的访问者。没登录，或者这条路由没有经过登录状态的处理时，返回 null。
 */
export function viewerOf(context: Context<AppEnv>): Viewer | null {
  return context.get('viewer') ?? null
}

/** 取出这次页面访问：谁在看、他在哪一页。交给整页骨架。 */
export function visitOf(context: Context<AppEnv>): Visit {
  return {
    viewer: viewerOf(context),
    location: locationOf(context.req.url),
    unreadCount: context.get('unreadCount') ?? 0
  }
}

/** 取出这次请求作为一次写入操作的环境：请求编号和当前时刻。 */
export function operationOf(context: Context<AppEnv>): Operation {
  return { requestId: context.get('requestId') ?? UNKNOWN_REQUEST_ID, now: new Date() }
}

/**
 * 安装统一的错误处理。
 * 接口路径返回 ErrorBody 结构的数据；其余路径交给 renderErrorPage 渲染成页面。
 * 不是 AppError 的错误一律视为程序问题：记录日志，对外只说"系统出了点问题"。
 */
export function installErrorHandling(app: Hono<AppEnv>, renderErrorPage: ErrorPageRenderer): void {
  const respond = (context: Context<AppEnv>, error: AppError): Response | Promise<Response> => {
    const requestId = context.get('requestId') ?? UNKNOWN_REQUEST_ID
    if (isApiPath(context.req.path)) {
      return context.json(toErrorBody(error, requestId), error.status)
    }
    return renderErrorPage(context, error, requestId)
  }

  app.notFound((context) => respond(context, notFoundError()))

  app.onError((error, context) => {
    if (error instanceof AppError) {
      if (error.code === 'internal') {
        console.error(`[${context.get('requestId') ?? UNKNOWN_REQUEST_ID}]`, error.cause ?? error)
      }
      return respond(context, error)
    }
    console.error(`[${context.get('requestId') ?? UNKNOWN_REQUEST_ID}]`, error)
    return respond(context, internalError(error))
  })
}
