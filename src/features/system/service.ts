/**
 * 系统状态功能的业务流程。
 *
 * 负责：汇总各项健康检查的结果。
 * 不负责：检查的具体做法（数据库检查见 repo.ts）。
 */
import { BUILD_ID } from '../../platform/build'
import { pingDatabase } from './repo'

export type CheckResult = 'ok' | 'failed'

export type HealthReport = {
  /** 所有检查都通过时为 ok，否则为 degraded。 */
  status: 'ok' | 'degraded'
  /** 当前运行的构建编号。 */
  buildId: string
  checks: {
    database: CheckResult
  }
}

/**
 * 执行全部健康检查。
 * @param database D1 数据库
 * @returns 健康报告。这个函数自身不抛错，检查失败体现在报告里
 */
export async function checkHealth(database: D1Database): Promise<HealthReport> {
  const databaseAlive = await pingDatabase(database)
  return {
    status: databaseAlive ? 'ok' : 'degraded',
    buildId: BUILD_ID,
    checks: {
      database: databaseAlive ? 'ok' : 'failed'
    }
  }
}
