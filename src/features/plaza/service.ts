/**
 * 广场的业务流程：发帖、浏览、关闭。
 *
 * 负责：帖子的读写判断。
 * 不负责：SQL（见 repo.ts）；通知（见 src/features/notifications）。
 *
 * **广场回答的是「项目还不存在时，人怎么碰上」。**
 *
 * 项目页只对项目里的人开放（R12），Marketplace 只列在募资的项目。
 * 可是大量的碰头发生在更早——「我有个空场地」「我想找人一起干」，
 * 这时候连项目都还没有。广场就是这一步的地方。
 *
 * 唯一一条通向项目的线是**帖子关联角色**（PRE-SETTING 第 3.4 节 J8）：
 * 一个帖子不只是「我有个场地」，而是「我这个场地可以去承担那个项目的房东角色」。
 * 关联之后，看帖的人点一下就到了那个角色跟前。
 *
 * 两条守住的规矩：
 *
 *   **只能关联公开的项目。** 仅邀请的项目连存在都不该让外人知道（R12）。
 *   发帖的人自己是成员也不行——他一发帖，项目就泄露给整个广场了。
 *
 *   **帖子删不掉，只能关闭。** 别人可能已经根据这个帖子谈起来了。
 *   帖子一删，「我当初是看了什么才找上他的」就没了下文（同 R8 的道理）。
 */
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import {
  closePostStatement,
  findPost,
  findPublicRole,
  insertPostStatement,
  listPosts,
  listPostsForRole
} from './repo'
import type { PostKindValue, PostRow, PostStatusValue } from './repo'

const PLAZA_LIMIT = 60

/** 一次写入的结果。 */
export type PlazaWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'role_not_public' }

/** 页面上的一条帖子。 */
export type PostView = {
  id: string
  kind: PostKindValue
  subjectId: string
  subjectName: string
  subjectKind: 'person' | 'company'
  /** 发帖的是不是演示主体。演示帖子的标题前面带「Demo」标记。 */
  demo: boolean
  title: string
  body: string
  status: PostStatusValue
  createdAt: string
  /** 关联到的项目角色。没关联时是 null。 */
  link: {
    projectId: string
    projectName: string
    projectCode: string
    roleId: string | null
    roleName: string | null
  } | null
  /** 这条是不是访问者自己发的。只有自己的能关闭。 */
  mine: boolean
}

function toView(row: PostRow, mySubjectIds: string[]): PostView {
  return {
    id: row.id,
    kind: row.kind,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    // subjects.kind 有 CHECK 约束，只会是这两个词（DR-017）。
    subjectKind: row.subject_kind as 'person' | 'company',
    demo: row.subject_is_demo === 1,
    title: row.title,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    link:
      row.project_id === null
        ? null
        : {
            projectId: row.project_id,
            // 这三个来自同一次 JOIN：project_id 非空时它们必定也在（DR-017）。
            projectName: row.project_name as string,
            projectCode: row.project_code as string,
            roleId: row.role_id,
            roleName: row.role_name
          },
    mine: mySubjectIds.includes(row.subject_id)
  }
}

/** 广场那一页的内容。 */
export type PlazaView = {
  posts: PostView[]
  supplyCount: number
  demandCount: number
}

export async function getPlaza(database: D1Database, mySubjectIds: string[]): Promise<PlazaView> {
  const rows = await listPosts(database, PLAZA_LIMIT)
  const posts = rows.map((row) => toView(row, mySubjectIds))
  const open = posts.filter((item) => item.status === 'open')
  return {
    posts,
    supplyCount: open.filter((item) => item.kind === 'supply').length,
    demandCount: open.filter((item) => item.kind === 'demand').length
  }
}

/** 看一条帖子。不存在时返回 null。 */
export async function getPost(
  database: D1Database,
  postId: string,
  mySubjectIds: string[]
): Promise<PostView | null> {
  const row = await findPost(database, postId)
  return row === null ? null : toView(row, mySubjectIds)
}

/** 冲着某个角色来的帖子。项目页上「有谁可能来承担这一项」就看它。 */
export async function getPostsForRole(database: D1Database, roleId: string): Promise<PostView[]> {
  const rows = await listPostsForRole(database, roleId)
  return rows.map((row) => toView(row, []))
}

/**
 * 发一条帖子。
 *
 * 关联项目角色时先核一次：那个角色得真的属于那个项目，而且项目得是公开的。
 * 数据库触发器也拦着同一条——界面可以绕过，触发器不能。
 */
export async function post(
  database: D1Database,
  actor: Viewer,
  input: {
    kind: PostKindValue
    title: string
    body: string
    projectId: string | null
    roleId: string | null
  },
  operation: Operation
): Promise<PlazaWriteResult> {
  if (input.projectId !== null) {
    // 关联角色时角色必须属于这个项目；只关联项目时不必有角色。
    if (input.roleId !== null) {
      const role = await findPublicRole(database, input.projectId, input.roleId)
      if (role === null) {
        return { status: 'role_not_public' }
      }
    }
  }

  const id = newId()
  const at = operation.now.toISOString()
  await database.batch([
    insertPostStatement(database, {
      id,
      kind: input.kind,
      subjectId: actor.acting.id,
      title: input.title,
      body: input.body,
      projectId: input.projectId,
      roleId: input.roleId,
      at,
      accountId: actor.accountId
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'plaza.post',
      targetType: 'post',
      targetId: id,
      detail: { kind: input.kind, projectId: input.projectId, roleId: input.roleId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return { status: 'done', id }
}

/** 关掉自己的帖子。别人的关不了——条件里带着 subject_id。 */
export async function closePost(
  database: D1Database,
  actor: Viewer,
  postId: string,
  operation: Operation
): Promise<PlazaWriteResult> {
  const row = await findPost(database, postId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (!actor.subjects.some((subject) => subject.id === row.subject_id)) {
    return { status: 'not_allowed' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    closePostStatement(database, postId, row.subject_id, at),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: row.subject_id,
      action: 'plaza.close',
      targetType: 'post',
      targetId: postId,
      detail: {},
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  const changed = results[0]
  return changed !== undefined && changed.meta.changes > 0
    ? { status: 'done', id: postId }
    : { status: 'not_found' }
}
