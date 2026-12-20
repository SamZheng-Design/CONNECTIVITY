/**
 * 结算与分账的业务流程：每一期录实际经营数据，按合约算出各方应得，各方确认，执行分配。
 *
 * 负责：开期、录数、核算、确认与异议、执行分配、台账。
 * 不负责：SQL（见 repo.ts）；怎么算（见 src/domain/terms）；**真的付钱**（见 src/providers/payment）。
 *
 * **这一块最重要的一句话：它和 B06 用的是同一个引擎。**
 *
 *   B06 经营账喂进去的是「这门生意**打算**怎么做」——计划的收入和成本。
 *   这里喂进去的是「这一期**实际**做成了什么样」——真实的收入和成本。
 *
 * 同一段代码、同一套角色条款，只是基数不同。所以分账的口径和当初签约时
 * 看到的口径必然一致——不是「我们保证一致」，而是它们本来就是一个东西。
 * 要是另写一套分账算法，两边迟早会漂移，而漂移的那一天没有人会发现。
 *
 * 这一块守五条：
 *
 *   R2 R3 一行参与一行分账。一人两角就是两行，分开算、分开确认、分开付。
 *   R7    整数分，各方之和严格等于总额。由 splitByWeights 保证。
 *   R8    台账只追加。更正靠追加一条冲正，不改历史。
 *   R9    收入、利润、可分配现金是三个数，分开算分开显示。
 *   R13   开期、录数、核算、执行是发起方的事；确认和提异议只有当事方本人做得了。
 */
import { calculateParticipation } from '../../domain/terms'
import type { RoleTerms } from '../../domain/terms'
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { getPaymentProvider } from '../../providers/payment'
import { doneStatements, noticeStatements } from '../notifications'
import type { NoticeRequest } from '../notifications'
import { projectEventStatement, PROJECT_PATHS } from '../projects'
import {
  deletePendingPayoutsStatement,
  findPayout,
  findPeriod,
  insertEntryStatement,
  insertPayoutStatement,
  insertPeriodStatement,
  listEntries,
  listHoldings,
  listPayouts,
  listPeriods,
  listRecentSettlements,
  markComputedStatement,
  markPaidStatement,
  markReopenedStatement,
  markSettledStatement,
  nextSequence,
  respondPayoutStatement,
  updateFiguresStatement
} from './repo'
import type { EntryRow, PayoutRow, PayoutStatusValue, PeriodRow, PeriodStatusValue } from './repo'

/** 一次写入的结果。 */
export type SettlementWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'not_collecting' }
  | { status: 'not_confirming' }
  | { status: 'already_open' }
  | { status: 'nothing_to_compute' }
  | { status: 'has_disputes' }
  | { status: 'not_all_confirmed' }
  | { status: 'insufficient_funds'; shortfallCents: number }

/** 页面上的一行分账。 */
export type PayoutView = {
  id: string
  roleName: string
  subjectId: string
  subjectName: string
  stage: 'cost' | 'distribution'
  amountCents: number
  basis: string
  status: PayoutStatusValue
  note: string
  paidAt: string | null
  externalId: string
  /** 这一行是不是访问者自己的。只有自己的那几行能表态。 */
  mine: boolean
}

/** 页面上的一期。 */
export type PeriodView = {
  id: string
  sequence: number
  label: string
  revenueCents: number
  costCents: number
  /** 收入减成本。R9：和「可分配现金」是两个数，分开显示。 */
  profitCents: number
  /** 这一期可以分给各方的钱。成本段的角色在这之前已经扣掉了。 */
  distributableCents: number
  source: string
  status: PeriodStatusValue
  computedAt: string | null
  settledAt: string | null
  payouts: PayoutView[]
  /** 这一期分出去的合计。 */
  totalCents: number
  confirmedCount: number
  disputedCount: number
  paidCount: number
  /** 访问者自己还没表态的那几行。 */
  mine: PayoutView[]
}

/** 台账上的一笔。 */
export type EntryView = {
  id: string
  direction: 'in' | 'out'
  kind: EntryRow['kind']
  amountCents: number
  summary: string
  externalId: string
  occurredAt: string
}

