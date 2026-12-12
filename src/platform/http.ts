/**
 * 请求级别的通用处理。
 *
 * 负责：给每个请求分配编号；把所有错误收拢成统一的输出。
 * 不负责：错误页面长什么样。页面由调用方传入的函数渲染，
 *         因为本目录不能依赖页面层（见 docs/PRE-SETTING.md 第 8.4 节）。
 */
import type { Context, Hono } from 'hono'
import type { AppEnv } from './env'
import { AppError, internalError, notFoundError, toErrorBody } from './errors'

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
