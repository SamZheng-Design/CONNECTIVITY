/**
 * 整站的测试：从应用入口进来，各功能是否都挂上了、通用处理是否对每个地址都生效。
 */
import { describe, expect, it } from 'vitest'
import { REGISTRY } from '../src/features/blueprint/registry'
import app from '../src/index'
import type { ErrorBody } from '../src/platform/errors'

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

/** 取出页面里全部站内链接，去掉 # 后面的部分。 */
function internalLinks(page: string): string[] {
  return [...page.matchAll(/href="(\/[^"]*)"/g)]
    .map((match) => (match[1] ?? '').split('#')[0] ?? '')
    .filter((path) => path !== '' && !path.startsWith('/static/') && path !== '/favicon.svg')
}

describe('应用入口', () => {
  it('根网址跳到工程图', async () => {
    const response = await app.request('/')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/blueprint')
  })

  it('每个页面都带请求编号，并引用同一份带构建编号的样式', async () => {
    for (const path of BLUEPRINT_PAGES) {
      const response = await app.request(path)
      expect(response.status, path).toBe(200)
      expect(response.headers.get('X-Request-Id'), path).toBeTruthy()
      expect(await response.text(), path).toContain('href="/static/app.css?v=test"')
    }
  })

  it('不存在的页面：返回完整的 404 错误页，页面里的请求编号与响应头一致', async () => {
    const response = await app.request('/no-such-page')
    const page = await response.text()
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(page.startsWith('<!doctype html>')).toBe(true)
    expect(page).toContain('没有找到这个地址。')
    expect(page).toContain(response.headers.get('X-Request-Id') ?? '缺少请求编号')
  })

  it('不存在的接口：返回统一结构的数据，而不是页面', async () => {
    const response = await app.request('/api/no-such-endpoint')
    const body = (await response.json()) as ErrorBody
    expect(response.status).toBe(404)
    expect(body.error.code).toBe('not_found')
    expect(body.error.nextStep.length).toBeGreaterThan(0)
    expect(body.error.requestId).toBe(response.headers.get('X-Request-Id'))
  })
})

describe('全站链接', () => {
  it('工程图每个页面上的每个站内链接都能打开', async () => {
    const targets = new Set<string>()
    for (const path of BLUEPRINT_PAGES) {
      const page = await (await app.request(path)).text()
      for (const link of internalLinks(page)) {
        targets.add(link)
      }
    }
    expect(targets.size).toBeGreaterThan(BLUEPRINT_PAGES.length - 5)

    const broken: string[] = []
    for (const target of targets) {
      const response = await app.request(target)
      if (response.status !== 200 && response.status !== 302) {
        broken.push(`${target} → ${response.status}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('每个模块、系统、流程的页面都至少有一个入口链接指向它', async () => {
    const linked = new Set<string>()
    for (const path of BLUEPRINT_PAGES) {
      const page = await (await app.request(path)).text()
      for (const link of internalLinks(page)) {
        linked.add(link)
      }
    }
    expect(BLUEPRINT_PAGES.filter((path) => !linked.has(path))).toEqual([])
  })
})
