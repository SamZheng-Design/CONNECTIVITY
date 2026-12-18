/**
 * 广场的数据库访问：plaza_posts 一张表。
 *
 * 负责：读帖子、生成写入语句。
 * 不负责：业务判断（见 service.ts）；通知（那是 notifications 功能的事）。
 */

/** 帖子的类型。和建表时的 CHECK 是同一套词（迁移 0018）。 */
export type PostKindValue = 'supply' | 'demand' | 'update'
export type PostStatusValue = 'open' | 'closed'

/** 一条帖子，连带发帖人和（可选的）关联角色。 */
export type PostRow = {
  id: string
  kind: PostKindValue
  subject_id: string
  subject_name: string
  subject_kind: string
  /** 发帖的主体是不是演示主体。0 或 1。 */
  subject_is_demo: number
  title: string
  body: string
  project_id: string | null
  project_name: string | null
  project_code: string | null
  role_id: string | null
  role_name: string | null
  role_category: string | null
  status: PostStatusValue
  created_at: string
}

const POST_COLUMNS = `t.id AS id, t.kind AS kind, t.subject_id AS subject_id,
              s.name AS subject_name, s.kind AS subject_kind, s.is_demo AS subject_is_demo,
              t.title AS title, t.body AS body,
              t.project_id AS project_id, p.name AS project_name, p.code AS project_code,
              t.role_id AS role_id, o.name AS role_name, o.category AS role_category,
              t.status AS status, t.created_at AS created_at`

const POST_SOURCE = `plaza_posts AS t
         JOIN subjects AS s ON s.id = t.subject_id
         LEFT JOIN projects AS p ON p.id = t.project_id
         LEFT JOIN project_roles AS o ON o.id = t.role_id`

/** 广场上的帖子。还开着的排在前面，新的在前。 */
export async function listPosts(database: D1Database, limit: number): Promise<PostRow[]> {
  const result = await database
    .prepare(
      `SELECT ${POST_COLUMNS}
         FROM ${POST_SOURCE}
        ORDER BY CASE t.status WHEN 'open' THEN 0 ELSE 1 END, t.created_at DESC
        LIMIT ?`
    )
    .bind(limit)
    .all<PostRow>()
  return result.results
}

/** 一条帖子。 */
export async function findPost(database: D1Database, postId: string): Promise<PostRow | null> {
  return await database
    .prepare(`SELECT ${POST_COLUMNS} FROM ${POST_SOURCE} WHERE t.id = ?`)
    .bind(postId)
    .first<PostRow>()
}

/** 冲着某个角色来的帖子。项目页上「有谁可能来承担这一项」就看它。 */
export async function listPostsForRole(database: D1Database, roleId: string): Promise<PostRow[]> {
  const result = await database
    .prepare(
      `SELECT ${POST_COLUMNS}
         FROM ${POST_SOURCE}
        WHERE t.role_id = ? AND t.status = 'open'
        ORDER BY t.created_at DESC`
    )
    .bind(roleId)
    .all<PostRow>()
  return result.results
}

/** 发一条帖子要填的东西。 */
export type NewPost = {
  id: string
  kind: PostKindValue
  subjectId: string
  title: string
  body: string
  projectId: string | null
  roleId: string | null
  at: string
  accountId: string
}

export function insertPostStatement(database: D1Database, input: NewPost): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO plaza_posts
         (id, kind, subject_id, title, body, project_id, role_id,
          status, created_at, updated_at, created_by_account_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`
    )
    .bind(
      input.id,
      input.kind,
      input.subjectId,
      input.title,
      input.body,
      input.projectId,
      input.roleId,
      input.at,
      input.at,
      input.accountId
    )
}

/**
 * 关掉一个帖子。
 *
 * **只有本人做得了**：条件里带着 subject_id。
 * 和签合约、撤回认购、对分账表态是同一个写法——这是整条链路反复出现的那一条。
 */
export function closePostStatement(
  database: D1Database,
  postId: string,
  subjectId: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE plaza_posts
          SET status = 'closed', updated_at = ?
        WHERE id = ? AND subject_id = ? AND status = 'open'`
    )
    .bind(at, postId, subjectId)
}

/** 这个角色属不属于这个项目、这个项目公不公开。发帖前先问一次。 */
export type RoleCheckRow = {
  project_id: string
  visibility: string
  role_name: string
}

export async function findPublicRole(
  database: D1Database,
  projectId: string,
  roleId: string
): Promise<RoleCheckRow | null> {
  return await database
    .prepare(
      `SELECT p.id AS project_id, p.visibility AS visibility, o.name AS role_name
         FROM project_roles AS o
         JOIN projects AS p ON p.id = o.project_id
        WHERE o.id = ? AND o.project_id = ? AND p.visibility = 'public'`
    )
    .bind(roleId, projectId)
    .first<RoleCheckRow>()
}
