/**
 * 项目功能的网址。
 *
 * GET  /projects/new                     发起项目（需要已实名）
 * POST /projects/new                     建立项目
 * GET  /p/:projectId                     项目页 · 概览
 * POST /p/:projectId/publish             发布项目
 * POST /p/:projectId/apply               申请加入
 * POST /p/:projectId/follow              关注
 * POST /p/:projectId/applications        审批一份申请
 * POST /p/:projectId/advance             推进到下一阶段
 * POST /p/:projectId/terminate           终止项目
 * POST /p/:projectId/invites             生成邀请链接
 * GET  /p/:projectId/join/:code          邀请入口
 * POST /p/:projectId/join/:code          用邀请码加入
 *
 * 看不到的项目一律返回“页面不存在”，不透露它的存在（PRE-SETTING 第 2.4 节 BE2）。
 * 表单办成后一律跳转（303），填错时原页重新显示（422）。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { isProjectStage, STAGE_LABELS } from '../../domain/lifecycle'
import { JoinPage } from './pages/JoinPage'
import { NewProjectPage } from './pages/NewProjectPage'
import { ProjectPage } from './pages/ProjectPage'
import { PROJECT_FAILURES, resolveProjectNotice } from './notices'
import type { ProjectNoticeKey } from './notices'
import { PROJECT_PATHS } from './paths'
import {
  advanceProject,
  applyToJoin,
  checkInvite,
  createInvite,
  createProject,
  followProject,
  getProject,
  joinByInvite,
  publishProject,
  reviewApplication,
  terminateProject
} from './service'
import type { ProjectWriteResult } from './service'
import {
  applyNoteSchema,
  backgroundSchema,
  inviteNoteSchema,
  inviteRoleSchema,
  isVisibility,
  projectNameSchema,
  projectSummarySchema,
  terminateReasonSchema
} from './schema'

export const projectRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 取出网址里的项目编号。格式不对时按“页面不存在”处理。 */
function projectIdOf(context: Context<AppEnv>): string {
  const id = parseField(idSchema, context.req.param('projectId') ?? '')
  if (!id.ok) {
    throw notFoundError()
  }
  return id.value
}

/** 打开项目页。看不到的一律“页面不存在”。 */
async function showProject(
  context: Context<AppEnv>,
  projectId: string,
  options: {
    notice?: ReturnType<typeof resolveProjectNotice>
    applyDraft?: { value: string; error?: string }
    terminateDraft?: { value: string; error?: string }
    status?: 422
  } = {}
): Promise<Response> {
  const view = await getProject(context.env.DB, projectId, viewerOf(context))
  if (view === null) {
    throw notFoundError()
  }
  return context.html(
    <ProjectPage
      visit={visitOf(context)}
      view={view}
      notice={options.notice ?? resolveProjectNotice(context.req.query(NOTICE_PARAMETER))}
      applyDraft={options.applyDraft}
      terminateDraft={options.terminateDraft}
    />,
    options.status
  )
}

/** 办完一件事之后怎么办：成了就跳回项目页并说一句；没成就原页显示原因。 */
async function afterWrite(
  context: Context<AppEnv>,
  projectId: string,
  result: ProjectWriteResult,
  success: ProjectNoticeKey
): Promise<Response> {
  if (result.status === 'done') {
    return context.redirect(appendNotice(PROJECT_PATHS.project(projectId), success), SEE_OTHER)
  }
  if (result.status === 'not_found') {
    throw notFoundError()
  }
  return await showProject(context, projectId, {
    notice: PROJECT_FAILURES[result.status],
    status: UNPROCESSABLE
  })
}

/** 需要登录才能提交的表单：没登录时带去登录，登录之后回到项目页。 */
function viewerOrRedirect(context: Context<AppEnv>, backTo: string): Viewer | Response {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return context.req.method === 'GET'
      ? loginRedirect(context)
      : (requireAction(context, 'project.follow', backTo) ?? loginRedirect(context))
  }
  return viewer
}

// ---------------------------------------------------------------- 发起项目

