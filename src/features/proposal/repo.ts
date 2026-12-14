/**
 * 方案版本与确认记录的数据库访问：proposal_versions、proposal_confirmations 两张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；快照里那两本账怎么算（见 model、roles 两个功能）。
 *
 * 这一块守的是核心规则 R5：**方案版本一经发布不可修改，要改就出新版本；
 * 确认记录绑定版本号。** 数据库那一侧已经用触发器钉死了，这里不重复判断，
 * 只负责把语句写对。
 */
import { newId } from '../../platform/crypto'
import type { ConfirmationKindValue } from './kinds'

export type { ConfirmationKindValue }

/** 版本的状态。和建表时的 CHECK 是同一套词（见 migrations/0012_proposals.sql）。 */
export type ProposalStatusValue = 'published' | 'superseded'

/** 一个方案版本。 */
export type ProposalVersionRow = {
  id: string
  project_id: string
  version: number
  summary: string
  /** 发布那一刻的快照，整份 JSON。解析见 service.ts。 */
  content: string
  status: ProposalStatusValue
  published_at: string
  published_by_subject_id: string
  /** 发布的人叫什么。连出来方便页面直接显示。 */
  published_by_name: string
}

/** 一条确认记录。 */
export type ConfirmationRow = {
  id: string
  version_id: string
  project_id: string
  subject_id: string
  kind: ConfirmationKindValue
  note: string
  confirmed_at: string
  /** 确认的人叫什么。 */
  subject_name: string
}

const VERSION_COLUMNS = `v.id AS id, v.project_id AS project_id, v.version AS version,
         v.summary AS summary, v.content AS content, v.status AS status,
         v.published_at AS published_at, v.published_by_subject_id AS published_by_subject_id,
         s.name AS published_by_name
    FROM proposal_versions AS v
    JOIN subjects AS s ON s.id = v.published_by_subject_id`

/** 一个项目的全部方案版本，新的在前。 */
export async function listVersions(database: D1Database, projectId: string): Promise<ProposalVersionRow[]> {
  const result = await database
    .prepare(`SELECT ${VERSION_COLUMNS} WHERE v.project_id = ? ORDER BY v.version DESC`)
    .bind(projectId)
    .all<ProposalVersionRow>()
  return result.results
}

/** 当前在用的那一版。还没发布过时为 null。 */
export async function findCurrentVersion(
  database: D1Database,
  projectId: string
): Promise<ProposalVersionRow | null> {
  return await database
    .prepare(`SELECT ${VERSION_COLUMNS} WHERE v.project_id = ? AND v.status = 'published'`)
    .bind(projectId)
    .first<ProposalVersionRow>()
}

/** 按编号找一个版本。看历史版本时用。 */
export async function findVersion(
  database: D1Database,
  projectId: string,
  versionId: string
): Promise<ProposalVersionRow | null> {
  return await database
    .prepare(`SELECT ${VERSION_COLUMNS} WHERE v.project_id = ? AND v.id = ?`)
    .bind(projectId, versionId)
    .first<ProposalVersionRow>()
}

/** 一个版本上的全部确认记录。 */
export async function listConfirmations(database: D1Database, versionId: string): Promise<ConfirmationRow[]> {
  const result = await database
    .prepare(
      `SELECT c.id AS id, c.version_id AS version_id, c.project_id AS project_id,
              c.subject_id AS subject_id, c.kind AS kind, c.note AS note,
              c.confirmed_at AS confirmed_at, s.name AS subject_name
         FROM proposal_confirmations AS c
         JOIN subjects AS s ON s.id = c.subject_id
        WHERE c.version_id = ?
        ORDER BY c.confirmed_at`
    )
    .bind(versionId)
    .all<ConfirmationRow>()
  return result.results
}

/** 下一版是第几版。还没发布过时是 1。 */
export async function nextVersionNumber(database: D1Database, projectId: string): Promise<number> {
  const row = await database
    .prepare(`SELECT COALESCE(MAX(version), 0) AS top FROM proposal_versions WHERE project_id = ?`)
    .bind(projectId)
    .first<{ top: number }>()
  // 这张表的聚合查询必定返回一行，COALESCE 保证 top 不为空。
  // 不写 `?? 0` 兜底：那一支永远走不到（DR-017）。
  return (row === null ? 0 : row.top) + 1
}

/**
 * 把现有的当前版本顶掉。
 *
 * 出新版本时先跑这一条，再插新的。两条在同一批里，所以中间不会出现
 * 「两版同时是 published」或者「一版都没有」的瞬间。
 */
export function supersedeCurrentStatement(database: D1Database, projectId: string): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE proposal_versions SET status = 'superseded' WHERE project_id = ? AND status = 'published'`
    )
    .bind(projectId)
}

/** 发布一个新版本要填的东西。 */
export type NewVersion = {
  id: string
  projectId: string
  version: number
  summary: string
  content: string
  publishedBySubjectId: string
  accountId: string
  at: string
}

/**
 * 发布一个方案版本。
 *
 * 条件写在 SQL 里而不是先查后写：项目还在、没终止。
 * 同时来的两个请求不会一个终止项目、一个发布方案。
 */
export function insertVersionStatement(database: D1Database, input: NewVersion): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO proposal_versions
         (id, project_id, version, summary, content, status,
          published_at, published_by_subject_id, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, 'published', ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      input.id,
      input.projectId,
      input.version,
      input.summary,
      input.content,
      input.at,
      input.publishedBySubjectId,
      input.accountId,
      input.projectId
    )
}

/** 确认一件事要填的东西。 */
export type NewConfirmation = {
  versionId: string
  projectId: string
  subjectId: string
  kind: ConfirmationKindValue
  note: string
  accountId: string
  at: string
}

/**
 * 记下一条确认。
 *
 * 只能确认当前那一版：条件写在 SQL 里，触发器也拦着。
 * 在这里挡住的话返回的是「没写进去」，而不是一句数据库报错。
 */
export function insertConfirmationStatement(
  database: D1Database,
  input: NewConfirmation
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO proposal_confirmations
         (id, version_id, project_id, subject_id, kind, note, confirmed_at, confirmed_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM proposal_versions
           WHERE id = ? AND project_id = ? AND status = 'published'
        )`
    )
    .bind(
      newId(),
      input.versionId,
      input.projectId,
      input.subjectId,
      input.kind,
      input.note,
      input.at,
      input.accountId,
      input.versionId,
      input.projectId
    )
}
