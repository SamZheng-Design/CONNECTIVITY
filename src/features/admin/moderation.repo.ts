/**
 * 上架审核和内容管理的数据库访问：project_listings 一张表，加上 plaza_posts 的下架三列。
 *
 * 负责：读要审的东西、生成下架和恢复的语句。
 * 不负责：业务判断（见 moderation.service.ts）。
 *
 * **这里的查询有一条共同的形状：默认就是展示，表里只记例外。**
 * 所以读项目时一律 LEFT JOIN project_listings——绝大多数项目没有这一行，
 * 那就是正常展示。要是反过来做成「审过才能上」，这里就得 INNER JOIN，
 * 而所有没人审的项目全都看不见。
 */

/** 展示状态。和建表时的 CHECK 是同一套词（迁移 0019）。 */
export type ListingStatusValue = 'listed' | 'removed'

/** 一个在募资、因而会出现在 Marketplace 上的项目，连带运营动过的那一手（如果动过）。 */
export type ListingRow = {
  project_id: string
  project_name: string
  project_code: string
  stage: string
  visibility: string
  initiator_name: string
  /** 这个项目开着几份要约。开着要约才会上 Marketplace。 */
  open_offers: number
  /** 运营的决定。从来没人动过时是 null，那就是正常展示。 */
  status: ListingStatusValue | null
  reason: string | null
  decided_at: string | null
}

/**
 * Marketplace 上架审核要看的那张表：**所有开着要约的公开项目**，不管下没下架。
 *
 * 为什么下了架的也要列出来：下架不是删除。运营得能看见自己拿下来过什么、
 * 为什么拿的，也得能把拿错的放回去。只列「还在架上的」，下架就成了单程票。
 */
export async function listListings(database: D1Database): Promise<ListingRow[]> {
  const result = await database
    .prepare(
      `SELECT p.id AS project_id, p.name AS project_name, p.code AS project_code,
              p.stage AS stage, p.visibility AS visibility,
              s.name AS initiator_name,
              COUNT(o.id) AS open_offers,
              l.status AS status, l.reason AS reason, l.decided_at AS decided_at
         FROM projects AS p
         JOIN subjects AS s ON s.id = p.initiator_subject_id
         JOIN funding_offers AS o ON o.project_id = p.id AND o.status = 'open'
         LEFT JOIN project_listings AS l ON l.project_id = p.id
        WHERE p.visibility = 'public'
        GROUP BY p.id
        ORDER BY CASE WHEN l.status = 'removed' THEN 1 ELSE 0 END, p.name`
    )
    .all<ListingRow>()
  return result.results
}

/** 被平台下架的项目编号。Marketplace 拿它把那几个剔掉。 */
export async function listRemovedProjectIds(database: D1Database): Promise<string[]> {
  const result = await database
    .prepare(`SELECT project_id FROM project_listings WHERE status = 'removed'`)
    .all<{ project_id: string }>()
  return result.results.map((row) => row.project_id)
}

/** 一个项目在不在。下架之前先确认它真的存在。 */
export async function findProjectName(database: D1Database, projectId: string): Promise<string | null> {
  const row = await database
    .prepare(`SELECT name FROM projects WHERE id = ?`)
    .bind(projectId)
    .first<{ name: string }>()
  return row === null ? null : row.name
}

/**
 * 记下一次上架决定。
 *
 * 同一个项目反复下架、恢复，始终只有一行：ON CONFLICT 把它覆盖掉。
 * 为什么不每次新增一行：这张表回答的是「现在它在不在架上」，
 * 是个状态，不是流水。谁在什么时候做了什么，审计日志里有（auditStatement）。
 */
export function decideListingStatement(
  database: D1Database,
  input: {
    projectId: string
    status: ListingStatusValue
    reason: string
    at: string
    accountId: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_listings (project_id, status, reason, decided_at, decided_by_account_id)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (project_id) DO UPDATE
         SET status = excluded.status,
             reason = excluded.reason,
             decided_at = excluded.decided_at,
             decided_by_account_id = excluded.decided_by_account_id`
    )
    .bind(input.projectId, input.status, input.reason, input.at, input.accountId)
}

/** 内容管理那一页上的一条帖子。 */
export type ModeratedPostRow = {
  id: string
  kind: string
  title: string
  body: string
  subject_name: string
  status: string
  created_at: string
  removed_at: string | null
  removed_reason: string | null
}

/**
 * 广场上的全部帖子，新的在前。
 *
 * 和广场那一页的 listPosts 分开写，因为问的不是同一件事：
 * 那一页问「现在有谁在找什么」，这一页问「有没有不该挂在这里的东西」。
 * 所以这里连关掉的、下架的都要列出来，而且按时间排——
 * 要找的是刚冒出来的那条，不是最热的那条。
 */
export async function listAllPosts(database: D1Database, limit: number): Promise<ModeratedPostRow[]> {
  const result = await database
    .prepare(
      `SELECT t.id AS id, t.kind AS kind, t.title AS title, t.body AS body,
              s.name AS subject_name, t.status AS status, t.created_at AS created_at,
              t.removed_at AS removed_at, t.removed_reason AS removed_reason
         FROM plaza_posts AS t
         JOIN subjects AS s ON s.id = t.subject_id
        ORDER BY t.created_at DESC
        LIMIT ?`
    )
    .bind(limit)
    .all<ModeratedPostRow>()
  return result.results
}

/** 一条帖子在不在。下架之前先确认。 */
export async function findPostTitle(database: D1Database, postId: string): Promise<string | null> {
  const row = await database
    .prepare(`SELECT title FROM plaza_posts WHERE id = ?`)
    .bind(postId)
    .first<{ title: string }>()
  return row === null ? null : row.title
}

/**
 * 把一条帖子从广场上拿下来。
 *
 * **写的是 removed_at，不是 status = 'closed'。**
 * 关闭是发帖人自己说「我不找了」；下架是平台说「这条不该挂在这里」。
 * 共用一个词的话，发帖人打开一看自己的帖子「已关闭」，会以为是自己手滑点的，
 * 连申诉的由头都找不到。
 */
export function removePostStatement(
  database: D1Database,
  input: { postId: string; reason: string; at: string; accountId: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE plaza_posts
          SET removed_at = ?, removed_reason = ?, removed_by_account_id = ?, updated_at = ?
        WHERE id = ? AND removed_at IS NULL`
    )
    .bind(input.at, input.reason, input.accountId, input.at, input.postId)
}

/** 把拿错的放回去。清掉三列，帖子回到它本来的状态（开着还是关着，由发帖人决定，不受影响）。 */
export function restorePostStatement(
  database: D1Database,
  input: { postId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE plaza_posts
          SET removed_at = NULL, removed_reason = NULL, removed_by_account_id = NULL, updated_at = ?
        WHERE id = ? AND removed_at IS NOT NULL`
    )
    .bind(input.at, input.postId)
}
