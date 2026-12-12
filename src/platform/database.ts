/**
 * 数据库访问的通用约定。
 *
 * 负责：提供多条写入"要么全部成功、要么全部不生效"的唯一入口；
 *       提供“只有当某一行确实存在时才执行”这个条件的统一写法。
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

/**
 * “某一行确实存在”的凭据：哪张表、哪个编号；还可以再多核对一列。
 *
 * 用在整批提交里：靠前的语句做了一件事（新建一行，或者把一行改成某个状态），
 * 靠后的语句带上这份凭据，确认那件事确实是这一次做成的，确认不了就什么也不写。
 * 例如“这条认证申请正是被这一次审核定下来的”：核对申请那一行的 decision_id 等于这一次审核的编号。
 */
export type RowProof = {
  table: string
  id: string
  /** 另外要相等的一列。 */
  where?: { column: string; equals: string }
}

/** 表名和列名只能由小写字母和下划线组成。它们要拼进 SQL，所以必须先核对。 */
const IDENTIFIER_PATTERN = /^[a-z][a-z_]*$/

/**
 * 把一份凭据写成 SQL 里的条件，以及要绑定的参数。
 * @returns sql 形如 EXISTS (SELECT 1 FROM 表 WHERE id = ? AND 列 = ?)；values 按顺序绑定
 * @throws RangeError 表名或列名不合规时。它们是写在代码里的，不合规只可能是程序写错了
 */
export function rowExistsClause(proof: RowProof): { sql: string; values: string[] } {
  if (!IDENTIFIER_PATTERN.test(proof.table)) {
    throw new RangeError(`表名不合规：${proof.table}`)
  }
  if (proof.where === undefined) {
    return { sql: `EXISTS (SELECT 1 FROM ${proof.table} WHERE id = ?)`, values: [proof.id] }
  }
  if (!IDENTIFIER_PATTERN.test(proof.where.column)) {
    throw new RangeError(`列名不合规：${proof.where.column}`)
  }
  return {
    sql: `EXISTS (SELECT 1 FROM ${proof.table} WHERE id = ? AND ${proof.where.column} = ?)`,
    values: [proof.id, proof.where.equals]
  }
}
