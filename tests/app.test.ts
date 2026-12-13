/**
 * 整站的测试：从应用入口进来，各功能是否都挂上了、通用处理是否对每个地址都生效。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REGISTRY } from '../src/features/blueprint/registry'
import app from '../src/index'
import type { ErrorBody } from '../src/platform/errors'
import { createMigratedDatabase } from './support/database'
import type { TestDatabase } from './support/database'

/**
 * 有些页面要读数据库（例如生意库）。这里给一个执行过全部迁移的空库：
 * 库是空的，但表都在，页面显示的是空状态，仍然应当正常打开。
 */
let testDatabase: TestDatabase
let env: { DB: D1Database }

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

/** 工程图的全部页面地址。 */
const BLUEPRINT_PAGES: string[] = [
  '/blueprint',
  '/blueprint/flows',
  '/blueprint/rules',
  '/blueprint/bricks',
  ...REGISTRY.systems.map((system) => `/blueprint/systems/${system.id}`),
  ...REGISTRY.modules.map((module) => `/blueprint/modules/${module.id}`),
  ...REGISTRY.flows.map((flow) => `/blueprint/flows/${flow.id}`)
]

/**
 * 不登录就能打开的全部页面地址：平台首页、登录页、组件陈列页、工程图各页。每新增一个页面，加进这里。
 * 需要登录或需要数据库的页面（登录第二步、账户页）在各功能自己的测试里覆盖。
 */
const ALL_PAGES: string[] = ['/', '/login', '/showcase', ...BLUEPRINT_PAGES]

/** 去掉网址里的参数，只留路径。 */
function pathOf(link: string): string {
  return link.split('?')[0] ?? ''
}

/** 取出页面里全部站内链接，去掉 # 后面的部分。 */
function internalLinks(page: string): string[] {
  return [...page.matchAll(/href="(\/[^"]*)"/g)]
    .map((match) => (match[1] ?? '').split('#')[0] ?? '')
    .filter((path) => path !== '' && !path.startsWith('/static/') && path !== '/favicon.svg')
}

