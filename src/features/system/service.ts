/**
 * 系统状态功能的业务流程。
 *
 * 负责：汇总各项健康检查的结果。
 * 不负责：检查的具体做法（数据库检查见 repo.ts）。
 */
import { BUILD_ID } from '../../platform/build'
import { REQUIRED_TABLES } from '../../platform/tables'
import { listTableNames, pingDatabase } from './repo'

export type CheckResult = 'ok' | 'failed'

export type HealthReport = {
  /** 所有检查都通过时为 ok，否则为 degraded。 */
  status: 'ok' | 'degraded'
  /** 当前运行的构建编号。 */
  buildId: string
  checks: {
    /** 数据库能不能连通。 */
    database: CheckResult
    /** 应当有的表是不是都在。不在说明迁移没有执行：本地执行 npm run db:migrate。 */
    schema: CheckResult
  }
  /** 缺少的表。都在时是空列表。 */
  missingTables: string[]
}

/**
 * 执行全部健康检查。
 * @param database D1 数据库
 * @returns 健康报告。这个函数自身不抛错，检查失败体现在报告里
 */
export async function checkHealth(database: D1Database): Promise<HealthReport> {
  const databaseAlive = await pingDatabase(database)
  const tables = databaseAlive ? await listTableNames(database) : null
  const missingTables = tables === null ? [] : REQUIRED_TABLES.filter((name) => !tables.includes(name))
  const schemaReady = tables !== null && missingTables.length === 0
  return {
    status: databaseAlive && schemaReady ? 'ok' : 'degraded',
    buildId: BUILD_ID,
    checks: {
      database: databaseAlive ? 'ok' : 'failed',
      schema: schemaReady ? 'ok' : 'failed'
    },
    missingTables
  }
}
