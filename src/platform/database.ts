/**
 * 数据库访问的通用约定。
 *
 * 负责：提供多条写入"要么全部成功、要么全部不生效"的唯一入口。
 * 不负责：具体的 SQL。SQL 只写在各功能的 repo.ts 里。
 */

/**
 * 把多条语句作为一个整体提交。
 * 任何一条失败，整批都不生效，并抛出数据库给出的错误。
 * 凡是一次操作要写多张表（尤其是涉及钱的），都必须通过这个函数。
 *
 * @param database D1 数据库
 * @param statements 已经绑定好参数的语句，按顺序执行
 * @returns 每条语句的执行结果，顺序与入参一致；入参为空时返回空数组
 */
export async function runAtomically(
  database: D1Database,
  statements: D1PreparedStatement[]
): Promise<D1Result[]> {
  if (statements.length === 0) {
    return []
  }
  return database.batch(statements)
}
