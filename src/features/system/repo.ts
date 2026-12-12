/**
 * 系统状态功能的数据库访问。
 *
 * 负责：确认数据库能连通；列出数据库里现有的表。
 * 不负责：任何业务数据。
 */

/**
 * 向数据库发一条最简单的查询。
 * @returns 数据库正常应答时返回 true；查询抛错或应答不符合预期时返回 false
 */
export async function pingDatabase(database: D1Database): Promise<boolean> {
  try {
    const row = await database.prepare('SELECT 1 AS alive').first<{ alive: number }>()
    return row?.alive === 1
  } catch (error) {
    console.error('数据库连通检查失败', error)
    return false
  }
}

/**
 * 列出数据库里现有的表名。
 * @returns 查询抛错时返回 null
 */
export async function listTableNames(database: D1Database): Promise<string[] | null> {
  try {
    const rows = await database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all<{ name: string }>()
    return rows.results.map((row) => row.name)
  } catch (error) {
    console.error('读取表清单失败', error)
    return null
  }
}