/** 项目页 · 结算要显示的全部内容。 */
export type SettlementView = {
  periods: PeriodView[]
  /** 还开着的那一期。没有时为 null。 */
  current: PeriodView | null
  entries: EntryView[]
  /** 项目账户上现在有多少钱。由台账加减算出来，不单独存（R8）。 */
  balanceCents: number
  /** 其中投入款这一本：各方出资到位的合计。分配不动它。 */
  investedCents: number
  /** 其中经营收款这一本：历期收款减去已经分出去和付出去的。分配只从这里出。 */
  operatingCents: number
  /** 累计分给各方多少。 */
  distributedCents: number
  /** 访问者能不能开期、录数、核算、执行。只有发起方能（R13）。 */
  canManage: boolean
  /** 支付是不是模拟的。 */
  paymentSimulated: boolean
}

function toPayout(row: PayoutRow, mySubjectIds: string[]): PayoutView {
  return {
    id: row.id,
    roleName: row.role_name,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    stage: row.stage,
    amountCents: row.amount_cents,
    basis: row.basis,
    status: row.status,
    note: row.note,
    paidAt: row.paid_at,
    externalId: row.external_id,
    mine: mySubjectIds.includes(row.subject_id)
  }
}

/**
 * 这一期可以分给各方的钱。
 *
 * 收入减成本就是利润；可分配现金在这个 demo 里等于利润——
 * 一次性投入发生在到位那一步，不在经营期里反复扣。
 * 两个名字都留着是因为 R9 要求它们分开显示：以后加上折旧、税、留存之后，
 * 这两个数就会不一样，到那时只要改这一个函数。
 */
function figuresOf(row: PeriodRow): { profitCents: number; distributableCents: number } {
  const profitCents = row.revenue_cents - row.cost_cents
  return { profitCents, distributableCents: profitCents }
}

function toPeriod(row: PeriodRow, payouts: PayoutView[]): PeriodView {
  const figures = figuresOf(row)
  return {
    id: row.id,
    sequence: row.sequence,
    label: row.label,
    revenueCents: row.revenue_cents,
    costCents: row.cost_cents,
    profitCents: figures.profitCents,
    distributableCents: figures.distributableCents,
    source: row.source,
    status: row.status,
    computedAt: row.computed_at,
    settledAt: row.settled_at,
    payouts,
    totalCents: payouts.reduce((sum, item) => sum + item.amountCents, 0),
    confirmedCount: payouts.filter((item) => item.status === 'confirmed' || item.status === 'paid').length,
    disputedCount: payouts.filter((item) => item.status === 'disputed').length,
    paidCount: payouts.filter((item) => item.status === 'paid').length,
    mine: payouts.filter((item) => item.mine && item.status === 'pending')
  }
}

/** 台账上的余额：进的减出的。 */
function balanceOf(entries: EntryRow[]): number {
  return entries.reduce(
    (sum, entry) => sum + (entry.direction === 'in' ? entry.amount_cents : -entry.amount_cents),
    0
  )
}

/**
 * 投入款这一本：出资到位的合计（docs/PRE-SETTING.md 第 1 节，项目账户分两本台账）。
 * 余额减去它，就是经营收款那一本。
 */
function investedOf(entries: EntryRow[]): number {
  return entries
    .filter((entry) => entry.kind === 'contribution')
    .reduce((sum, entry) => sum + entry.amount_cents, 0)
}

/**
 * 取项目页 · 结算的内容。
 *
 * 余额由台账加减算出来，不单独存（R8）。和 B11 那一步是同一条规矩：
 * 同一笔钱存两处，一定有对不上的那天。
 */
export async function getSettlement(
  database: D1Database,
  projectId: string,
  context: { mySubjectIds: string[]; canManage: boolean }
): Promise<SettlementView> {
  const [periodRows, entryRows] = await Promise.all([
    listPeriods(database, projectId),
    listEntries(database, projectId)
  ])

  const periods: PeriodView[] = []
  for (const row of periodRows) {
    const payouts = await listPayouts(database, row.id)
    periods.push(
      toPeriod(
        row,
        payouts.map((item) => toPayout(item, context.mySubjectIds))
      )
    )
  }

  const balanceCents = balanceOf(entryRows)
  const investedCents = investedOf(entryRows)

  return {
    periods,
    current: periods.find((period) => period.status !== 'settled') ?? null,
    entries: entryRows.map((row) => ({
      id: row.id,
      direction: row.direction,
      kind: row.kind,
      amountCents: row.amount_cents,
      summary: row.summary,
      externalId: row.external_id,
      occurredAt: row.occurred_at
    })),
    balanceCents,
    investedCents,
    operatingCents: balanceCents - investedCents,
    distributedCents: entryRows
      .filter((entry) => entry.kind === 'payout')
      .reduce((sum, entry) => sum + entry.amount_cents, 0),
    canManage: context.canManage,
    paymentSimulated: getPaymentProvider().simulated
  }
}

