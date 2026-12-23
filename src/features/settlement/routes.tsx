/**
 * 项目页 · 结算的网址。
 *
 * GET  /p/:projectId/settlement          结算期、分账单、台账
 * POST /p/:projectId/settlement/periods  开一期（只有发起方）
 * POST /p/:projectId/settlement/figures  录这一期的实际经营数据（只有发起方）
 * POST /p/:projectId/settlement/compute  按合约核算（只有发起方）
 * POST /p/:projectId/settlement/respond  认可或提异议（只有当事方本人）
 * POST /p/:projectId/settlement/reopen   退回重算（只有发起方）
 * POST /p/:projectId/settlement/settle   执行分配（只有发起方）
 * POST /p/:projectId/settlement/plan     钱不够付时，录一份各方谈定的实付方案（只有发起方）
 * POST /p/:projectId/settlement/debts/waive  放弃别人欠自己的一笔款（只有本人）
 *
 * 这一页是项目内部的事，要求 view_detail：谁分到多少不是对外的信息（R12）。
 *
 * **收款要求「已开户」**（payout.receive）。和出钱那一步同一个级别——
 * 钱要打到你名下，就得有一个真实的、核过身份的收款账户。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { loginRedirect } from '../auth'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import { getModelWithParticipations } from '../roles'
import { formatMoney } from '../../design/format/money'
import { stageAllows, stageRefusal } from '../../domain/lifecycle'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { RESOLUTION_FAILURES, SETTLEMENT_FAILURES, resolveSettlementNotice } from './notices'
import { ProjectSettlementPage } from './pages/ProjectSettlementPage'
import {
  parseNumber,
  payoutNoteSchema,
  periodAmountSchema,
  periodLabelSchema,
  planNoteSchema,
  sourceSchema
} from './schema'
import {
  computePeriod,
  getSettlement,
  openPeriod,
  planPeriod,
  recordFigures,
  reopenPeriod,
  respondToPayout,
  settlePeriod,
  waiveDebt
} from './service'
import type { PlanLine, SettlementBasis } from './service'
import {
  executeResolution,
  getResolutions,
  proposeResolution,
  respondToResolution,
  withdrawResolution
} from './resolutions.service'

export const settlementRoutes = new Hono<AppEnv>()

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
    settlement: PROJECT_PATHS.settlement(projectId),
    openPeriod: PROJECT_PATHS.openPeriod(projectId),
    record: PROJECT_PATHS.recordFigures(projectId),
    compute: PROJECT_PATHS.computePeriod(projectId),
    respond: PROJECT_PATHS.respondPayout(projectId),
    reopen: PROJECT_PATHS.reopenPeriod(projectId),
    settle: PROJECT_PATHS.settlePeriod(projectId),
    plan: PROJECT_PATHS.planPeriod(projectId),
    waiveDebt: PROJECT_PATHS.waiveDebt(projectId),
    proposeResolution: PROJECT_PATHS.proposeResolution(projectId),
    respondResolution: PROJECT_PATHS.respondResolution(projectId),
    withdrawResolution: PROJECT_PATHS.withdrawResolution(projectId),
    executeResolution: PROJECT_PATHS.executeResolution(projectId)
  }
}

/** 渲染项目页 · 结算。正常打开和各种失败都走这一份。 */
async function renderSettlement(
  context: Context<AppEnv>,
  project: ProjectView,
  options: { notice?: NoticeMessage | null; status?: 422 } = {}
): Promise<Response> {
  // 谁分到多少是项目内部的事（R12）。只看得到摘要的人打不开这一页。
  if (!project.actions.includes('view_detail')) {
    throw notFoundError()
  }
  const projectId = project.project.id
  // 走到这里 view_detail 必定成立，而它只发给项目里的人——项目里的人一定登录过。
  // 所以 viewer 不会是 null；没登录的人在上一行就被当成「页面不存在」挡掉了。
  // 不写兜底分支（DR-017）。
  const viewer = viewerOf(context) as Viewer
  const view = await getSettlement(context.env.DB, projectId, {
    mySubjectIds: viewer.subjects.map((subject) => subject.id),
    // 开期、录数、核算、执行和「改这门生意怎么算」同一条权限（R13）。
    canManage: project.actions.includes('publish_proposal')
  })
  const resolutions = await getResolutions(context.env.DB, projectId, {
    mySubjectIds: viewer.subjects.map((subject) => subject.id),
    // 分红和清算也只在「运营」阶段办；结束之后只剩下看。
    canManage:
      project.actions.includes('publish_proposal') && stageAllows(project.project.stage, 'settlement')
  })

  const page = (
    <ProjectSettlementPage
      visit={visitOf(context)}
      project={{
        id: projectId,
        name: project.project.name,
        code: project.project.code,
        href: PROJECT_PATHS.project(projectId)
      }}
      paths={pathsOf(projectId)}
      view={view}
      resolutions={resolutions}
      notice={options.notice}
    />
  )
  return options.status === undefined ? context.html(page) : context.html(page, options.status)
}

