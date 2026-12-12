/**
 * 测试用的本地数据库。
 *
 * 负责：给一个测试文件提供一个全新的、空的 D1 数据库。它由 wrangler 在本机启动，
 *       与 `wrangler pages dev` 本地运行时用的是同一套实现，不是仿制品。
 * 不负责：建表。现阶段还没有迁移文件；积木 B02 加入第一张表时，在这里接入迁移。
 *
 * 注意：D1 的 exec() 把每一行当作一条语句，多行的建表语句会报 incomplete input。
 *       测试里建表请用 prepare(...).run()，一条语句一次。
 */
import { getPlatformProxy } from 'wrangler'
import type { Bindings } from '../../src/platform/env'

/** 一个测试数据库，以及用完后的清理函数。 */
export type TestDatabase = {
  database: D1Database
  /** 关闭数据库。必须在 afterAll 里调用，否则测试进程不会退出。 */
  dispose: () => Promise<void>
}

/**
 * 启动一个全新的空数据库。数据只在内存里，不落盘，不同测试文件之间互不影响。
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const proxy = await getPlatformProxy<Bindings>({ configPath: 'wrangler.jsonc', persist: false })
  return {
    database: proxy.env.DB,
    dispose: () => proxy.dispose()
  }
}
