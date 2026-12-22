/**
 * 项目页 · 募资的网址。
 *
 * GET  /p/:projectId/funding            要约清单、募资进度、认购入口
 * POST /p/:projectId/funding/offers     开一份要约（只有发起方）
 * POST /p/:projectId/funding/close      停止认购（只有发起方）
 * POST /p/:projectId/funding/subscribe  认一笔（已实名即可）
 * POST /p/:projectId/funding/withdraw   撤回自己的那一笔（只有本人）
 *
 * **这一页和前几页有一处不同：项目外的人也看得到。**
 * 别的子页都要求 view_detail，募资只要求 view_summary——
 * 募资的意义就是让还没进来的人看到机会（PRE-SETTING 第 4.2 节）。
 * 但看得到的东西不一样：项目外的人看得到条件和剩余份数，
 * 看不到已认名单（R12：项目内全透明，外人只看摘要）。
 *
 * 认购要求「已实名」（funding.subscribe），出钱要求「已开户」（funding.pay，B11）。
 * 认购只是一个承诺，所以门槛低一级；真金白银进账户那一步才要开户。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import { getModelWithParticipations } from '../roles'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import { stageAllows, stageRefusal } from '../../domain/lifecycle'
import { seatLabel } from '../../domain/terms'
import { canPerform } from '../../domain/permissions/actions'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { FUNDING_FAILURES, resolveFundingNotice } from './notices'
import { ProjectFundingPage } from './pages/ProjectFundingPage'
import {
  closesAtSchema,
  minUnitsSchema,
  offerNoteSchema,
  subscribeNoteSchema,
  parseNumber,
  subscribeUnitsSchema,
  totalUnitsSchema,
  unitPriceSchema
} from './schema'
import { closeOffer, getFunding, openOffer, subscribe, withdraw } from './service'

export const fundingRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 本页用到的全部地址。页面不自己拼网址。 */
function pathsOf(projectId: string) {
  return {
    model: PROJECT_PATHS.model(projectId),
    roles: PROJECT_PATHS.roles(projectId),
    proposal: PROJECT_PATHS.proposal(projectId),
    funding: PROJECT_PATHS.funding(projectId),
    contracts: PROJECT_PATHS.contracts(projectId),
    openOffer: PROJECT_PATHS.openOffer(projectId),
    closeOffer: PROJECT_PATHS.closeOffer(projectId),
    subscribe: PROJECT_PATHS.subscribe(projectId),
    withdraw: PROJECT_PATHS.withdraw(projectId)
  }
}

/**
 * 渲染项目页 · 募资。正常打开和各种失败都走这一份。
 *
 * 和别的子页只差一处：这里判的是 view_summary，不是 view_detail。
 * 募资就是给还没进来的人看的。
 */
async function renderFunding(
  context: Context<AppEnv>,
  project: ProjectView,
  options: { notice?: NoticeMessage | null; status?: 422 } = {}
): Promise<Response> {
  if (!project.actions.includes('view_summary')) {
    throw notFoundError()
  }
  const projectId = project.project.id
  const viewer = viewerOf(context)
  const insider = project.actions.includes('view_detail')

  // 资金角色的清单从「生意」那边取：角色条款归 model 功能管，这里不读角色表。
  const { model } = await getModelWithParticipations(context.env.DB, projectId)
  const capitalRoles = model.roles
    .filter((role) => role.category === 'capital')
    .map((role) => ({
      roleId: role.id,
      roleName: role.name,
      amountCents: role.amountCents ?? 0,
      rights: seatLabel({ debt: model.capital.debt, share: model.capital.share }, role)
    }))

  const view = await getFunding(context.env.DB, projectId, {
    // 项目外的人看不到已认名单（R12），所以给一个空的主体清单，
    // 页面上也就不会有「你认了」这类标记。
    mySubjectIds: viewer === null ? [] : viewer.subjects.map((subject) => subject.id),
    canManage: project.actions.includes('publish_proposal'),
    // 认购要求已实名。没到级别的人照样看得到这一页，只是点下去会被门槛带去认证。
    canSubscribe: viewer !== null && canPerform(viewer.acting.level, 'funding.subscribe'),
    outsider: !insider,
    now: operationOf(context).now,
    capitalRoles
  })

  // 项目外的人看不到谁认了多少。条件和剩余份数照常显示——那是要约本身。
  const safe = insider
    ? view
    : {
        ...view,
        offers: view.offers.map((offer) => ({ ...offer, subscriptions: [] }))
      }

  const page = (
    <ProjectFundingPage
      visit={visitOf(context)}
      project={{
        id: projectId,
        name: project.project.name,
        code: project.project.code,
        href: PROJECT_PATHS.project(projectId)
      }}
      paths={pathsOf(projectId)}
      view={safe}
      notice={options.notice}
    />
  )
  return options.status === undefined ? context.html(page) : context.html(page, options.status)
}

fundingRoutes.get(PROJECT_PATHS.funding(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await getProject(context.env.DB, projectId, viewerOf(context))
  if (project === null) {
    throw notFoundError()
  }
  return await renderFunding(context, project, {
    notice: resolveFundingNotice(context.req.query(NOTICE_PARAMETER))
  })
})

