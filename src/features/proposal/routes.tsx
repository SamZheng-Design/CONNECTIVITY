/**
 * 项目页 · 方案的网址。
 *
 * GET  /p/:projectId/proposal               当前这一版、确认进度、历史版本
 * POST /p/:projectId/proposal/versions      发布一个方案版本（只有发起方）
 * POST /p/:projectId/proposal/confirmations 确认一件事（项目里的人都能做）
 *
 * 这几条归在 proposal 功能里，不归 projects：这样 projects 不用反过来引用 proposal。
 * 项目本身的信息经由 projects 的出口 getProject 取（依赖规则 3）。
 *
 * 看不到的项目一律返回「页面不存在」，不透露它的存在（PRE-SETTING 第 2.4 节 BE2）。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { PROPOSAL_FAILURES, resolveProposalNotice } from './notices'
import { ProjectProposalPage } from './pages/ProjectProposalPage'
import { confirmNoteSchema, firstMessage, proposalSummarySchema } from './schema'
import { isConfirmationKind } from './kinds'
import { confirm, getProposal, publishVersion } from './service'

export const proposalRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 本页用到的全部地址。页面不自己拼网址。 */
function pathsOf(projectId: string) {
  return {
    model: PROJECT_PATHS.model(projectId),
    roles: PROJECT_PATHS.roles(projectId),
    proposal: PROJECT_PATHS.proposal(projectId),
    publish: PROJECT_PATHS.publishProposal(projectId),
    confirm: PROJECT_PATHS.confirmProposal(projectId)
  }
}

/**
 * 渲染项目页 · 方案。正常打开和各种填错都走这一份。
 *
 * 只留一份的理由和前两页一样：每一处都要先判「这个人看不看得到」，
 * 抄几遍的话，以后改可见性要记得几处一起改，那是迟早要漏的。
 */
async function renderProposal(
  context: Context<AppEnv>,
  project: ProjectView,
  options: { notice?: NoticeMessage | null; errors?: Record<string, string>; status?: 422 } = {}
): Promise<Response> {
  // 只看得到摘要的人（关注、申请中、公开项目的路人）看不到这一页：
  // 方案的内容是项目内部的东西（R12）。
  if (!project.actions.includes('view_detail')) {
    throw notFoundError()
  }
  const projectId = project.project.id
  const viewer = viewerOf(context)
  const view = await getProposal(context.env.DB, projectId, {
    // 应该确认的是全体成员，不只是承担了角色的人：
    // 没承担角色的成员（比如还在看的投资人）也要对这门生意表态。
    members: project.members.map((member) => ({
      subjectId: member.subjectId,
      subjectName: member.subjectName
    })),
    mySubjectIds: viewer === null ? [] : viewer.subjects.map((subject) => subject.id),
    canPublish: project.actions.includes('publish_proposal')
  })

  const page = (
    <ProjectProposalPage
      visit={visitOf(context)}
      project={{
        id: projectId,
        name: project.project.name,
        code: project.project.code,
        href: PROJECT_PATHS.project(projectId)
      }}
      paths={pathsOf(projectId)}
      view={view}
      canConfirm={project.actions.includes('confirm_proposal')}
      notice={options.notice}
      errors={options.errors}
    />
  )
  return options.status === undefined ? context.html(page) : context.html(page, options.status)
}

proposalRoutes.get(PROJECT_PATHS.proposal(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await getProject(context.env.DB, projectId, viewerOf(context))
  if (project === null) {
    throw notFoundError()
  }
  return await renderProposal(context, project, {
    notice: resolveProposalNotice(context.req.query(NOTICE_PARAMETER))
  })
})

/**
 * 两条写入共用的开头：认人、找项目。
 *
 * 权限各自判：发布只有发起方能做，确认项目里的人都能做。
 * 这正是 R13 的分界——条款由发起方录入，但认不认要各方自己点头。
 */
async function openProject(
  context: Context<AppEnv>,
  projectId: string
): Promise<{ ok: true; viewer: Viewer; project: ProjectView } | { ok: false; response: Response }> {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return { ok: false, response: loginRedirect(context) }
  }
  const project = await getProject(context.env.DB, projectId, viewer)
  if (project === null) {
    throw notFoundError()
  }
  return { ok: true, viewer, project }
}

proposalRoutes.post(PROJECT_PATHS.publishProposal(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openProject(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (!opened.project.actions.includes('publish_proposal')) {
    return await renderProposal(context, opened.project, {
      notice: PROPOSAL_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }

  const form = await readForm(context)
  const summary = proposalSummarySchema.safeParse(form('summary'))
  if (!summary.success) {
    return await renderProposal(context, opened.project, {
      notice: PROPOSAL_FAILURES.invalid,
      errors: { summary: firstMessage(summary.error, '改动说明太长了。') },
      status: UNPROCESSABLE
    })
  }

  const result = await publishVersion(
    context.env.DB,
    opened.viewer,
    projectId,
    summary.data,
    operationOf(context)
  )
  if (result.status === 'not_ready') {
    return await renderProposal(context, opened.project, {
      notice: {
        ...PROPOSAL_FAILURES.not_ready,
        text: `${result.text} 去「生意」那一页的「投资权益」里补齐。`
      },
      status: UNPROCESSABLE
    })
  }
  if (result.status !== 'done') {
    return await renderProposal(context, opened.project, {
      notice: PROPOSAL_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.proposal(projectId), 'published'), SEE_OTHER)
})

proposalRoutes.post(PROJECT_PATHS.confirmProposal(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openProject(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 确认是「项目里的人」的权利，不是发起方的特权。
  if (!opened.project.actions.includes('confirm_proposal')) {
    return await renderProposal(context, opened.project, {
      notice: PROPOSAL_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }

  const form = await readForm(context)
  const versionId = parseField(idSchema, form('versionId'))
  const rawKind = form('kind')
  const note = confirmNoteSchema.safeParse(form('note'))

  const errors: Record<string, string> = {}
  if (!note.success) {
    errors[`confirm-note-${rawKind}`] = firstMessage(note.error, '这句话太长了。')
  }
  // 三项并进同一个 gate：过了这一关，下面三个值都一定在（DR-017）。
  if (!versionId.ok || !isConfirmationKind(rawKind) || !note.success) {
    return await renderProposal(context, opened.project, {
      notice: PROPOSAL_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE
    })
  }

  const result = await confirm(
    context.env.DB,
    opened.viewer,
    projectId,
    { versionId: versionId.value, kind: rawKind, note: note.data },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderProposal(context, opened.project, {
      notice: PROPOSAL_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.proposal(projectId), 'confirmed'), SEE_OTHER)
})