settlementRoutes.get(PROJECT_PATHS.settlement(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await getProject(context.env.DB, projectId, viewerOf(context))
  if (project === null) {
    throw notFoundError()
  }
  return await renderSettlement(context, project, {
    notice: resolveSettlementNotice(context.req.query(NOTICE_PARAMETER))
  })
})

/** 六条写入共用的开头：认人、找项目。权限各自判。 */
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

/** 发起方才做得了的那几件事共用的判断。 */
function notOwner(project: ProjectView): boolean {
  return !project.actions.includes('publish_proposal')
}

/** 一段文字读成整数。读不出来返回 null。 */
function readInteger(value: string): number | null {
  if (value.trim() === '') {
    return null
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** 一段文字按「元」读成「分」。页面上填的是元，库里存的是分（R7）。 */
function readYuanAsCents(value: string): number | null {
  const yuan = readInteger(value)
  return yuan === null ? null : Math.round(yuan * 100)
}

/**
 * 角色条款和参与，从「生意」「各方」两边取。核算一期、分红、清算用的都是这一套，
 * 和当初签约时是同一份——不另存一份，也就不会漂移。
 */
async function basisOf(context: Context<AppEnv>, projectId: string): Promise<SettlementBasis> {
  const { model, participations } = await getModelWithParticipations(context.env.DB, projectId)
  return {
    classes: { debt: model.capital.debt, share: model.capital.share },
    roles: model.roles.map((role) => ({
      id: role.id,
      name: role.name,
      stage: role.stage,
      reward: role.reward,
      amountCents: role.amountCents ?? undefined,
      perMille: role.perMille ?? undefined,
      base: role.base ?? undefined,
      weight: role.weight ?? undefined,
      priority: role.priority,
      lends: role.lends,
      shareUnits: role.shareUnits,
      equityUnits: role.equityUnits
    })),
    participations: participations.map((item) => ({
      id: item.id,
      roleId: item.roleId,
      subjectId: item.subjectId,
      subjectName: item.subjectName,
      units: item.units
    }))
  }
}

/** 填错了：把那一项的原话端出去，而不是一句「格式错误」。 */
async function badInput(
  context: Context<AppEnv>,
  project: ProjectView,
  title: string,
  message: string
): Promise<Response> {
  return await renderSettlement(context, project, {
    notice: { tone: 'warning', title, text: message },
    status: UNPROCESSABLE
  })
}

/**
 * 开期、录数、核算、确认、分配只在各自的阶段办（docs/PRE-SETTING.md 第 4.1 节，DR-050）。
 * 不在这个阶段时返回要显示的那句话：现在在哪个阶段、这件事要到哪个阶段。
 */
function wrongStage(project: ProjectView): NoticeMessage | null {
  const stage = project.project.stage
  return stageAllows(stage, 'settlement') ? null : { tone: 'warning', ...stageRefusal(stage, 'settlement') }
}

settlementRoutes.post(PROJECT_PATHS.openPeriod(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const label = parseField(periodLabelSchema, form('label'))
  if (!label.ok) {
    return await badInput(context, opened.project, '这一期开不了。', label.message)
  }

  const result = await openPeriod(context.env.DB, opened.viewer, projectId, label.value, operationOf(context))
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'opened'), SEE_OTHER)
})