/** 四条写入共用的开头：认人、找项目。权限各自判。 */
async function openForWrite(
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
 * 开要约、认购、撤回只在各自的阶段办（docs/PRE-SETTING.md 第 4.1 节，DR-050）。
 * 不在这个阶段时返回要显示的那句话：现在在哪个阶段、这件事要到哪个阶段。
 */
function wrongStage(project: ProjectView): NoticeMessage | null {
  const stage = project.project.stage
  return stageAllows(stage, 'funding') ? null : { tone: 'warning', ...stageRefusal(stage, 'funding') }
}

/**
 * 一段文字读成整数。读不出来返回 null，由各处给自己的提示。
 *
 * 入参是 string 不是 string | undefined：readForm 没这一项时给的是空字符串，
 * 永远不会是 undefined。多判一次 undefined 就是一支走不到的分支（DR-017）。
 */
function readInteger(value: string): number | null {
  if (value.trim() === '') {
    return null
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** 一段文字按「元」读成「分」。页面上填的是元，库里存的是分（R7：整数分）。 */
function readYuanAsCents(value: string): number | null {
  const yuan = readInteger(value)
  return yuan === null ? null : Math.round(yuan * 100)
}

/** 开要约的某一项填得不对：把那一项的原话端出去，而不是一句「格式错误」。 */
async function badOffer(context: Context<AppEnv>, project: ProjectView, message: string): Promise<Response> {
  return await renderFunding(context, project, {
    notice: { tone: 'warning', title: '这份要约开不了。', text: message },
    status: UNPROCESSABLE
  })
}

fundingRoutes.post(PROJECT_PATHS.openOffer(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 开要约和「改这门生意怎么算」同一条权限：条件是发起方定的（R13）。
  if (!opened.project.actions.includes('publish_proposal')) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderFunding(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const roleId = parseField(idSchema, form('roleId'))
  const unitPrice = parseNumber(unitPriceSchema, readYuanAsCents(form('unitPriceYuan')))
  const totalUnits = parseNumber(totalUnitsSchema, readInteger(form('totalUnits')))
  const minUnits = parseNumber(minUnitsSchema, readInteger(form('minUnits')))
  const closesAt = parseField(closesAtSchema, form('closesAt'))
  const note = parseField(offerNoteSchema, form('note'))

  if (!roleId.ok) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  // 五项里有一项不合格就停在这里，把那一项的原话给出去。
  // 挨个判而不是放进数组循环：循环之后 TypeScript 看不出已经收窄，
  // 还得再补一段永远走不到的兜底，那是死代码（DR-017）。
  if (!unitPrice.ok) {
    return await badOffer(context, opened.project, unitPrice.message)
  }
  if (!totalUnits.ok) {
    return await badOffer(context, opened.project, totalUnits.message)
  }
  if (!minUnits.ok) {
    return await badOffer(context, opened.project, minUnits.message)
  }
  if (!closesAt.ok) {
    return await badOffer(context, opened.project, closesAt.message)
  }
  if (!note.ok) {
    return await badOffer(context, opened.project, note.message)
  }

  const role = (await getModelWithParticipations(context.env.DB, projectId)).model.roles.find(
    (item) => item.id === roleId.value
  )
  if (role === undefined) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  // 只有出钱的角色谈得上认购。数据库那边也拦着（触发器 offer_role_must_be_capital），
  // 但 repo 的 SQL 条件会先一步返回 0 行，那时候已经分不出是「没这个角色」
  // 还是「这个角色不出钱」。所以判在这里——这里手上有角色的类别。
  if (role.category !== 'capital') {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_capital,
      status: UNPROCESSABLE
    })
  }

  const result = await openOffer(
    context.env.DB,
    opened.viewer,
    projectId,
    {
      roleId: roleId.value,
      roleName: role.name,
      unitPriceCents: unitPrice.value,
      totalUnits: totalUnits.value,
      minUnits: minUnits.value,
      closesAt: closesAt.value,
      note: note.value
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.funding(projectId), 'opened'), SEE_OTHER)
})

// 停止认购不看阶段：还开着的要约随时可以停。项目退回别的阶段之后停不掉，
// 「先停止认购才能进入签约」那一条就永远过不去了。
fundingRoutes.post(PROJECT_PATHS.closeOffer(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (!opened.project.actions.includes('publish_proposal')) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }

  const form = await readForm(context)
  const offerId = parseField(idSchema, form('offerId'))
  if (!offerId.ok) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const result = await closeOffer(
    context.env.DB,
    opened.viewer,
    projectId,
    offerId.value,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.funding(projectId), 'closed'), SEE_OTHER)
})

fundingRoutes.post(PROJECT_PATHS.subscribe(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 认购要求已实名。出钱（B11）才要求已开户——认购只是一个承诺。
  const blocked = requireAction(context, 'funding.subscribe', PROJECT_PATHS.funding(projectId))
  if (blocked !== null) {
    return blocked
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderFunding(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const offerId = parseField(idSchema, form('offerId'))
  const units = parseNumber(subscribeUnitsSchema, readInteger(form('units')))
  const note = parseField(subscribeNoteSchema, form('note'))

  if (!offerId.ok) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  if (!units.ok) {
    return await renderFunding(context, opened.project, {
      notice: { tone: 'warning', title: '这个份数认不了。', text: units.message },
      status: UNPROCESSABLE
    })
  }
  if (!note.ok) {
    return await renderFunding(context, opened.project, {
      notice: { tone: 'warning', title: '附言太长了。', text: note.message },
      status: UNPROCESSABLE
    })
  }

  const result = await subscribe(
    context.env.DB,
    opened.viewer,
    projectId,
    { offerId: offerId.value, units: units.value, note: note.value },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.funding(projectId), 'subscribed'), SEE_OTHER)
})

fundingRoutes.post(PROJECT_PATHS.withdraw(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderFunding(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const subscriptionId = parseField(idSchema, form('subscriptionId'))
  if (!subscriptionId.ok) {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const result = await withdraw(
    context.env.DB,
    opened.viewer,
    projectId,
    subscriptionId.value,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderFunding(context, opened.project, {
      notice: FUNDING_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.funding(projectId), 'withdrawn'), SEE_OTHER)
})