/** 「我的权益」里的一行。 */
export type HoldingLine = {
  roleName: string
  stage: 'cost' | 'distribution'
  amountCents: number
  status: PayoutStatusValue
  basis: string
  periodLabel: string
}

/** 「我的权益」按项目分的一组。 */
export type HoldingGroup = {
  projectId: string
  projectName: string
  projectCode: string
  lines: HoldingLine[]
  /** 这个项目上累计应得多少。 */
  earnedCents: number
  /** 其中已经付出来的。 */
  paidCents: number
}

/**
 * 取一个人名下全部身份、全部项目的权益。
 *
 * 「应得」和「已得」分成两个数，不合并成一个「权益」：
 * 算出来了、认了、付了是三件事，合成一个数就分不出钱到底到没到。
 * 这和 R9 是同一条道理——看着像一个数的东西，往往是三个。
 *
 * 看的是**账户**名下的全部身份，不只是当前代表的那一个：
 * 一个人可能以个人身份投了一个项目，又以企业名义参与了另一个，两边都是他的钱。
 */
export async function getHoldings(database: D1Database, viewer: Viewer): Promise<HoldingGroup[]> {
  const rows = await listHoldings(
    database,
    viewer.subjects.map((subject) => subject.id)
  )

  const groups = new Map<string, HoldingGroup>()
  for (const row of rows) {
    let group = groups.get(row.project_id)
    if (group === undefined) {
      group = {
        projectId: row.project_id,
        projectName: row.project_name,
        projectCode: row.project_code,
        lines: [],
        earnedCents: 0,
        paidCents: 0
      }
      groups.set(row.project_id, group)
    }
    group.lines.push({
      roleName: row.role_name,
      stage: row.stage,
      amountCents: row.amount_cents,
      status: row.status,
      basis: row.basis,
      periodLabel: row.period_label
    })
    group.earnedCents += row.amount_cents
    if (row.status === 'paid') {
      group.paidCents += row.amount_cents
    }
  }
  return [...groups.values()]
}

/** 首页「最近分账」里的一行。 */
export type RecentSettlement = {
  projectId: string
  projectName: string
  periodLabel: string
  totalCents: number
  parties: number
  /** 是不是演示项目。 */
  demo: boolean
  /** 点过去落在那个项目的结算页上。 */
  href: string
}

/**
 * 最近几期已经分完的账。首页用它回答「这个平台上真的分出过钱吗」。
 *
 * 只取**已经执行分配**的期、**公开**的项目——两条都在 repo 的查询里钉着：
 * 算出来但还没分的，钱没到任何人手上；仅邀请的项目连存在都不该让外人知道（R12）。
 */
export async function getRecentSettlements(database: D1Database, limit: number): Promise<RecentSettlement[]> {
  const rows = await listRecentSettlements(database, limit)
  return rows.map((row) => ({
    projectId: row.project_id,
    projectName: row.project_name,
    periodLabel: row.period_label,
    totalCents: row.total_cents,
    parties: row.parties,
    demo: row.project_is_demo === 1,
    href: PROJECT_PATHS.settlement(row.project_id)
  }))
}

/**
 * 开一期结算。
 *
 * 同一时间只有一期开着：上一期没结算完就开下一期，两期的分账会同时等着确认，
 * 各方分不清自己在确认哪一期。
 */