settlementRoutes.post(PROJECT_PATHS.recordFigures(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const periodId = parseField(idSchema, form('periodId'))
  const revenue = parseNumber(periodAmountSchema, readYuanAsCents(form('revenueYuan')))
  const cost = parseNumber(periodAmountSchema, readYuanAsCents(form('costYuan')))
  const source = parseField(sourceSchema, form('source'))

  if (!periodId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  if (!revenue.ok) {
    return await badInput(context, opened.project, '收入填得不对。', revenue.message)
  }
  if (!cost.ok) {
    return await badInput(context, opened.project, '成本填得不对。', cost.message)
  }
  if (!source.ok) {
    return await badInput(context, opened.project, '来源说明太长了。', source.message)
  }

  const result = await recordFigures(
    context.env.DB,
    opened.viewer,
    projectId,
    {
      periodId: periodId.value,
      revenueCents: revenue.value,
      costCents: cost.value,
      source: source.value
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'recorded'), SEE_OTHER)
})

settlementRoutes.post(PROJECT_PATHS.computePeriod(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const periodId = parseField(idSchema, form('periodId'))
  if (!periodId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const basis = await basisOf(context, projectId)

  const result = await computePeriod(
    context.env.DB,
    opened.viewer,
    projectId,
    periodId.value,
    basis,
    operationOf(context)
  )
  if (result.status === 'not_ready') {
    return await renderSettlement(context, opened.project, {
      notice: { ...SETTLEMENT_FAILURES.not_ready, text: result.text },
      status: UNPROCESSABLE
    })
  }
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'computed'), SEE_OTHER)
})

settlementRoutes.post(PROJECT_PATHS.respondPayout(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 钱要打到你名下，就得有一个核过身份的收款账户。和出钱那一步同一个级别。
  const blocked = requireAction(context, 'payout.receive', PROJECT_PATHS.settlement(projectId))
  if (blocked !== null) {
    return blocked
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const payoutId = parseField(idSchema, form('payoutId'))
  const note = parseField(payoutNoteSchema, form('note'))
  if (!payoutId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  if (!note.ok) {
    return await badInput(context, opened.project, '说明太长了。', note.message)
  }

  const result = await respondToPayout(
    context.env.DB,
    opened.viewer,
    projectId,
    { payoutId: payoutId.value, agree: form('agree') === 'yes', note: note.value },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'responded'), SEE_OTHER)
})

/** 退回重算和执行分配只差一个动作，其余完全一样，所以共用一段。 */
async function advancePeriod(context: Context<AppEnv>, action: 'reopen' | 'settle'): Promise<Response> {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  if (notOwner(opened.project)) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const periodId = parseField(idSchema, form('periodId'))
  if (!periodId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  const run = action === 'reopen' ? reopenPeriod : settlePeriod
  const result = await run(context.env.DB, opened.viewer, projectId, periodId.value, operationOf(context))
  // 钱不够：把差多少说出来。只说「不够」的话，发起方没法去跟各方谈。
  if (result.status === 'insufficient_funds') {
    return await renderSettlement(context, opened.project, {
      notice: {
        ...SETTLEMENT_FAILURES.insufficient_funds,
        title: `经营收款不够付这一期，还差 ${formatMoney(result.shortfallCents)}，没有执行分配。`
      },
      status: UNPROCESSABLE
    })
  }
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  const notice = action === 'reopen' ? 'reopened' : 'settled'
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), notice), SEE_OTHER)
}

settlementRoutes.post(
  PROJECT_PATHS.reopenPeriod(':projectId'),
  async (context) => await advancePeriod(context, 'reopen')
)

