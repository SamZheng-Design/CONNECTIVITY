import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppEnv } from '../../src/platform/env'
import { AppError, internalError, notFoundError } from '../../src/platform/errors'
import type { ErrorBody } from '../../src/platform/errors'
import {
  installErrorHandling,
  installRequestId,
  installWriteGuard,
  isApiPath,
  operationOf,
  viewerOf,
  visitOf
} from '../../src/platform/http'
import type { Viewer } from '../../src/platform/viewer'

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

/** 搭一个装了写入来源检查的应用。每个地址都回一句“执行了”，用来判断请求有没有被放行。 */
function buildGuardedApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  installRequestId(app)
  installErrorHandling(app, (context, error, requestId) =>
    context.text(`page|${error.code}|${error.message}|${requestId}`, error.status)
  )
  installWriteGuard(app)
  app.all('/form', (context) => context.text('执行了'))
  app.all('/api/form', (context) => context.json({ done: true }))
  return app
}

describe('写入请求的来源检查', () => {
  const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE']

  it('从别的网站发来的写入请求：一律 403，不执行', async () => {
    const app = buildGuardedApp()
    for (const method of WRITE_METHODS) {
      for (const site of ['cross-site', 'same-site']) {
        const response = await app.request('/form', { method, headers: { 'Sec-Fetch-Site': site } })
        const text = await response.text()
        expect(response.status, `${method} ${site}`).toBe(403)
        expect(text, `${method} ${site}`).toContain('page|forbidden|')
        expect(text, `${method} ${site}`).not.toContain('执行了')
      }
    }
  })

  it('本站页面发出的、或者用户直接操作的写入请求：放行', async () => {
    const app = buildGuardedApp()
    for (const method of WRITE_METHODS) {
      for (const site of ['same-origin', 'none']) {
        const response = await app.request('/form', { method, headers: { 'Sec-Fetch-Site': site } })
        expect(response.status, `${method} ${site}`).toBe(200)
        expect(await response.text(), `${method} ${site}`).toBe('执行了')
      }
    }
  })

  it('不带这个请求头的写入请求（旧浏览器、命令行工具）：放行', async () => {
    const response = await buildGuardedApp().request('/form', { method: 'POST' })
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('执行了')
  })

  it('只读的请求不管从哪里来都放行：别的网站可以链接到本站', async () => {
    const app = buildGuardedApp()
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      const response = await app.request('/form', { method, headers: { 'Sec-Fetch-Site': 'cross-site' } })
      expect(response.status, method).toBe(200)
    }
  })

  it('不认识的值按“不是本站发出的”处理，不放行', async () => {
    const response = await buildGuardedApp().request('/form', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'something-new' }
    })
    expect(response.status).toBe(403)
  })

  it('被拦下时告诉用户发生了什么、接下来怎么办；接口路径返回统一结构的数据', async () => {
    const app = buildGuardedApp()
    const page = await app.request('/form', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } })
    expect(await page.text()).toContain('这次提交不是从本站页面发出的，没有执行。')

    const api = await app.request('/api/form', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' }
    })
    const body = (await api.json()) as ErrorBody
    expect(api.status).toBe(403)
    expect(body.error.code).toBe('forbidden')
    expect(body.error.nextStep).toBe('请回到本站页面重新操作。')
    expect(body.error.requestId).toBe(api.headers.get('X-Request-Id'))
  })

  it('被拦下不算程序问题，不写错误日志', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await buildGuardedApp().request('/form', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } })
    expect(logged).not.toHaveBeenCalled()
  })
})

