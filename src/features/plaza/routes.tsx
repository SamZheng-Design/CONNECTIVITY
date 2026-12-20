/**
 * 广场的网址。
 *
 * GET  /plaza             广场：谁手上有什么、谁在找什么。**所有人可见**
 * GET  /plaza/:postId     一条帖子。所有人可见
 * POST /plaza/posts       发一条（要登录、已注册）
 * POST /plaza/close       关掉自己的那一条
 *
 * 为什么浏览不拦任何人：项目页只对项目里的人开放（R12），
 * Marketplace 只列在募资的项目。广场是**还没进来的人**唯一看得见的地方，
 * 拦住它，路过的人连「这里有没有人」都不知道，广场就立不起来。
 */
import { Hono } from 'hono'
import { canPerform } from '../../domain/permissions/actions'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { PLAZA_FAILURES, resolvePlazaNotice } from './notices'
import { PlazaPage } from './pages/PlazaPage'
import { PostPage } from './pages/PostPage'
import { isPostKind, postBodySchema, postTitleSchema } from './schema'
import { closePost, getPlaza, getPost, post } from './service'

export const plazaRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303

export const PLAZA_PATHS = {
  plaza: '/plaza',
  post: '/plaza/posts',
  close: '/plaza/close'
} as const

/** 当前访问者名下的全部身份。没登录就是空的。 */
function mySubjectsOf(context: Parameters<typeof viewerOf>[0]): string[] {
  const viewer = viewerOf(context)
  return viewer === null ? [] : viewer.subjects.map((subject) => subject.id)
}

plazaRoutes.get(PLAZA_PATHS.plaza, async (context) => {
  const viewer = viewerOf(context)
  const view = await getPlaza(context.env.DB, mySubjectsOf(context))

  // 发帖只要「已注册」：手机号验证过就行。实名要等发起项目、认购那几步。
  const canPost = viewer !== null && canPerform(viewer.acting.level, 'plaza.post')

  return context.html(
    <PlazaPage
      visit={visitOf(context)}
      view={view}
      paths={{ post: PLAZA_PATHS.post, close: PLAZA_PATHS.close }}
      canPost={canPost}
      signedOut={viewer === null}
      notice={
        resolvePlazaNotice(context.req.query(NOTICE_PARAMETER)) ??
        resolveFailure(context.req.query(NOTICE_PARAMETER))
      }
    />
  )
})

/** 跳回来时把失败的记号还原成一条提示。认不出来就不显示。 */
function resolveFailure(key: string | undefined) {
  if (key === undefined) {
    return null
  }
  const name = key.startsWith('post_') ? key.slice('post_'.length) : key
  return name in PLAZA_FAILURES ? PLAZA_FAILURES[name as keyof typeof PLAZA_FAILURES] : null
}

plazaRoutes.get('/plaza/:postId', async (context) => {
  // 路由匹配上了，:postId 就必定在，所以直接取（DR-017）。
  const { postId } = context.req.param() as { postId: string }
  const found = await getPost(context.env.DB, postId, mySubjectsOf(context))
  if (found === null) {
    throw notFoundError()
  }
  return context.html(
    <PostPage
      visit={visitOf(context)}
      post={found}
      paths={{ plaza: PLAZA_PATHS.plaza, close: PLAZA_PATHS.close }}
      notice={resolvePlazaNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

plazaRoutes.post(PLAZA_PATHS.post, async (context) => {
  const blocked = requireAction(context, 'plaza.post', PLAZA_PATHS.plaza)
  if (blocked !== null) {
    return blocked
  }
  // requireAction 放行就说明已经登录过，viewer 不会是 null；
  // 不写兜底分支，那一支永远走不到（DR-017）。
  const viewer = viewerOf(context) as Viewer

  const form = await readForm(context)
  const title = parseField(postTitleSchema, form('title'))
  const body = parseField(postBodySchema, form('body'))
  const kind = form('kind')

  // 标题、正文或类型不对就退回去，并说清楚是哪一项不对。
  // 以前这里一律报「没找到这个帖子」——帖子还没发出去，谈不上找不找得到（DR-050）。
  if (!title.ok) {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, 'post_bad_title'), SEE_OTHER)
  }
  if (!body.ok) {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, 'post_bad_body'), SEE_OTHER)
  }
  if (!isPostKind(kind)) {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, 'post_bad_kind'), SEE_OTHER)
  }

  // 关联是选填的：两个都空就是一条不挂靠任何项目的帖子（那才是大多数）。
  const projectText = form('projectId').trim()
  const roleText = form('roleId').trim()
  const projectId = projectText === '' ? null : parseField(idSchema, projectText)
  const roleId = roleText === '' ? null : parseField(idSchema, roleText)
  if ((projectId !== null && !projectId.ok) || (roleId !== null && !roleId.ok)) {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, 'post_role_not_public'), SEE_OTHER)
  }

  const result = await post(
    context.env.DB,
    viewer,
    {
      kind,
      title: title.value,
      body: body.value,
      projectId: projectId === null ? null : projectId.value,
      roleId: roleId === null ? null : roleId.value
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, `post_${result.status}`), SEE_OTHER)
  }
  return context.redirect(appendNotice(`/plaza/${result.id}`, 'posted'), SEE_OTHER)
})

plazaRoutes.post(PLAZA_PATHS.close, async (context) => {
  const blocked = requireAction(context, 'plaza.post', PLAZA_PATHS.plaza)
  if (blocked !== null) {
    return blocked
  }
  const viewer = viewerOf(context) as Viewer

  const form = await readForm(context)
  const postId = parseField(idSchema, form('postId'))
  if (!postId.ok) {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, 'post_not_found'), SEE_OTHER)
  }

  const result = await closePost(context.env.DB, viewer, postId.value, operationOf(context))
  if (result.status !== 'done') {
    return context.redirect(appendNotice(PLAZA_PATHS.plaza, `post_${result.status}`), SEE_OTHER)
  }
  return context.redirect(appendNotice(PLAZA_PATHS.plaza, 'closed'), SEE_OTHER)
})
