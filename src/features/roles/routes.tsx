/**
 * 项目页 · 各方的网址。
 *
 * GET  /p/:projectId/roles                这一项多少钱，由谁分担
 * POST /p/:projectId/roles/participations 把一位已加入的成员指派到一个角色上
 * POST /p/:projectId/roles/units          改一方承担的份数
 * POST /p/:projectId/roles/remove         把一方从一个角色上去掉
 *
 * 这几条归在 roles 功能里，不归 projects：这样 projects 不用反过来引用 roles。
 * 项目本身的信息经由 projects 的出口 getProject 取，两边各守各的边界（依赖规则 3）。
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
import type { AssignCandidate } from './components/AssignForm'
import type { PartyRow, RoleBlock } from './components/RoleParties'
import { getRateable, resolveReputationNotice } from '../reputation'
import { resolveRolesNotice, ROLES_FAILURES } from './notices'
import { ProjectRolesPage } from './pages/ProjectRolesPage'
import { assignNoteSchema, firstMessage, unitsSchema } from './schema'
import {
  addParticipation,
  getModelWithParticipations,
  removeParticipation,
  setParticipationUnits
} from './service'

export const rolesRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 本页用到的全部地址。页面不自己拼网址。 */
function pathsOf(projectId: string) {
  return {
    model: PROJECT_PATHS.model(projectId),
    roles: PROJECT_PATHS.roles(projectId),
    addParticipation: PROJECT_PATHS.addParticipation(projectId),
    setUnits: PROJECT_PATHS.setParticipationUnits(projectId),
    remove: PROJECT_PATHS.removeParticipation(projectId),
    rate: PROJECT_PATHS.rate(projectId),
    // 发邀请那条路由归 projects 功能，这里只借它的地址：
    // 管理人谈完一方之后，最自然的下一步就是把人请进来。
    invite: PROJECT_PATHS.invite(projectId)
  }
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

/**
 * 渲染项目页 · 各方。正常打开和各种填错都走这一份。
 *
 * 只留一份的理由和「生意」那一页一样：每一处都要先判「这个人看不看得到」，
 * 抄几遍的话，以后改可见性要记得几处一起改，那是迟早要漏的。
 *
 * @param status 不给就是 200；填错时给 422，原页重显
 */
async function renderRoles(
  context: Context<AppEnv>,
  project: ProjectView,
  options: { notice?: NoticeMessage | null; errors?: Record<string, string>; status?: 422 } = {}
): Promise<Response> {
  // 只看得到摘要的人（关注、申请中、公开项目的路人）看不到这一页：
  // 谁承担了哪个角色是项目内部的内容（R12）。
  if (!project.actions.includes('view_detail')) {
    throw notFoundError()
  }
  const projectId = project.project.id
  const { model, participations } = await getModelWithParticipations(context.env.DB, projectId)

  // 每个角色一块：这一项总共多少钱（来自经营账），下面是分担它的几方。
  // 一个角色在分账单上可能有好几行（几方分担），也可能只有一行「还没有人承担」。
  const roles: RoleBlock[] = model.roles.map((role) => {
    const lines = model.participation.lines.filter((line) => line.roleId === role.id)
    const parties: PartyRow[] = []
    for (const line of lines) {
      // subjectId 为空的那一行是「还没有人承担」的占位，不是一方。
      if (line.subjectId === null) {
        continue
      }
      const record = participations.find(
        (item) => item.roleId === role.id && item.subjectId === line.subjectId
      )
      // 参与账的行和参与表的行是同一批数据算出来的，所以必定对得上。
      // 不写 `?? 默认值` 兜底：那一支永远走不到，留着只会让人以为它在起作用（DR-017）。
      if (record === undefined) {
        continue
      }
      parties.push({
        participationId: record.id,
        subjectId: record.subjectId,
        subjectName: record.subjectName,
        subjectKind: record.subjectKind,
        units: record.units,
        amountCents: line.amountCents,
        equityCents: line.equityCents,
        note: record.note
      })
    }
    return {
      roleId: role.id,
      roleName: role.name,
      stage: role.stage,
      reward: role.reward,
      // 试算给每个角色至少一行，所以第一行必定在（DR-017）。
      claim: (lines[0] as (typeof lines)[number]).claim,
      // 这一项总共多少：几方分担时是各方之和，没人承担时就是那一行占位的金额。
      totalCents: lines.reduce((sum, line) => sum + line.amountCents, 0),
      basis: (lines[0] as (typeof lines)[number]).basis,
      parties
    }
  })

  // 可以指派的人：已经加入这个项目的成员。
  // 不含申请中和只关注的人——他们还没进来，不能承担角色。
  const candidates: AssignCandidate[] = project.members.map((member) => ({
    subjectId: member.subjectId,
    subjectName: member.subjectName,
    subjectKind: member.subjectKind
  }))

  // 这个访问者自己承担了什么。被动方进来最先要看的就是这一块。
  const viewer = viewerOf(context)
  const mySubjectIds = viewer === null ? [] : viewer.subjects.map((subject) => subject.id)
  const mine = roles.flatMap((role) =>
    role.parties
      .filter((party) => mySubjectIds.includes(party.subjectId))
      .map((party) => ({
        roleName: role.roleName,
        amountCents: party.amountCents,
        equityCents: party.equityCents,
        units: party.units
      }))
  )

  // 互评：同一个项目里共事过的人才评得了。只在走到分账之后才有意义，
  // 但入口一直在——评价本来就该在共事过程中随时给，不必等项目结束。
  const rateable = await getRateable(context.env.DB, projectId, mySubjectIds)

  const page = (
    <ProjectRolesPage
      visit={visitOf(context)}
      project={projectOf(project)}
      paths={pathsOf(projectId)}
      roles={roles}
      candidates={candidates}
      editable={project.actions.includes('edit_model')}
      mine={mine}
      rateable={rateable}
      notice={options.notice}
      errors={options.errors}
    />
  )
  return options.status === undefined ? context.html(page) : context.html(page, options.status)
}

rolesRoutes.get(PROJECT_PATHS.roles(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await getProject(context.env.DB, projectId, viewerOf(context))
  if (project === null) {
    throw notFoundError()
  }
  return await renderRoles(context, project, {
    notice:
      resolveRolesNotice(context.req.query(NOTICE_PARAMETER)) ??
      resolveReputationNotice(context.req.query(NOTICE_PARAMETER))
  })
})

/**
 * 三条写入共用的开头：认人、找项目、判权限。
 *
 * 谁承担哪个角色由发起方录入（R13）：条款和人选都是线下谈定的，
 * 线上只是如实记下来。别人看得到全部，但改不了。
 */
async function openForEdit(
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
  if (!project.actions.includes('edit_model')) {
    return {
      ok: false,
      response: await renderRoles(context, project, {
        notice: ROLES_FAILURES.not_allowed,
        status: UNPROCESSABLE
      })
    }
  }
  return { ok: true, viewer, project }
}

rolesRoutes.post(PROJECT_PATHS.addParticipation(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  const form = await readForm(context)
  const roleId = parseField(idSchema, form('roleId'))
  const subjectId = parseField(idSchema, form('subjectId'))
  const units = unitsSchema.safeParse(form('units'))
  const note = assignNoteSchema.safeParse(form('note'))

  const errors: Record<string, string> = {}
  if (!roleId.ok) {
    errors['roleId'] = '请选择一个角色。'
  }
  if (!subjectId.ok) {
    errors[`subject-${form('roleId')}`] = '请选择一位已经加入项目的成员。'
  }
  if (!units.success) {
    errors[`new-units-${form('roleId')}`] = firstMessage(units.error, '份数填得不对。')
  }
  if (!note.success) {
    errors[`note-${form('roleId')}`] = firstMessage(note.error, '备注太长了。')
  }
  // 四项并进同一个 gate：过了这一关，下面四个值都一定在（DR-017）。
  if (!roleId.ok || !subjectId.ok || !units.success || !note.success) {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE
    })
  }

  // 只能指派已经加入项目的成员。线下谈好的人也要先注册、先进项目——
  // 平台里不存在一个本人从没登录过的「人」，凭空造一个占位主体会一路污染下游。
  const member = opened.project.members.find((item) => item.subjectId === subjectId.value)
  if (member === undefined) {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES.invalid,
      errors: { [`subject-${roleId.value}`]: '这个人还不是项目成员。先邀请他加入，再指派角色。' },
      status: UNPROCESSABLE
    })
  }

  const role = opened.project.actions.includes('view_detail')
    ? (await getModelWithParticipations(context.env.DB, projectId)).model.roles.find(
        (item) => item.id === roleId.value
      )
    : undefined
  if (role === undefined) {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const result = await addParticipation(
    context.env.DB,
    opened.viewer,
    projectId,
    {
      roleId: roleId.value,
      subjectId: subjectId.value,
      subjectName: member.subjectName,
      roleName: role.name,
      units: units.data,
      note: note.data
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.roles(projectId), 'assigned'), SEE_OTHER)
})

rolesRoutes.post(PROJECT_PATHS.setParticipationUnits(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  const form = await readForm(context)
  const participationId = parseField(idSchema, form('participationId'))
  const units = unitsSchema.safeParse(form('units'))
  if (!participationId.ok || !units.success) {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES.invalid,
      errors: units.success
        ? {}
        : { [`units-${form('participationId')}`]: firstMessage(units.error, '份数填得不对。') },
      status: UNPROCESSABLE
    })
  }

  const result = await setParticipationUnits(
    context.env.DB,
    opened.viewer,
    projectId,
    participationId.value,
    units.data,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.roles(projectId), 'units_changed'), SEE_OTHER)
})

rolesRoutes.post(PROJECT_PATHS.removeParticipation(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  const form = await readForm(context)
  const participationId = parseField(idSchema, form('participationId'))
  if (!participationId.ok) {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES.invalid,
      status: UNPROCESSABLE
    })
  }

  const result = await removeParticipation(
    context.env.DB,
    opened.viewer,
    projectId,
    participationId.value,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderRoles(context, opened.project, {
      notice: ROLES_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.roles(projectId), 'removed'), SEE_OTHER)
})