export async function openPeriod(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  label: string,
  operation: Operation
): Promise<SettlementWriteResult> {
  const existing = await listPeriods(database, projectId)
  if (existing.some((row) => row.status !== 'settled')) {
    return { status: 'already_open' }
  }

  const sequence = await nextSequence(database, projectId)
  const id = newId()
  const at = operation.now.toISOString()
  const results = await database.batch([
    insertPeriodStatement(database, {
      id,
      projectId,
      sequence,
      label,
      accountId: actor.accountId,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'period.opened',
      actorSubjectId: actor.acting.id,
      summary: `开始第 ${sequence} 期结算：${label}`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.open',
      targetType: 'project',
      targetId: projectId,
      detail: { sequence, label },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id } : { status: 'not_found' }
}

/** 第一条语句有没有真的改到行。 */
function changed(results: D1Result[]): boolean {
  const first = results[0]
  return first !== undefined && first.meta.changes > 0
}

/**
 * 录这一期的实际经营数据。
 *
 * 只有还在 collecting 的那一期录得动：核算之后数就冻住了（触发器也拦着）。
 * 偷偷改掉收入再让大家确认，确认就失去意义了。
 */
export async function recordFigures(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { periodId: string; revenueCents: number; costCents: number; source: string },
  operation: Operation
): Promise<SettlementWriteResult> {
  const row = await findPeriod(database, projectId, input.periodId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status !== 'collecting') {
    return { status: 'not_collecting' }
  }

  const results = await database.batch([
    updateFiguresStatement(database, {
      projectId,
      periodId: row.id,
      revenueCents: input.revenueCents,
      costCents: input.costCents,
      source: input.source
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.record',
      targetType: 'project',
      targetId: projectId,
      detail: {
        periodId: row.id,
        revenueCents: input.revenueCents,
        costCents: input.costCents
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/** 核算时要的那份角色条款和参与，由路由从别的功能取齐之后传进来。 */
export type SettlementBasis = {
  roles: readonly RoleTerms[]
  participations: readonly {
    roleId: string
    subjectId: string
    subjectName: string
    units: number
    /** 哪一行参与。分账要按它对上合约（R3）。 */
    participationId: string
  }[]
}

/**
 * 按这一期的实际经营数据，算出各方应得多少。
 *
 * **用的是和 B06 完全相同的引擎**，只是基数换成了这一期真实的收入和成本。
 * 所以分账的口径和当初签约时看到的口径必然一致。
 *
 * 算完存一份快照并转入「各方确认」。快照的理由和方案版本（B08）一样：
 * 之后项目里的条款再改、引擎再变，这一期各方看着点头的那些数不会变。
 */
export async function computePeriod(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  periodId: string,
  basis: SettlementBasis,
  operation: Operation
): Promise<SettlementWriteResult> {
  const row = await findPeriod(database, projectId, periodId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status !== 'collecting') {
    return { status: 'not_collecting' }
  }
  if (basis.participations.length === 0) {
    return { status: 'nothing_to_compute' }
  }

  const figures = figuresOf(row)
  const account = calculateParticipation({
    basis: {
      // 参与账必须引用一个确定的经营账版本（R4）。这里引用的是「这一期」本身。
      versionId: row.id,
      revenueCents: row.revenue_cents,
      profitCents: figures.profitCents,
      distributableCents: figures.distributableCents
    },
    roles: basis.roles,
    participations: basis.participations.map((item) => ({
      roleId: item.roleId,
      subjectId: item.subjectId,
      subjectName: item.subjectName,
      units: item.units
    }))
  })

  const at = operation.now.toISOString()
  const statements: D1PreparedStatement[] = [
    // 重新核算前先把上一次算的清掉。付过的那几行删不掉（SQL 条件里排除了）。
    deletePendingPayoutsStatement(database, row.id)
  ]

  let made = 0
  /** 这一轮要通知谁去确认自己那一行。攒起来，最后和分账单放进同一批。 */
  const pending: NoticeRequest[] = []
  for (const line of account.lines) {
    // 没有人承担的角色在分账单上没有对应的一方，跳过——
    // 这一行的钱留在项目账户里，不凭空派给谁。
    if (line.subjectId === null) {
      continue
    }
    const participation = basis.participations.find(
      (item) => item.roleId === line.roleId && item.subjectId === line.subjectId
    )
    // 这一行是用参与算出来的，所以必定找得到；不写兜底分支（DR-017）。
    if (participation === undefined) {
      continue
    }
    made += 1
    // 金额为零的那一行也通知：「这一期你分到 0」本身就是他要知道的事，
    // 而且他照样有权说「不对」。不通知等于替他决定了这件事不重要（R10、R12）。
    pending.push({
      subjectId: line.subjectId,
      kind: 'payout.to_confirm',
      title: `第 ${row.sequence} 期「${line.roleName}」的分账等你确认`,
      href: `/p/${projectId}/settlement`,
      projectId
    })
    statements.push(
      insertPayoutStatement(database, {
        id: newId(),
        periodId: row.id,
        projectId,
        participationId: participation.participationId,
        subjectId: line.subjectId,
        roleName: line.roleName,
        stage: line.stage,
        amountCents: line.amountCents,
        basis: line.basis
      })
    )
  }

  statements.push(
    markComputedStatement(database, {
      projectId,
      periodId: row.id,
      snapshot: JSON.stringify({
        revenueCents: row.revenue_cents,
        costCents: row.cost_cents,
        profitCents: figures.profitCents,
        distributableCents: figures.distributableCents,
        lines: account.lines,
        retainedCents: account.retainedCents
      }),
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'period.computed',
      actorSubjectId: actor.acting.id,
      summary: `第 ${row.sequence} 期算出分账单，共 ${made} 行，待各方确认`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.compute',
      targetType: 'project',
      targetId: projectId,
      detail: { periodId: row.id, lines: made, distributable: figures.distributableCents },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  )
  statements.push(...(await noticeStatements(database, pending, at)))
  await database.batch(statements)
  return { status: 'done', id: row.id }
}

/**
 * 当事方对自己那一行表态：认了，或者有异议。
 *
 * **只有本人做得了。** 这是整条链路反复出现的那一条：
 * 签合约、撤回认购、说「我交了」，到这里是「我认这笔账」。
 *
 * 有异议时平台不判谁对谁错，只把异议记下来并挡住这一期的分配——
 * 剩下的事线下谈，谈定之后由发起方退回重算。
 */
export async function respondToPayout(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { payoutId: string; agree: boolean; note: string },
  operation: Operation
): Promise<SettlementWriteResult> {
  const row = await findPayout(database, projectId, input.payoutId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'paid') {
    return { status: 'not_confirming' }
  }
  if (!actor.subjects.some((subject) => subject.id === row.subject_id)) {
    return { status: 'not_allowed' }
  }

  const at = operation.now.toISOString()
  const status = input.agree ? 'confirmed' : 'disputed'
  const results = await database.batch([
    respondPayoutStatement(database, {
      projectId,
      payoutId: row.id,
      subjectId: row.subject_id,
      status,
      note: input.note,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: input.agree ? 'payout.confirmed' : 'payout.disputed',
      actorSubjectId: row.subject_id,
      summary: input.agree
        ? `${row.subject_name} 认可「${row.role_name}」这一期的分账`
        : `${row.subject_name} 对「${row.role_name}」这一期的分账有异议`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: row.subject_id,
      action: 'project.payout.respond',
      targetType: 'project',
      targetId: projectId,
      detail: { payoutId: row.id, status },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    // 表过态这件事就算办完了——认也好、提异议也好，都是「他已经看过并回应了」。
    // 提了异议也销：那一行现在球在发起方那边，再催他没有意义。
    ...(await doneStatements(
      database,
      { subjectId: row.subject_id, kind: 'payout.to_confirm', projectId },
      at
    ))
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/**
 * 退回重算：从「各方确认」回到「录数据」。
 *
 * 有人提异议、或者发现数录错了，就退回去。之前的确认一并作废——
 * 数要是变了，之前认的就不是现在这一份（和方案出新版本是同一个道理，R5）。
 */
export async function reopenPeriod(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  periodId: string,
  operation: Operation
): Promise<SettlementWriteResult> {
  const row = await findPeriod(database, projectId, periodId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status !== 'confirming') {
    return { status: 'not_confirming' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    markReopenedStatement(database, projectId, row.id),
    deletePendingPayoutsStatement(database, row.id),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'period.reopened',
      actorSubjectId: actor.acting.id,
      summary: `第 ${row.sequence} 期退回重算，之前的确认作废`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.reopen',
      targetType: 'project',
      targetId: projectId,
      detail: { periodId: row.id },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/**
 * 执行分配：把钱付给各方，并记台账。
 *
 * 四道前置：这一期在确认中、没有异议、每一行都确认过了、经营收款够付。
 *
 * **有一行有异议就全期付不了**，不是「跳过他、先付别人」。理由：
 * 分账是一个整体，各方之和严格等于总额（R7）。少付一行，
 * 剩下的钱算谁的？所以异议要先解决——线下谈定之后退回重算。
 *
 * 付款本身在支付机构，平台只发指令、接流水号（第 12.0 节）。
 * 每付一笔记一条台账，只追加（R8）。
 */
export async function settlePeriod(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  periodId: string,
  operation: Operation
): Promise<SettlementWriteResult> {
  const row = await findPeriod(database, projectId, periodId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status !== 'confirming') {
    return { status: 'not_confirming' }
  }

  const payouts = await listPayouts(database, row.id)
  if (payouts.some((item) => item.status === 'disputed')) {
    return { status: 'has_disputes' }
  }
  if (payouts.some((item) => item.status === 'pending')) {
    return { status: 'not_all_confirmed' }
  }

  // 第四道：钱够不够付（DR-050）。
  //
  // 这一期要出去的钱有两笔：分账单上的各行，和成本里付给项目外的那一部分
  // （录的成本 = 付给成本段角色的 + 付给项目外的，前者已经在分账单上）。
  // 它们只能从经营收款那一本里出：以前各期结余的，加上这一期收进来的。
  // 投入款是各方出的本钱，不拿来垫付分配。
  //
  // 不够就整期不付，不替各方决定谁少拿——那是要线下谈、再由发起方退回重算的事。
  const paidOutCents = payouts.reduce((sum, item) => sum + item.amount_cents, 0)
  const costStageCents = payouts
    .filter((item) => item.stage === 'cost')
    .reduce((sum, item) => sum + item.amount_cents, 0)
  const expenseCents = Math.max(0, row.cost_cents - costStageCents)
  const entries = await listEntries(database, projectId)
  const operatingCents = balanceOf(entries) - investedOf(entries)
  const afterCents = operatingCents + row.revenue_cents - paidOutCents - expenseCents
  if (afterCents < 0) {
    return { status: 'insufficient_funds', shortfallCents: -afterCents }
  }

  const provider = getPaymentProvider()
  const at = operation.now.toISOString()
  const statements: D1PreparedStatement[] = []

  // 这一期的经营收款先进账户，再往外分。顺序要对得上现实：
  // 没有收入进来就谈不上分配，台账上也得看得出钱是从哪儿来的。
  if (row.revenue_cents > 0) {
    statements.push(
      insertEntryStatement(database, {
        id: newId(),
        projectId,
        direction: 'in',
        kind: 'revenue',
        amountCents: row.revenue_cents,
        summary: `第 ${row.sequence} 期经营收款：${row.label}`,
        periodId: row.id,
        subjectId: null,
        externalId: '',
        occurredAt: at,
        accountId: actor.accountId
      })
    )
  }

  for (const payout of payouts) {
    // 金额为零的那几行不用付，也不记台账——一笔零元的流水只会让账难读。
    // 但分账单上那一行仍然在，它说的是「这一期你分到 0」。
    if (payout.amount_cents <= 0) {
      continue
    }
    const receipt = await provider.collect({
      contributionId: payout.id,
      accountExternalId: `period:${row.id}`,
      payerSubjectId: payout.subject_id,
      payerName: payout.subject_name,
      amountCents: payout.amount_cents
    })
    statements.push(
      markPaidStatement(database, {
        periodId: row.id,
        payoutId: payout.id,
        externalId: receipt.externalId,
        at
      }),
      insertEntryStatement(database, {
        id: newId(),
        projectId,
        direction: 'out',
        kind: 'payout',
        amountCents: payout.amount_cents,
        summary: `第 ${row.sequence} 期分配给 ${payout.subject_name}（${payout.role_name}）`,
        periodId: row.id,
        subjectId: payout.subject_id,
        externalId: receipt.externalId,
        occurredAt: at,
        accountId: actor.accountId
      })
    )
  }

  // 成本里付给项目外的那一部分也是真金白银出去的，记一笔。
  // 不记的话台账上的余额每结一期就虚高一截，「账上够不够付」也就无从查起。
  if (expenseCents > 0) {
    statements.push(
      insertEntryStatement(database, {
        id: newId(),
        projectId,
        direction: 'out',
        kind: 'expense',
        amountCents: expenseCents,
        summary: `第 ${row.sequence} 期付给项目外的经营支出`,
        periodId: row.id,
        subjectId: null,
        externalId: '',
        occurredAt: at,
        accountId: actor.accountId
      })
    )
  }

  statements.push(
    markSettledStatement(database, { projectId, periodId: row.id, at }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'period.settled',
      actorSubjectId: actor.acting.id,
      summary: `第 ${row.sequence} 期分配完成`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.settle',
      targetType: 'project',
      targetId: projectId,
      detail: { periodId: row.id, lines: payouts.length },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  )
  await database.batch(statements)
  return { status: 'done', id: row.id }
}
