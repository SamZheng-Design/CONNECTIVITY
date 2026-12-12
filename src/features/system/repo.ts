/**
 * 系统状态功能的数据库访问。
 *
 * 负责：确认数据库能连通。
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
