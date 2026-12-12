/**
 * 多条写入整体提交的实测。
 * 这里用的是 wrangler 在本机启动的真实 D1，不是仿制品。
 * 结论只对本地 D1 成立；线上 D1 的行为要到部署后（积木 B15）再核对一次。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { runAtomically } from '../../src/platform/database'
import { createMigratedDatabase, createTestDatabase } from '../support/database'
import type { TestDatabase } from '../support/database'

let primary: TestDatabase
let database: D1Database

async function labels(): Promise<string[]> {
  const rows = await database.prepare('SELECT label FROM entries ORDER BY id').all<{ label: string }>()
  return rows.results.map((row) => row.label)
}

function insert(label: string): D1PreparedStatement {
  return database.prepare('INSERT INTO entries (label) VALUES (?)').bind(label)
}

beforeAll(async () => {
  primary = await createTestDatabase()
  database = primary.database
  await database
    .prepare('CREATE TABLE entries (id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL UNIQUE)')
    .run()
})

beforeEach(async () => {
  await database.prepare('DELETE FROM entries').run()
})

afterAll(async () => {
  await primary.dispose()
})

describe('runAtomically', () => {
  it('没有语句时直接返回空数组，不访问数据库', async () => {
    expect(await runAtomically(database, [])).toEqual([])
  })

  it('全部成功：每条都生效，结果的顺序与入参一致', async () => {
    const results = await runAtomically(database, [insert('甲'), insert('乙'), insert('丙')])
    expect(results).toHaveLength(3)
    expect(results.every((result) => result.success)).toBe(true)
    expect(await labels()).toEqual(['甲', '乙', '丙'])
  })

  it('中间一条失败：抛出错误，排在它前面和后面的语句都不生效', async () => {
    await runAtomically(database, [insert('已有')])
    await expect(
      runAtomically(database, [insert('前一条'), insert('已有'), insert('后一条')])
    ).rejects.toThrow(/UNIQUE/)
    expect(await labels()).toEqual(['已有'])
  })

  it('最后一条失败：前面已经执行过的语句同样被撤销', async () => {
    await runAtomically(database, [insert('已有')])
    await expect(
      runAtomically(database, [insert('第一条'), insert('第二条'), insert('已有')])
    ).rejects.toThrow()
    expect(await labels()).toEqual(['已有'])
  })

  it('失败之后数据库仍可正常使用', async () => {
    await expect(runAtomically(database, [insert('重复'), insert('重复')])).rejects.toThrow()
    await runAtomically(database, [insert('恢复后的写入')])
    expect(await labels()).toEqual(['恢复后的写入'])
  })
})

describe('测试数据库', () => {
  it('执行过迁移的库：两个库之间互不相干，一边写入另一边看不到', async () => {
    const first = await createMigratedDatabase()
    const second = await createMigratedDatabase()
    try {
      await first.database
        .prepare(
          "INSERT INTO accounts (id, phone, created_at) VALUES ('a-1', '13800000000', '2026-12-12T00:00:00.000Z')"
        )
        .run()
      const count = (table: D1Database): Promise<{ total: number } | null> =>
        table.prepare('SELECT COUNT(*) AS total FROM accounts').first<{ total: number }>()
      expect((await count(first.database))?.total).toBe(1)
      expect((await count(second.database))?.total).toBe(0)
    } finally {
      await first.dispose()
      await second.dispose()
    }
  })

  it('每次创建的都是互不相干的空库', async () => {
    const another = await createTestDatabase()
    try {
      const tables = await another.database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entries'")
        .all()
      expect(tables.results).toEqual([])
    } finally {
      await another.dispose()
    }
  })
})