settlementRoutes.post(
  PROJECT_PATHS.settlePeriod(':projectId'),
  async (context) => await advancePeriod(context, 'settle')
)

settlementRoutes.post(PROJECT_PATHS.planPeriod(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 方案由发起方录——但他替不了任何人同意：录完之后每一行都要本人重新确认。
  if (notOwner(opened.project)) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_allowed,
      status: UNPROCESSABLE
    })
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const periodId = parseField(idSchema, form('periodId'))
  if (!periodId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  const note = parseField(planNoteSchema, form('note'))
  if (!note.ok) {
    return await badInput(context, opened.project, '方案还差一句说明。', note.message)
  }

  // 表单里带着这一期每一行分账的编号；每一行各有「实付多少」和「没付的那部分怎么办」两项。
  const lines: PlanLine[] = []
  for (const payoutId of form('payoutIds')
    .split(',')
    .filter((item) => item !== '')) {
    const pay = parseNumber(periodAmountSchema, readYuanAsCents(form(`pay_${payoutId}`)))
    if (!pay.ok) {
      return await badInput(context, opened.project, '有一行的实付金额填得不对。', pay.message)
    }
    const rest = form(`rest_${payoutId}`)
    lines.push({
      payoutId,
      payCents: pay.value,
      rest: rest === 'deferred' || rest === 'waived' ? rest : null
    })
  }

  const result = await planPeriod(
    context.env.DB,
    opened.viewer,
    projectId,
    { periodId: periodId.value, note: note.value, lines },
    operationOf(context)
  )
  if (result.status === 'plan_invalid') {
    return await renderSettlement(context, opened.project, {
      notice: { ...SETTLEMENT_FAILURES.plan_invalid, text: result.text },
      status: UNPROCESSABLE
    })
  }
  if (result.status === 'plan_short') {
    return await renderSettlement(context, opened.project, {
      notice: {
        ...SETTLEMENT_FAILURES.plan_short,
        title: `照这份方案付，钱还是不够，还差 ${formatMoney(result.shortfallCents)}。`
      },
      status: UNPROCESSABLE
    })
  }
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'planned'), SEE_OTHER)
})

settlementRoutes.post(PROJECT_PATHS.waiveDebt(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }

  const form = await readForm(context)
  const debtId = parseField(idSchema, form('debtId'))
  if (!debtId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }

  // 放不放弃只有本人说了算，服务里按「这笔欠的是不是他」判。
  const result = await waiveDebt(context.env.DB, opened.viewer, projectId, debtId.value, operationOf(context))
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: SETTLEMENT_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'waived'), SEE_OTHER)
})

// ---------------------------------------------------------------- 分红和清算

/** 提出、撤回、执行都是发起方的事，开头一样：认人、判阶段、判权限。 */
async function openForResolution(
  context: Context<AppEnv>
): Promise<{ ok: true; viewer: Viewer; project: ProjectView } | { ok: false; response: Response }> {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened
  }
  // 先看阶段：项目结束之后发起方也只剩下看，这时说“项目在结束阶段”比说“你做不了”实在。
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return {
      ok: false,
      response: await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
    }
  }
  if (notOwner(opened.project)) {
    return {
      ok: false,
      response: await renderSettlement(context, opened.project, {
        notice: RESOLUTION_FAILURES.not_allowed,
        status: UNPROCESSABLE
      })
    }
  }
  return opened
}

/** 一次决议没办成时给人看的话。带数的那几种把数填进去。 */
function resolutionFailure(
  result: Exclude<Awaited<ReturnType<typeof proposeResolution>>, { status: 'done' }>
): NoticeMessage {
  if (result.status === 'not_ready') {
    return { ...RESOLUTION_FAILURES.not_ready, text: result.text }
  }
  if (result.status === 'over_retained') {
    return {
      ...RESOLUTION_FAILURES.over_retained,
      title: `现在最多能分红 ${formatMoney(result.availableCents)}，这一次没有提出。`
    }
  }
  return RESOLUTION_FAILURES[result.status]
}

