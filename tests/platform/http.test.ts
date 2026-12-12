import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppEnv } from '../../src/platform/env'
import { notFoundError } from '../../src/platform/errors'
import type { ErrorBody } from '../../src/platform/errors'
import { installErrorHandling, installRequestId, isApiPath } from '../../src/platform/http'

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** 搭一个最小的应用：装上请求编号和错误处理，再放几个会成功、会出错的地址。 */
function buildApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  installRequestId(app)
  installErrorHandling(app, (context, error, requestId) =>
    context.text(`page|${error.code}|${error.message}|${requestId}`, error.status)
  )
  app.get('/ok', (context) => context.text(context.get('requestId')))
  app.get('/api/ok', (context) => context.json({ requestId: context.get('requestId') }))
  app.get('/known', () => {
    throw notFoundError()
  })
  app.get('/api/known', () => {
    throw notFoundError()
  })
  app.get('/boom', () => {
    throw new Error('内部细节：表 accounts 不存在')
  })
  app.get('/api/boom', () => {
    throw new Error('内部细节：表 accounts 不存在')
  })
  return app
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('isApiPath', () => {
  it('只有 /api 和 /api/ 开头的路径是接口', () => {
    expect(isApiPath('/api')).toBe(true)
    expect(isApiPath('/api/health')).toBe(true)
    expect(isApiPath('/apiary')).toBe(false)
    expect(isApiPath('/blueprint/api')).toBe(false)
    expect(isApiPath('/')).toBe(false)
  })
})

describe('请求编号', () => {
  it('每个请求有一个编号，处理过程中拿到的和响应头里的是同一个', async () => {
    const response = await buildApp().request('/ok')
    const header = response.headers.get('X-Request-Id')
    expect(header).toMatch(REQUEST_ID_PATTERN)
    expect(await response.text()).toBe(header)
  })

  it('两次请求的编号不同', async () => {
    const app = buildApp()
    const first = await app.request('/ok')
    const second = await app.request('/ok')
    expect(first.headers.get('X-Request-Id')).not.toBe(second.headers.get('X-Request-Id'))
  })
})

describe('统一的错误输出', () => {
  it('接口地址不存在：返回 404 和统一结构，响应头和内容里的请求编号一致', async () => {
    const response = await buildApp().request('/api/nothing-here')
    const body = (await response.json()) as ErrorBody
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(body.error.code).toBe('not_found')
    expect(body.error.requestId).toMatch(REQUEST_ID_PATTERN)
    expect(body.error.requestId).toBe(response.headers.get('X-Request-Id'))
  })

  it('页面地址不存在：交给页面渲染函数，状态码是 404', async () => {
    const response = await buildApp().request('/nothing-here')
    const [kind, code, , requestId] = (await response.text()).split('|')
    expect(response.status).toBe(404)
    expect(kind).toBe('page')
    expect(code).toBe('not_found')
    expect(requestId).toBe(response.headers.get('X-Request-Id'))
  })

  it('业务代码主动抛出的错误：按它自己的代码和状态码输出', async () => {
    const app = buildApp()
    const pageResponse = await app.request('/known')
    const apiResponse = await app.request('/api/known')
    expect(pageResponse.status).toBe(404)
    expect(await pageResponse.text()).toContain('page|not_found|')
    expect(apiResponse.status).toBe(404)
    expect(((await apiResponse.json()) as ErrorBody).error.code).toBe('not_found')
  })

  it('意料之外的错误：对外只说系统出了问题，不泄露内部细节；原始错误连同请求编号进日志', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = buildApp()

    const apiResponse = await app.request('/api/boom')
    const apiText = await apiResponse.text()
    expect(apiResponse.status).toBe(500)
    expect((JSON.parse(apiText) as ErrorBody).error.code).toBe('internal')
    expect(apiText).not.toContain('accounts')

    const pageResponse = await app.request('/boom')
    const pageText = await pageResponse.text()
    expect(pageResponse.status).toBe(500)
    expect(pageText).toContain('page|internal|')
    expect(pageText).not.toContain('accounts')

    expect(logged).toHaveBeenCalledTimes(2)
    const [prefix, original] = logged.mock.calls[0] ?? []
    expect(prefix).toBe(`[${apiResponse.headers.get('X-Request-Id')}]`)
    expect(original).toBeInstanceOf(Error)
    expect((original as Error).message).toContain('accounts')
  })

  it('找不到地址不算程序问题，不写错误日志', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await buildApp().request('/api/known')
    await buildApp().request('/nothing-here')
    expect(logged).not.toHaveBeenCalled()
  })
})
