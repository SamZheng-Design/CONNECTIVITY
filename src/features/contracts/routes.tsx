/**
 * 项目页 · 合约的网址。
 *
 * GET  /p/:projectId/contracts           合约清单、签署进度
 * POST /p/:projectId/contracts/generate  按当前方案生成合约（只有发起方）
 * POST /p/:projectId/contracts/sign      签一份合约（只有当事方本人）
 *
 * 这几条归在 contracts 功能里，不归 projects：这样 projects 不用反过来引用它。
 * 项目本身的信息经由 projects 的出口 getProject 取（依赖规则 3）。
 *
 * 看不到的项目一律返回「页面不存在」，不透露它的存在（PRE-SETTING 第 2.4 节 BE2）。
 *
 * **签字要求「已开户」。** 它是法律行为，门槛比看和确认都高
 * （见 src/domain/permissions 里的 contract.sign）。生成合约不卡这一条：
 * 那只是把条款整理出来，还没有人签字。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import { stageAllows, stageRefusal } from '../../domain/lifecycle'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { CONTRACT_FAILURES, resolveContractNotice } from './notices'
import { ProjectContractsPage } from './pages/ProjectContractsPage'
import { generateContracts, getContracts, signContract } from './service'

export const contractRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 本页用到的全部地址。页面不自己拼网址。 */
function pathsOf(projectId: string) {
  return {
    model: PROJECT_PATHS.model(projectId),
    roles: PROJECT_PATHS.roles(projectId),
    proposal: PROJECT_PATHS.proposal(projectId),
    contracts: PROJECT_PATHS.contracts(projectId),
    generate: PROJECT_PATHS.generateContracts(projectId),
    sign: PROJECT_PATHS.signContract(projectId)
  }
}

/**
 * 渲染项目页 · 合约。正常打开和各种失败都走这一份。
 *
 * 只留一份的理由和前几页一样：每一处都要先判「这个人看不看得到」，
 * 抄几遍的话，以后改可见性要记得几处一起改，那是迟早要漏的。
 */
async function renderContracts(
  context: Context<AppEnv>,
  project: ProjectView,
  options: { notice?: NoticeMessage | null; status?: 422 } = {}
): Promise<Response> {
  // 只看得到摘要的人（关注、申请中、公开项目的路人）看不到这一页：
  // 合约的内容是项目内部的东西（R12）。
  if (!project.actions.includes('view_detail')) {
    throw notFoundError()
  }
  const projectId = project.project.id
  const viewer = viewerOf(context)
  const view = await getContracts(context.env.DB, projectId, {
    mySubjectIds: viewer === null ? [] : viewer.subjects.map((subject) => subject.id),
    // 生成合约是发起方的事：和「改这门生意怎么算」同一条权限（R13）。
    canGenerate: project.actions.includes('publish_proposal')
  })

  const page = (
    <ProjectContractsPage
      visit={visitOf(context)}
      project={{
        id: projectId,
        name: project.project.name,
        code: project.project.code,
        href: PROJECT_PATHS.project(projectId)
      }}
      paths={pathsOf(projectId)}
      view={view}
      notice={options.notice}
    />
  )
  return options.status === undefined ? context.html(page) : context.html(page, options.status)
}

contractRoutes.get(PROJECT_PATHS.contracts(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await getProject(context.env.DB, projectId, viewerOf(context))
  if (project === null) {
    throw notFoundError()
  }
  return await renderContracts(context, project, {
    notice: resolveContractNotice(context.req.query(NOTICE_PARAMETER))
  })
})

/** 两条写入共用的开头：认人、找项目。权限各自判。 */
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

/**
 * 生成和签署合约只在各自的阶段办（docs/PRE-SETTING.md 第 4.1 节，DR-050）。
 * 不在这个阶段时返回要显示的那句话：现在在哪个阶段、这件事要到哪个阶段。
 */
function wrongStage(project: ProjectView): NoticeMessage | null {
  const stage = project.project.stage
  return stageAllows(stage, 'contracts') ? null : { tone: 'warning', ...stageRefusal(stage, 'contracts') }
}

contractRoutes.post(PROJECT_PATHS.generateContracts(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openProject(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (!opened.project.actions.includes('publish_proposal')) {
    return await renderContracts(context, opened.project, {
      notice: CONTRACT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderContracts(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const result = await generateContracts(
    context.env.DB,
    opened.viewer,
    projectId,
    opened.project.project.name,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderContracts(context, opened.project, {
      notice: CONTRACT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.contracts(projectId), 'generated'), SEE_OTHER)
})

contractRoutes.post(PROJECT_PATHS.signContract(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openProject(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  // 签字是法律行为，要求「已开户」。看和确认都不卡这一条，签字卡。
  const blocked = requireAction(context, 'contract.sign', PROJECT_PATHS.contracts(projectId))
  if (blocked !== null) {
    return blocked
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderContracts(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const contractId = parseField(idSchema, form('contractId'))
  if (!contractId.ok) {
    return await renderContracts(context, opened.project, {
      notice: CONTRACT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const result = await signContract(
    context.env.DB,
    opened.viewer,
    projectId,
    contractId.value,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderContracts(context, opened.project, {
      notice: CONTRACT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.contracts(projectId), 'signed'), SEE_OTHER)
})
