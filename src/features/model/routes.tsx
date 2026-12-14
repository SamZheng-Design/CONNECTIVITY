/**
 * 项目页 · 生意的网址。
 *
 * GET  /p/:projectId/model         这门生意怎么算、各方分多少
 * POST /p/:projectId/model/apply   套用一个已有的模型（抄一份进来）
 *
 * 这几条归在 model 功能里，不归 projects：
 * 这样 projects 不用反过来引用 model，省掉一圈相互引用。
 * 项目本身的信息经由 projects 的出口 getProject 取，两边各守各的边界（依赖规则 3）。
 *
 * 看不到的项目一律返回“页面不存在”，不透露它的存在（PRE-SETTING 第 2.4 节 BE2）。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import { getTemplateDetail, listTemplateVersionsByStatus } from '../library'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import { MODEL_FAILURES, resolveModelNotice } from './notices'
import { ProjectModelPage } from './pages/ProjectModelPage'
import type { ModelChoice } from './pages/ProjectModelPage'
import { applyTemplate, getProjectModel } from './service'

export const modelRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 一次最多列出多少个可套用的模型。 */
const CHOICE_LIMIT = 200

/**
 * 找到这个项目，并判断访问者看得到、改不改得了。
 *
 * 看不到时返回 null，调用方一律当作“页面不存在”：
 * 不能让人靠“这个地址报的是 403 还是 404”猜出项目存在。
 */
async function openProject(context: Context<AppEnv>, projectId: string): Promise<ProjectView | null> {
  return await getProject(context.env.DB, projectId, viewerOf(context))
}

/** 页面要用的项目基本信息。 */
function projectOf(view: ProjectView) {
  return {
    id: view.project.id,
    name: view.project.name,
    code: view.project.code,
    href: PROJECT_PATHS.project(view.project.id)
  }
}

/** 本页的两个地址。 */
function pathsOf(projectId: string) {
  return {
    model: PROJECT_PATHS.model(projectId),
    applyTemplate: PROJECT_PATHS.applyTemplate(projectId)
  }
}

/** 可以套用的模型：全部已发布的版本，写成「行业 / 业务 / 店型 v3」。 */
async function modelChoices(context: Context<AppEnv>): Promise<ModelChoice[]> {
  const rows = await listTemplateVersionsByStatus(context.env.DB, 'published', CHOICE_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    label: `${row.sector_name} / ${row.bu_name} / ${row.sbu_name} v${row.version}`
  }))
}

modelRoutes.get(PROJECT_PATHS.model(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取。
  // 不写 `?? ''` 兜底：那段代码永远走不到，留着只会让人以为它在起作用（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await openProject(context, projectId)
  if (project === null) {
    throw notFoundError()
  }
  const view = await getProjectModel(context.env.DB, projectId, {
    canView: project.actions.includes('view_detail'),
    canEdit: project.actions.includes('edit_model'),
    templateVersionId: project.project.template?.versionId ?? null
  })
  // 只看得到摘要的人（关注、申请中、公开项目的路人）看不到这门生意怎么算：
  // 这一页是项目内部的内容（R12）。
  if (view === null) {
    throw notFoundError()
  }
  return context.html(
    <ProjectModelPage
      visit={visitOf(context)}
      project={projectOf(project)}
      paths={pathsOf(projectId)}
      view={view}
      choices={view.empty && view.editable ? await modelChoices(context) : []}
      notice={resolveModelNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

modelRoutes.post(PROJECT_PATHS.applyTemplate(':projectId'), async (context) => {
  // 同上：路由匹配上了，:projectId 就必定在。
  const { projectId } = context.req.param() as { projectId: string }
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  const project = await openProject(context, projectId)
  if (project === null) {
    throw notFoundError()
  }

  const renderFailure = async (
    failure: (typeof MODEL_FAILURES)[keyof typeof MODEL_FAILURES],
    errors?: Record<string, string>
  ) => {
    const view = await getProjectModel(context.env.DB, projectId, {
      canView: project.actions.includes('view_detail'),
      canEdit: project.actions.includes('edit_model'),
      templateVersionId: project.project.template?.versionId ?? null
    })
    if (view === null) {
      throw notFoundError()
    }
    return context.html(
      <ProjectModelPage
        visit={visitOf(context)}
        project={projectOf(project)}
        paths={pathsOf(projectId)}
        view={view}
        choices={view.empty && view.editable ? await modelChoices(context) : []}
        notice={failure}
        errors={errors}
      />,
      UNPROCESSABLE
    )
  }

  if (!project.actions.includes('edit_model')) {
    return await renderFailure(MODEL_FAILURES.not_allowed)
  }

  const form = await readForm(context)
  const templateVersionId = parseField(idSchema, form('templateVersionId'))
  if (!templateVersionId.ok) {
    return await renderFailure(MODEL_FAILURES.template_unusable, {
      templateVersionId: '请选择一个版本。'
    })
  }

  // 套用只在空项目上做。已经有内容时不覆盖：
  // 悄悄盖掉别人填了一半的参数，比报错难查得多。
  const before = await getProjectModel(context.env.DB, projectId, {
    canView: true,
    canEdit: true,
    templateVersionId: null
  })
  if (before !== null && !before.empty) {
    return await renderFailure(MODEL_FAILURES.already_filled)
  }

  const detail = await getTemplateDetail(context.env.DB, templateVersionId.value)
  if (detail === null || detail.content.status !== 'published') {
    return await renderFailure(MODEL_FAILURES.template_unusable, {
      templateVersionId: '这一版不是已发布的版本。'
    })
  }

  // 量不在模板里：量属于项目，不属于模板。所以这里抄的是参数和角色，
  // 量由发起方自己加（见「自己从零搭」那条路）。
  const label = `${detail.path.sector} / ${detail.path.unit} / ${detail.path.sbu} v${detail.content.version}`
  const result = await applyTemplate(
    context.env.DB,
    viewer,
    projectId,
    { versionId: templateVersionId.value, label, content: detail.content },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderFailure(MODEL_FAILURES[result.status])
  }
  return context.redirect(appendNotice(PROJECT_PATHS.model(projectId), 'applied'), SEE_OTHER)
})
