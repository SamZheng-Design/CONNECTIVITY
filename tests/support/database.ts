/**
 * 测试用的本地数据库。
 *
 * 负责：给一个测试文件提供一个全新的 D1 数据库。它由 wrangler 在本机启动，
 *       与 `wrangler pages dev` 本地运行时用的是同一套实现，不是仿制品。
 *       createTestDatabase 给的是空库；createMigratedDatabase 给的是执行过全部迁移文件的库；
 *       createDatabaseMigratedBefore 停在某一份迁移之前，用来测那一份迁移怎么处理已有的数据。
 *
 * 注意：D1 的 exec() 把每一行当作一条语句，多行的建表语句会报 incomplete input。
 *       所以迁移文件先拆成一条条语句，再用 prepare(...).run() 逐条执行。
 *       拆分用的是 wrangler 自己执行迁移时用的那个函数，带 BEGIN…END 的触发器不会被拆坏。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { getPlatformProxy, unstable_splitSqlQuery } from 'wrangler'
import type { Bindings } from '../../src/platform/env'

/** 迁移文件所在的目录。 */
export const MIGRATIONS_DIRECTORY = 'migrations'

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

/** 列出全部迁移文件的文件名，按编号从小到大。 */
export function listMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIRECTORY)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

/**
 * 执行一份迁移文件：拆成一条条语句，逐条执行。哪一条失败就在哪一条停下并报错。
 *
 * 注意和 `wrangler d1 migrations apply` 的一处不同：那边一份迁移失败时整份回滚；
 * 这里逐条执行，失败之前的那几条已经生效。测「迁移失败」时只能断言它报了错、旧数据还在。
 */
export async function applyMigrationFile(database: D1Database, file: string): Promise<void> {
  const sql = readFileSync(`${MIGRATIONS_DIRECTORY}/${file}`, 'utf8')
  for (const statement of unstable_splitSqlQuery(sql)) {
    await database.prepare(statement).run()
  }
}

/**
 * 启动一个全新的数据库，并按编号顺序执行全部迁移文件。
 * 得到的表结构与 npm run db:migrate 建出来的一致。
 */
export async function createMigratedDatabase(): Promise<TestDatabase> {
  const testDatabase = await createTestDatabase()
  for (const file of listMigrationFiles()) {
    await applyMigrationFile(testDatabase.database, file)
  }
  return testDatabase
}

/**
 * 启动一个全新的数据库，只执行编号小于 `beforeNumber` 的迁移文件。
 * 用来测某一份迁移对已有的数据做了什么：先停在它前面、放进数据，再用 applyMigrationFile 执行它。
 */
export async function createDatabaseMigratedBefore(beforeNumber: number): Promise<TestDatabase> {
  const testDatabase = await createTestDatabase()
  for (const file of listMigrationFiles()) {
    if (Number(file.slice(0, 4)) < beforeNumber) {
      await applyMigrationFile(testDatabase.database, file)
    }
  }
  return testDatabase
}