projectRoutes.get(PROJECT_PATHS.create, async (context) => {
  // 发起项目要求“已实名”。不够的话门槛会把人带去登录或认证，办完回到这里。
  const blocked = requireAction(context, 'project.create')
  if (blocked !== null) {
    return blocked
  }
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  return context.html(
    <NewProjectPage
      visit={visitOf(context)}
      initiatorName={viewer.acting.name}
      notice={resolveProjectNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

projectRoutes.post(PROJECT_PATHS.create, async (context) => {
  const blocked = requireAction(context, 'project.create', PROJECT_PATHS.create)
  if (blocked !== null) {
    return blocked
  }
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  const form = await readForm(context)
  const name = parseField(projectNameSchema, form('name'))
  const summary = parseField(projectSummarySchema, form('summary'))
  const background = parseField(backgroundSchema, form('background'))

  const errors: Record<string, string> = {}
  if (!name.ok) {
    errors['name'] = name.message
  }
  if (!summary.ok) {
    errors['summary'] = summary.message
  }
  if (!background.ok) {
    errors['background'] = background.message
  }

  if (Object.keys(errors).length > 0) {
    return context.html(
      <NewProjectPage
        visit={visitOf(context)}
        initiatorName={viewer.acting.name}
        values={{ name: form('name'), summary: form('summary'), background: form('background') }}
        errors={errors}
      />,
      UNPROCESSABLE
    )
  }

  const result = await createProject(
    context.env.DB,
    viewer,
    {
      name: name.ok ? name.value : '',
      summary: summary.ok ? summary.value : '',
      background: background.ok ? background.value : ''
    },
    operationOf(context)
  )
  if (result.status === 'done') {
    return context.redirect(appendNotice(PROJECT_PATHS.project(result.id), 'created'), SEE_OTHER)
  }
  return context.html(
    <NewProjectPage
      visit={visitOf(context)}
      initiatorName={viewer.acting.name}
      notice={PROJECT_FAILURES[result.status]}
      values={{ name: form('name'), summary: form('summary'), background: form('background') }}
    />,
    UNPROCESSABLE
  )
})

// ---------------------------------------------------------------- 项目页

projectRoutes.get(PROJECT_PATHS.project(':projectId'), async (context) =>
  showProject(context, projectIdOf(context))
)

projectRoutes.post(PROJECT_PATHS.publish(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const form = await readForm(context)
  const input = form('visibility')
  const visibility = isVisibility(input) ? input : 'invite_only'
  const result = await publishProject(context.env.DB, viewer, projectId, visibility, operationOf(context))
  return afterWrite(context, projectId, result, 'published')
})

projectRoutes.post(PROJECT_PATHS.apply(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const form = await readForm(context)
  const note = parseField(applyNoteSchema, form('note'))
  if (!note.ok) {
    return showProject(context, projectId, {
      applyDraft: { value: form('note'), error: note.message },
      status: UNPROCESSABLE
    })
  }
  const result = await applyToJoin(context.env.DB, viewer, projectId, note.value, operationOf(context))
  return afterWrite(context, projectId, result, 'applied')
})

projectRoutes.post(PROJECT_PATHS.follow(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const result = await followProject(context.env.DB, viewer, projectId, operationOf(context))
  return afterWrite(context, projectId, result, 'followed')
})

projectRoutes.post(PROJECT_PATHS.review(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const form = await readForm(context)
  const subjectId = parseField(idSchema, form('subjectId'))
  if (!subjectId.ok) {
    throw notFoundError()
  }
  const result = await reviewApplication(
    context.env.DB,
    viewer,
    projectId,
    subjectId.value,
    form('decision') === 'accept',
    operationOf(context)
  )
  return afterWrite(context, projectId, result, 'reviewed')
})

projectRoutes.post(PROJECT_PATHS.advance(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const form = await readForm(context)
  const stage = form('stage')
  if (!isProjectStage(stage)) {
    return showProject(context, projectId, {
      notice: PROJECT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const result = await advanceProject(context.env.DB, viewer, projectId, stage, operationOf(context))
  // 条件没满足：把还差什么原样说出来，而不是一句「你现在不能做这件事」。
  if (result.status === 'blocked') {
    return showProject(context, projectId, {
      notice: {
        tone: 'warning',
        title: `还不能进入「${STAGE_LABELS[result.to]}」。`,
        text: result.reasons.join('')
      },
      status: UNPROCESSABLE
    })
  }
  return afterWrite(context, projectId, result, 'advanced')
})

projectRoutes.post(PROJECT_PATHS.terminate(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const form = await readForm(context)
  const reason = parseField(terminateReasonSchema, form('reason'))
  if (!reason.ok) {
    return showProject(context, projectId, {
      terminateDraft: { value: form('reason'), error: reason.message },
      status: UNPROCESSABLE
    })
  }
  const result = await terminateProject(context.env.DB, viewer, projectId, reason.value, operationOf(context))
  return afterWrite(context, projectId, result, 'terminated')
})

projectRoutes.post(PROJECT_PATHS.invite(':projectId'), async (context) => {
  const projectId = projectIdOf(context)
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.project(projectId))
  if (viewer instanceof Response) {
    return viewer
  }
  const form = await readForm(context)
  const note = parseField(inviteNoteSchema, form('note'))
  // 角色意向可以不选，所以这里不挡：选了就带上，没选就是一封普通邀请。
  // 选了一个不属于本项目的角色时，写入语句自己会挡住（见 insertInviteStatement）。
  const roleId = inviteRoleSchema.parse(form('roleId'))
  const result = await createInvite(
    context.env.DB,
    viewer,
    projectId,
    { note: note.ok ? note.value : '', maxUses: null, expiresAt: null, roleId },
    operationOf(context)
  )
  return afterWrite(context, projectId, result, 'invited')
})

// ---------------------------------------------------------------- 邀请入口

projectRoutes.get(PROJECT_PATHS.join(':projectId', ':code'), async (context) => {
  const projectId = projectIdOf(context)
  const code = context.req.param('code') ?? ''
  const checked = await checkInvite(context.env.DB, projectId, code, operationOf(context).now)
  if (checked.status === 'not_found') {
    throw notFoundError()
  }
  return context.html(
    <JoinPage
      visit={visitOf(context)}
      projectId={projectId}
      code={code}
      check={checked}
      signedIn={viewerOf(context) !== null}
    />
  )
})

projectRoutes.post(PROJECT_PATHS.join(':projectId', ':code'), async (context) => {
  const projectId = projectIdOf(context)
  const code = context.req.param('code') ?? ''
  const viewer = viewerOrRedirect(context, PROJECT_PATHS.join(projectId, code))
  if (viewer instanceof Response) {
    return viewer
  }
  const result = await joinByInvite(context.env.DB, viewer, projectId, code, operationOf(context))
  if (result.status === 'done') {
    return context.redirect(appendNotice(PROJECT_PATHS.project(projectId), 'joined'), SEE_OTHER)
  }
  if (result.status === 'not_found') {
    throw notFoundError()
  }
  const checked = await checkInvite(context.env.DB, projectId, code, operationOf(context).now)
  if (checked.status === 'not_found') {
    throw notFoundError()
  }
  return context.html(
    <JoinPage
      visit={visitOf(context)}
      projectId={projectId}
      code={code}
      check={checked}
      signedIn
      notice={PROJECT_FAILURES[result.status]}
    />,
    UNPROCESSABLE
  )
})