settlementRoutes.post(PROJECT_PATHS.proposeResolution(':projectId'), async (context) => {
  const opened = await openForResolution(context)
  if (!opened.ok) {
    return opened.response
  }
  const projectId = opened.project.project.id
  const form = await readForm(context)
  const kind = form('kind') === 'liquidation' ? 'liquidation' : 'dividend'
  const note = parseField(payoutNoteSchema, form('note'))
  if (!note.ok) {
    return await badInput(context, opened.project, '说明太长了。', note.message)
  }
  // 清算分的是账上全部的钱，不用填金额。
  const amount =
    kind === 'liquidation'
      ? ({ ok: true, value: 0 } as const)
      : parseNumber(periodAmountSchema, readYuanAsCents(form('amountYuan')))
  if (!amount.ok || (kind === 'dividend' && amount.value === 0)) {
    return await badInput(
      context,
      opened.project,
      '分红的金额没填对。',
      amount.ok ? '分红要大于零。' : amount.message
    )
  }

  const result = await proposeResolution(
    context.env.DB,
    opened.viewer,
    projectId,
    { kind, amountCents: amount.value, note: note.value },
    await basisOf(context, projectId),
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: resolutionFailure(result),
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.settlement(projectId), 'resolution_proposed'), SEE_OTHER)
})

settlementRoutes.post(PROJECT_PATHS.respondResolution(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForWrite(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  // 钱要打到你名下，就得有一个核过身份的收款账户。和确认分账同一个级别。
  const blocked = requireAction(context, 'payout.receive', PROJECT_PATHS.settlement(projectId))
  if (blocked !== null) {
    return blocked
  }
  const refused = wrongStage(opened.project)
  if (refused !== null) {
    return await renderSettlement(context, opened.project, { notice: refused, status: UNPROCESSABLE })
  }
  const form = await readForm(context)
  const lineId = parseField(idSchema, form('lineId'))
  const note = parseField(payoutNoteSchema, form('note'))
  if (!lineId.ok) {
    return await renderSettlement(context, opened.project, {
      notice: RESOLUTION_FAILURES.not_found,
      status: UNPROCESSABLE
    })
  }
  if (!note.ok) {
    return await badInput(context, opened.project, '说明太长了。', note.message)
  }
  const agree = form('agree') === 'yes'
  const result = await respondToResolution(
    context.env.DB,
    opened.viewer,
    projectId,
    { lineId: lineId.value, agree, note: note.value },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: resolutionFailure(result),
      status: UNPROCESSABLE
    })
  }
  return context.redirect(
    appendNotice(PROJECT_PATHS.settlement(projectId), agree ? 'resolution_confirmed' : 'resolution_rejected'),
    SEE_OTHER
  )
})

/** 撤回和执行只差一个动作，其余完全一样，所以共用一段。 */
async function closeResolution(context: Context<AppEnv>, action: 'withdraw' | 'execute'): Promise<Response> {
  const opened = await openForResolution(context)
  if (!opened.ok) {
    return opened.response
  }
  const projectId = opened.project.project.id
  const run = action === 'withdraw' ? withdrawResolution : executeResolution
  const result = await run(context.env.DB, opened.viewer, projectId, operationOf(context))
  if (result.status !== 'done') {
    return await renderSettlement(context, opened.project, {
      notice: resolutionFailure(result),
      status: UNPROCESSABLE
    })
  }
  return context.redirect(
    appendNotice(
      PROJECT_PATHS.settlement(projectId),
      action === 'withdraw' ? 'resolution_withdrawn' : 'resolution_done'
    ),
    SEE_OTHER
  )
}

settlementRoutes.post(
  PROJECT_PATHS.withdrawResolution(':projectId'),
  async (context) => await closeResolution(context, 'withdraw')
)

settlementRoutes.post(
  PROJECT_PATHS.executeResolution(':projectId'),
  async (context) => await closeResolution(context, 'execute')
)