describe('读出当前访问者、这次访问、这次操作', () => {
  const VIEWER: Viewer = {
    accountId: 'account-1',
    sessionId: 'session-1',
    phoneMasked: '138****0000',
    sessionExpiresAt: '2027-01-11T13:30:00.000Z',
    staff: false,
    acting: { id: 'person-1', kind: 'person', name: '测试用户', level: 'registered', scope: 'owner' },
    subjects: [{ id: 'person-1', kind: 'person', name: '测试用户', level: 'registered', scope: 'owner' }]
  }

  /** 搭一个应用：按请求头决定这次请求有没有登录，再把读出来的东西原样返回。 */
  function buildViewerApp(options: { setViewer: boolean; withRequestId: boolean }): Hono<AppEnv> {
    const app = new Hono<AppEnv>()
    if (options.withRequestId) {
      installRequestId(app)
    }
    if (options.setViewer) {
      app.use('*', async (context, next) => {
        context.set('viewer', context.req.header('X-Test-Signed-In') === 'yes' ? VIEWER : null)
        await next()
      })
    }
    app.get('/viewer', (context) => context.json({ viewer: viewerOf(context) }))
    app.get('/visit/*', (context) => context.json(visitOf(context)))
    app.get('/operation', (context) => {
      const operation = operationOf(context)
      return context.json({ requestId: operation.requestId, now: operation.now.toISOString() })
    })
    return app
  }

  it('viewerOf：登录了就是那个访问者，没登录是 null', async () => {
    const app = buildViewerApp({ setViewer: true, withRequestId: true })
    const signedIn = await app.request('/viewer', { headers: { 'X-Test-Signed-In': 'yes' } })
    expect(await signedIn.json()).toEqual({ viewer: VIEWER })
    const anonymous = await app.request('/viewer')
    expect(await anonymous.json()).toEqual({ viewer: null })
  })

  it('viewerOf：这条路由没有经过登录状态的处理时，也是 null，而不是 undefined', async () => {
    const app = buildViewerApp({ setViewer: false, withRequestId: true })
    expect(await (await app.request('/viewer')).json()).toEqual({ viewer: null })
  })

  it('visitOf：带上访问者，以及当前页面的路径和参数；不带域名', async () => {
    const app = buildViewerApp({ setViewer: true, withRequestId: true })
    const response = await app.request('https://example.com/visit/showcase?tab=model&x=1', {
      headers: { 'X-Test-Signed-In': 'yes' }
    })
    // 未读数由 session 中间件填；这条路由没装中间件，所以是 0。
    expect(await response.json()).toEqual({
      viewer: VIEWER,
      location: '/visit/showcase?tab=model&x=1',
      unreadCount: 0
    })

    const anonymous = await app.request('/visit/plain')
    expect(await anonymous.json()).toEqual({ viewer: null, location: '/visit/plain', unreadCount: 0 })
  })

  it('operationOf：请求编号与响应头里的一致，时刻是处理请求的那一刻', async () => {
    const app = buildViewerApp({ setViewer: true, withRequestId: true })
    const before = Date.now()
    const response = await app.request('/operation')
    const after = Date.now()
    const body = (await response.json()) as { requestId: string; now: string }
    expect(body.requestId).toMatch(REQUEST_ID_PATTERN)
    expect(body.requestId).toBe(response.headers.get('X-Request-Id'))
    expect(Date.parse(body.now)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(body.now)).toBeLessThanOrEqual(after)
  })

  it('operationOf：没有安装请求编号时写成 unknown，而不是崩溃', async () => {
    const app = buildViewerApp({ setViewer: false, withRequestId: false })
    const body = (await (await app.request('/operation')).json()) as { requestId: string }
    expect(body.requestId).toBe('unknown')
  })
})

describe('边界情况', () => {
  it('业务代码自己包装成“系统问题”抛出时：照样写日志，日志里是被包装的原始错误', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const original = new Error('第三方服务超时')
    const app = buildApp()
    app.get('/api/wrapped', () => {
      throw internalError(original)
    })

    const response = await app.request('/api/wrapped')
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('第三方服务超时')
    expect(logged).toHaveBeenCalledOnce()
    expect(logged.mock.calls[0]?.[1]).toBe(original)
  })

  it('系统问题没有带原始错误时：日志里记的是这个错误本身', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const bare = new AppError('internal', '对外的说明', '下一步')
    const app = buildApp()
    app.get('/api/bare', () => {
      throw bare
    })

    const response = await app.request('/api/bare')
    expect(response.status).toBe(500)
    expect(logged).toHaveBeenCalledOnce()
    expect(logged.mock.calls[0]?.[1]).toBe(bare)
  })

  it('没有安装请求编号时，错误输出里的编号写成 unknown，而不是崩溃', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const app = new Hono<AppEnv>()
    installErrorHandling(app, (context, error, requestId) =>
      context.text(`page|${error.code}|${requestId}`, error.status)
    )
    app.get('/api/boom', () => {
      throw new Error('出错了')
    })
    app.get('/api/wrapped', () => {
      throw internalError(new Error('出错了'))
    })

    const missing = await app.request('/api/nothing')
    expect(((await missing.json()) as ErrorBody).error.requestId).toBe('unknown')

    const page = await app.request('/nothing')
    expect(await page.text()).toBe('page|not_found|unknown')

    const unexpected = await app.request('/api/boom')
    expect(((await unexpected.json()) as ErrorBody).error.requestId).toBe('unknown')

    const wrapped = await app.request('/api/wrapped')
    expect(((await wrapped.json()) as ErrorBody).error.requestId).toBe('unknown')
    expect(logged.mock.calls.every((call) => call[0] === '[unknown]')).toBe(true)
  })
})
