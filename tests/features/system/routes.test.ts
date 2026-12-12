import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { systemRoutes } from '../../../src/features/system'
import { createTestDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'

let testDatabase: TestDatabase

beforeAll(async () => {
  testDatabase = await createTestDatabase()
})

afterAll(async () => {
  await testDatabase.dispose()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GET /api/health', () => {
  it('数据库连通：返回 200，报告正常，并带上构建编号', async () => {
    const response = await systemRoutes.request('/api/health', {}, { DB: testDatabase.database })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok', buildId: 'test', checks: { database: 'ok' } })
  })

  it('数据库查询抛错：返回 503，报告降级，接口本身不崩溃', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const brokenDatabase = {
      prepare() {
        throw new Error('数据库不可用')
      }
    } as unknown as D1Database

    const response = await systemRoutes.request('/api/health', {}, { DB: brokenDatabase })
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      status: 'degraded',
      buildId: 'test',
      checks: { database: 'failed' }
    })
    expect(logged).toHaveBeenCalledOnce()
  })

  it('数据库应答不符合预期：同样报告降级', async () => {
    const oddDatabase = {
      prepare() {
        return { first: async () => ({ alive: 0 }) }
      }
    } as unknown as D1Database

    const response = await systemRoutes.request('/api/health', {}, { DB: oddDatabase })
    expect(response.status).toBe(503)
  })
})

describe('GET /', () => {
  it('首页上线前，临时跳转到工程图', async () => {
    const response = await systemRoutes.request('/')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/blueprint')
  })
})
