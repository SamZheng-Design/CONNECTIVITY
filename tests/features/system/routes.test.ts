/**
 * 系统状态功能的网址测试。
 *
 * 健康检查看两件事：数据库能不能连通；应当有的表是不是都在（迁移有没有执行）。
 * 这里用的是 wrangler 在本机启动的真实 D1：一个执行过全部迁移的库，一个空库。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { systemRoutes } from '../../../src/features/system'
import { listTableNames, pingDatabase } from '../../../src/features/system/repo'
import { checkHealth } from '../../../src/features/system/service'
import { REQUIRED_TABLES } from '../../../src/platform/tables'
import { createMigratedDatabase, createTestDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'

let migrated: TestDatabase
let empty: TestDatabase

beforeAll(async () => {
  migrated = await createMigratedDatabase()
  empty = await createTestDatabase()
})

afterAll(async () => {
  await migrated.dispose()
  await empty.dispose()
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** 一个连得上、但读表清单时抛错的数据库。 */
function databaseFailingOnTableList(): D1Database {
  return {
    prepare(sql: string) {
      if (sql.includes('sqlite_master')) {
        throw new Error('读不了表清单')
      }
      return { first: async () => ({ alive: 1 }) }
    }
  } as unknown as D1Database
}

describe('GET /api/health', () => {
  it('数据库连通、表都在：返回 200，报告正常，并带上构建编号', async () => {
    const response = await systemRoutes.request('/api/health', {}, { DB: migrated.database })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      status: 'ok',
      buildId: 'test',
      checks: { database: 'ok', schema: 'ok' },
      missingTables: []
    })
  })

  it('数据库连通、但迁移没有执行：返回 503，并列出缺少的每一张表', async () => {
    const response = await systemRoutes.request('/api/health', {}, { DB: empty.database })
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      status: 'degraded',
      buildId: 'test',
      checks: { database: 'ok', schema: 'failed' },
      missingTables: [...REQUIRED_TABLES]
    })
  })

  it('只缺一张表：也算不正常，并且只列出缺的那一张', async () => {
    const partial = await createMigratedDatabase()
    try {
      await partial.database.prepare('DROP TABLE sessions').run()
      const response = await systemRoutes.request('/api/health', {}, { DB: partial.database })
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({
        status: 'degraded',
        buildId: 'test',
        checks: { database: 'ok', schema: 'failed' },
        missingTables: ['sessions']
      })
    } finally {
      await partial.dispose()
    }
  })

  it('数据库查询抛错：返回 503，两项检查都不通过，接口本身不崩溃', async () => {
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
      checks: { database: 'failed', schema: 'failed' },
      missingTables: []
    })
    // 连不上时不再去读表清单，所以只记一条日志。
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
    expect(((await response.json()) as { checks: unknown }).checks).toEqual({
      database: 'failed',
      schema: 'failed'
    })
  })

  it('连得上、但读不了表清单：数据库一项通过，表一项不通过；缺哪张不知道，所以不乱列', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const response = await systemRoutes.request('/api/health', {}, { DB: databaseFailingOnTableList() })
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      status: 'degraded',
      buildId: 'test',
      checks: { database: 'ok', schema: 'failed' },
      missingTables: []
    })
    expect(logged).toHaveBeenCalledOnce()
  })
})

describe('checkHealth', () => {
  it('自身不抛错：检查失败体现在报告里', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(checkHealth(databaseFailingOnTableList())).resolves.toMatchObject({ status: 'degraded' })
  })
})

describe('数据库访问', () => {
  it('pingDatabase：真实数据库应答正常', async () => {
    expect(await pingDatabase(migrated.database)).toBe(true)
    expect(await pingDatabase(empty.database)).toBe(true)
  })

  it('listTableNames：执行过迁移的库里，应当有的表都在', async () => {
    const tables = await listTableNames(migrated.database)
    expect(tables).not.toBeNull()
    expect(REQUIRED_TABLES.filter((name) => !(tables ?? []).includes(name))).toEqual([])
  })

  it('listTableNames：空库里一张应当有的表都没有', async () => {
    const tables = await listTableNames(empty.database)
    expect(tables).not.toBeNull()
    expect(REQUIRED_TABLES.filter((name) => (tables ?? []).includes(name))).toEqual([])
  })

  it('listTableNames：查询抛错时返回 null，并写日志', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await listTableNames(databaseFailingOnTableList())).toBeNull()
    expect(logged).toHaveBeenCalledOnce()
  })
})

describe('GET /', () => {
  it('首页上线前，临时跳转到工程图', async () => {
    const response = await systemRoutes.request('/')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/blueprint')
  })
})