describe('应用入口', () => {
  it('根网址打开的是平台首页，不是工程图，也不跳转', async () => {
    const response = await app.request('/', {}, env)
    const page = await response.text()
    expect(response.status).toBe(200)
    expect(response.headers.get('location')).toBeNull()
    expect(page).toContain('<title>首页 · DeepConnect</title>')
    expect(page).toContain('data-block="home/Intro"')
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).not.toContain('data-block="blueprint/')
    expect(page).not.toContain('产品结构总览')
  })

  it('工程图是内部工具：给访问者看的页面上只有页脚的“开发期入口”指向它，页头和正文里没有', async () => {
    // 组件陈列页不在此列：它自己也是内部页面，上面有一个指向工程图的链接样品。
    for (const path of ['/', '/login']) {
      const page = await (await app.request(path, {}, env)).text()
      const footerStart = page.indexOf('data-block="layouts/SiteFooter"')
      expect(footerStart, path).toBeGreaterThan(-1)
      expect(page.slice(0, footerStart), path).not.toContain('href="/blueprint')
      expect(page.slice(footerStart), path).toContain('href="/blueprint"')
    }
  })

  it('工程图自己写明是内部工具，并有回平台首页的链接', async () => {
    const page = await (await app.request('/blueprint', {}, env)).text()
    expect(page).toContain('工程图 · 内部工具')
    expect(page).toContain('<a href="/" ')
    expect(page).toContain('平台首页')
  })

  it('每个页面都带请求编号，引用同一份带构建编号的样式，并带上调试开关', async () => {
    for (const path of ALL_PAGES) {
      const response = await app.request(path, {}, env)
      const page = await response.text()
      expect(response.status, path).toBe(200)
      expect(response.headers.get('X-Request-Id'), path).toBeTruthy()
      expect(page, path).toContain('href="/static/app.css?v=test"')
      expect(page, path).toContain('src="/static/islands/layouts/debug.js?v=test"')
    }
  })

  it('每个页面至少有一个带名字的功能块，供调试开关显示', async () => {
    for (const path of ALL_PAGES) {
      const page = await (await app.request(path, {}, env)).text()
      expect(page, path).toMatch(/data-block="[a-z]+\/[A-Za-z]+"/)
    }
  })

  it('功能块名字里斜杠前面的部分，都是真实存在的功能目录或页面外壳', async () => {
    const owners = new Set<string>()
    for (const path of [...ALL_PAGES, '/no-such-page']) {
      const page = await (await app.request(path, {}, env)).text()
      for (const match of page.matchAll(/data-block="([a-z]+)\//g)) {
        owners.add(match[1] ?? '')
      }
    }
    const known = ['layouts', ...REGISTRY.modules.map((module) => module.directory.split('/').pop() ?? '')]
    expect([...owners].filter((owner) => !known.includes(owner))).toEqual([])
    expect([...owners]).toEqual(expect.arrayContaining(['auth', 'blueprint', 'home', 'layouts', 'showcase']))
  })

  it('没带登录凭证的请求不访问数据库：没有数据库也能打开页面', async () => {
    // 这里的请求都没有传运行环境。只要有一处去读数据库，就会报错而不是返回 200。
    for (const path of ['/', '/showcase', '/login', '/blueprint']) {
      expect((await app.request(path, {}, env)).status, path).toBe(200)
    }
  })

  it('从别的网站发来的写入请求被拦下，而且拦在认访问者之前：不读数据库，不执行任何操作', async () => {
    for (const path of ['/login', '/logout', '/identity', '/me/account/companies', '/no-such-page']) {
      const response = await app.request(path, {
        method: 'POST',
        headers: { 'Sec-Fetch-Site': 'cross-site', cookie: 'dc_session=whatever' }
      })
      const page = await response.text()
      expect(response.status, path).toBe(403)
      expect(page, path).toContain('这次提交不是从本站页面发出的，没有执行。')
      expect(page, path).toContain(response.headers.get('X-Request-Id') ?? '缺少请求编号')
      expect(response.headers.get('set-cookie'), path).toBeNull()
    }
  })

  it('从别的网站发来的写入请求打到接口上：返回统一结构的数据', async () => {
    const response = await app.request('/api/anything', {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'cross-site' }
    })
    expect(response.status).toBe(403)
    expect(((await response.json()) as ErrorBody).error.code).toBe('forbidden')
  })

  it('需要登录的页面：没登录时被带去登录，并记下原处', async () => {
    const response = await app.request('/me/account', {}, env)
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/login?next=%2Fme%2Faccount')
  })

  it('不存在的页面：返回完整的 404 错误页，页面里的请求编号与响应头一致', async () => {
    const response = await app.request('/no-such-page', {}, env)
    const page = await response.text()
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(page.startsWith('<!doctype html>')).toBe(true)
    expect(page).toContain('没有找到这个地址。')
    expect(page).toContain(response.headers.get('X-Request-Id') ?? '缺少请求编号')
  })

  it('不存在的接口：返回统一结构的数据，而不是页面', async () => {
    const response = await app.request('/api/no-such-endpoint', {}, env)
    const body = (await response.json()) as ErrorBody
    expect(response.status).toBe(404)
    expect(body.error.code).toBe('not_found')
    expect(body.error.nextStep.length).toBeGreaterThan(0)
    expect(body.error.requestId).toBe(response.headers.get('X-Request-Id'))
  })
})

describe('全站链接', () => {
  it('每个页面上的每个站内链接都能打开', async () => {
    const targets = new Set<string>()
    for (const path of ALL_PAGES) {
      const page = await (await app.request(path, {}, env)).text()
      for (const link of internalLinks(page)) {
        targets.add(link)
      }
    }
    expect(targets.size).toBeGreaterThan(BLUEPRINT_PAGES.length - 5)

    const broken: string[] = []
    for (const target of targets) {
      const response = await app.request(target, {}, env)
      if (response.status !== 200 && response.status !== 302) {
        broken.push(`${target} → ${response.status}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('每个页面都至少有一个来自别的页面的入口链接指向它', async () => {
    const linked = new Set<string>()
    for (const path of ALL_PAGES) {
      const page = await (await app.request(path, {}, env)).text()
      for (const link of internalLinks(page)) {
        // 页面指向自己的链接不算入口；带参数的链接（例如登录带着回去的地址）按路径算。
        if (pathOf(link) !== path) {
          linked.add(pathOf(link))
        }
      }
    }
    expect(ALL_PAGES.filter((path) => !linked.has(path))).toEqual([])
  })
})
