/**
 * 项目页 · 到位的网址。
 *
 * GET  /p/:projectId/ledger            账户、应到位清单、到位进度
 * POST /p/:projectId/ledger/account    开立项目账户（只有发起方）
 * POST /p/:projectId/ledger/list       按已签的合约列清单（只有发起方）
 * POST /p/:projectId/ledger/deliver    说「我交了」（只有本人）
 * POST /p/:projectId/ledger/verify     核验（只有发起方）
 * POST /p/:projectId/ledger/return     打回（只有发起方）
 *
 * 这一页是项目内部的事，要求 view_detail：谁出了多少钱不是对外的信息（R12）。
 * 和「募资」那一页正好相反——那一页是给还没进来的人看的。
 *
 * **出钱要求「已开户」**（funding.pay）。认购只是一个承诺，所以门槛低一级；
 * 真金白银进账户这一步才要开户。非现金交付不卡这一条：交房子不需要支付账户。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import { getContracts } from '../contracts'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import { getModelWithParticipations } from '../roles'
import { stageAllows, stageRefusal } from '../../domain/lifecycle'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { LEDGER_FAILURES, resolveLedgerNotice } from './notices'
import { listPledgedByParticipation } from './repo'
import { ProjectLedgerPage } from './pages/ProjectLedgerPage'
import { deliverNoteSchema } from './schema'
import {
  getLedger,
  listContributionsFor,
  markDelivered,
  openAccount,
  returnContribution,
  verifyContribution
} from './service'
import type { ContributionSource } from './service'

export const ledgerRoutes = new Hono<AppEnv>()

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
    ledger: PROJECT_PATHS.ledger(projectId),
    openAccount: PROJECT_PATHS.openAccount(projectId),
    list: PROJECT_PATHS.listContributions(projectId),
    deliver: PROJECT_PATHS.deliverContribution(projectId),
    verify: PROJECT_PATHS.verifyContribution(projectId),
    return: PROJECT_PATHS.returnContribution(projectId)
  }
}

/** 渲染项目页 · 到位。正常打开和各种失败都走这一份。 */
async function renderLedger(
  context: Context<AppEnv>,
  project: ProjectView,
  options: { notice?: NoticeMessage | null; status?: 422 } = {}
): Promise<Response> {
  // 谁出了多少钱是项目内部的事（R12）。只看得到摘要的人打不开这一页。
  if (!project.actions.includes('view_detail')) {
    throw notFoundError()
  }
  const projectId = project.project.id
  const viewer = viewerOf(context)
  const view = await getLedger(context.env.DB, projectId, {
    mySubjectIds: viewer === null ? [] : viewer.subjects.map((subject) => subject.id),
    // 开户、列清单、核验和「改这门生意怎么算」同一条权限（R13）。
    canManage: project.actions.includes('publish_proposal')
  })

  const page = (
    <ProjectLedgerPage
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

ledgerRoutes.get(PROJECT_PATHS.ledger(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await getProject(context.env.DB, projectId, viewerOf(context))
  if (project === null) {
    throw notFoundError()
  }
  return await renderLedger(context, project, {
    notice: resolveLedgerNotice(context.req.query(NOTICE_PARAMETER))
  })
})

/** 五条写入共用的开头：认人、找项目。权限各自判。 */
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

/** 发起方才做得了的三件事共用的判断。 */
function notOwner(project: ProjectView): boolean {
  return !project.actions.includes('publish_proposal')
}

/**
 * 开账户、列清单、交付、核验只在各自的阶段办（docs/PRE-SETTING.md 第 4.1 节，DR-050）。
 * 不在这个阶段时返回要显示的那句话：现在在哪个阶段、这件事要到哪个阶段。
 */
function wrongStage(project: ProjectView): NoticeMessage | null {
  const stage = project.project.stage
  return stageAllows(stage, 'ledger') ? null : { tone: 'warning', ...stageRefusal(stage, 'ledger') }
}

ledgerRoutes.post(PROJECT_PATHS.openAccount(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderLedger(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const result = await openAccount(
    context.env.DB,
    opened.viewer,
    projectId,
    opened.project.project.name,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.ledger(projectId), 'account_opened'), SEE_OTHER)
})

ledgerRoutes.post(PROJECT_PATHS.listContributions(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderLedger(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  // 到位是按合约来的。合约没签完就列清单，列出来的数没有合约撑着。
  const contracts = await getContracts(context.env.DB, projectId, {
    mySubjectIds: [],
    canGenerate: false
  })
  if (contracts.totalCount === 0 || contracts.signedCount < contracts.totalCount) {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES.not_all_signed,
      status: UNPROCESSABLE
    })
  }

  // 每一行参与该出什么：角色是不是出钱的，取自「生意」那一页的角色类别；
  // 出钱的那几项应出多少，取自认购（见 service 里为什么不让手填）。
  const [{ model, participations }, pledged] = await Promise.all([
    getModelWithParticipations(context.env.DB, projectId),
    listPledgedByParticipation(context.env.DB, projectId)
  ])

  const sources: ContributionSource[] = participations.map((item) => {
    const role = model.roles.find((candidate) => candidate.id === item.roleId)
    // 参与是按角色建的，所以这里必定找得到那个角色；不写兜底分支（DR-017）。
    const capital = role?.category === 'capital'
    return {
      participationId: item.id,
      subjectId: item.subjectId,
      roleName: item.roleName,
      capital,
      amountCents: pledged.get(item.id) ?? 0
    }
  })

  const result = await listContributionsFor(
    context.env.DB,
    opened.viewer,
    projectId,
    sources,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.ledger(projectId), 'listed'), SEE_OTHER)
})

ledgerRoutes.post(PROJECT_PATHS.deliverContribution(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 出钱要求「已开户」。认购只是承诺，门槛低一级；真金白银这一步才要开户。
  const blocked = requireAction(context, 'funding.pay', PROJECT_PATHS.ledger(projectId))
  if (blocked !== null) {
    return blocked
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderLedger(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const contributionId = parseField(idSchema, form('contributionId'))
  const note = parseField(deliverNoteSchema, form('note'))
  if (!contributionId.ok) {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  if (!note.ok) {
    return await renderLedger(context, opened.project, {
      notice: { tone: 'warning', title: '说明太长了。', text: note.message },
      status: UNPROCESSABLE
    })
  }

  const result = await markDelivered(
    context.env.DB,
    opened.viewer,
    projectId,
    contributionId.value,
    note.value,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.ledger(projectId), 'delivered'), SEE_OTHER)
})

/** 核验和打回只差一个动作，其余完全一样，所以共用一段。 */
async function reviewContribution(context: Context<AppEnv>, action: 'verify' | 'return'): Promise<Response> {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderLedger(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const contributionId = parseField(idSchema, form('contributionId'))
  if (!contributionId.ok) {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const run = action === 'verify' ? verifyContribution : returnContribution
  const result = await run(
    context.env.DB,
    opened.viewer,
    projectId,
    contributionId.value,
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderLedger(context, opened.project, {
      notice: LEDGER_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  const notice = action === 'verify' ? 'verified' : 'returned'
  return context.redirect(appendNotice(PROJECT_PATHS.ledger(projectId), notice), SEE_OTHER)
}

ledgerRoutes.post(
  PROJECT_PATHS.verifyContribution(':projectId'),
  async (context) => await reviewContribution(context, 'verify')
)

ledgerRoutes.post(
  PROJECT_PATHS.returnContribution(':projectId'),
  async (context) => await reviewContribution(context, 'return')
)
