/**
 * 结算与分账的业务流程：每一期录实际经营数据，按合约算出各方应得，各方确认，执行分配。
 *
 * 负责：开期、录数、核算、确认与异议、执行分配、台账。
 * 不负责：SQL（见 repo.ts）；怎么算（见 src/domain/terms）；**真的付钱**（见 src/providers/payment）。
 *
 * **一期怎么算，在 src/domain/terms/period.ts**（docs/PRE-SETTING.md 第 4.5 节，DR-052 到 DR-060）：
 *
 *   成本段的角色照自己的条款拿经营成本——和 B06 经营账是同一个引擎，只是基数换成这一期实际的数。
 *   分配段的角色只按三类投资权益拿钱：债权收本息，收入分成按可分配收入的比例分，
 *   归股东的钱留在项目里。每个股东在分账单上都有一行，本人要确认（DR-060）。
 *
 * 项目页·生意上的试算、各方、方案快照、合约文本走的是同一段算法（domain/terms 的 previewPeriod），
 * 所以签约时看到的数和这里算出来的是一个口径。
 *
 * 钱不够付的时候（DR-051）：经营成本和债务用项目账上的钱付；整个账户都不够时整期不付，并且当场提醒每一方；
 * 各方商量出办法之后录成实付方案，每一方确认，照方案付，约好以后补的记成欠款。
 * 平台给顺序、给参考、给提醒，不替各方决定谁少拿。
 *
 * 这一块守五条：
 *
 *   R2 R3 一行参与一行分账。一人两角就是两行，分开算、分开确认、分开付。
 *   R7    整数分，各方之和严格等于总额。由 splitByWeights 保证。
 *   R8    台账只追加。更正靠追加一条冲正，不改历史。
 *   R9    收入、利润、可分配现金是三个数，分开算分开显示。
 *   R13   开期、录数、核算、执行是发起方的事；确认和提异议只有当事方本人做得了。
 */
import { formatMoney } from '../../design/format/money'
import { computeCapitalPeriod, payInOrder, periodBlockers, splitDebtPayment } from '../../domain/terms'
import type { CapitalClasses, PeriodRole } from '../../domain/terms'
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { getPaymentProvider } from '../../providers/payment'
import { doneForProjectStatements, doneStatements, noticeStatements } from '../notifications'
import type { NoticeRequest } from '../notifications'
import { projectEventStatement, PROJECT_PATHS } from '../projects'
import {
  deletePendingPayoutsStatement,
  findDebt,
  findInitiator,
  findPayout,
  findPeriod,
  insertDebtStatement,
  insertEntryStatement,
  insertPayoutStatement,
  insertPeriodStatement,
  listDebts,
  listEntries,
  listHoldings,
  listLoans,
  listPayouts,
  listPeriods,
  listRecentSettlements,
  markComputedStatement,
  markPaidStatement,
  markReopenedStatement,
  markSettledStatement,
  nextSequence,
  planPayoutStatement,
  planPeriodStatement,
  repayDebtStatement,
  respondPayoutStatement,
  updateFiguresStatement,
  waiveDebtStatement
} from './repo'
import { findOpenResolution } from './resolutions.repo'
import type {
  DebtRow,
  DebtStatusValue,
  EntryNatureValue,
  EntryRow,
  PayoutClaimValue,
  PayoutRestValue,
  PayoutRow,
  PayoutStageValue,
  PayoutStatusValue,
  PeriodRow,
  PeriodStatusValue
} from './repo'

/** 一次写入的结果。 */
export type SettlementWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'not_collecting' }
  | { status: 'not_confirming' }
  | { status: 'already_open' }
  /** 有一次分红或清算还等着股东确认：这时候开新的一期，分红看的那个数就变了。 */
  | { status: 'resolution_open' }
  | { status: 'nothing_to_compute' }
  | { status: 'not_ready'; text: string }
  | { status: 'has_disputes' }
  | { status: 'not_all_confirmed' }
  | { status: 'insufficient_funds'; shortfallCents: number }
  | { status: 'plan_invalid'; text: string }
  | { status: 'plan_short'; shortfallCents: number }
  | { status: 'debt_closed' }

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
  /** 第几顺位付。从 1 开始；同一个角色的几方、分剩下的几个角色是同一个顺位。迁移 0023 之前算的旧分账没有记顺位，为 null。 */
  rank: number | null
  /** 这一期实付多少。没有方案时等于应得。 */
  payCents: number
  /** 没付的那部分怎么办：记欠款，或者本人不要了。付足时为 null。 */
  rest: PayoutRestValue | null
  /** 钱不够、又还没有方案时：照顺序付的话这一行付得到多少。其余时候为 null。 */
  referenceCents: number | null
  /** 凭什么拿钱：经营成本、债权的本息、收入分成，或者只持股（这一期不付）。切换到三类权益之前算的旧分账为 null。 */
  claim: PayoutClaimValue | null
  /** 本期归股东的结果里，按这一方的持股对应多少。亏的那一期是负数。**不付**，留在项目里。不持股的为 null。 */
  equityCents: number | null
}

/** 一期要出去多少钱、手头有多少钱能付。 */
export type FundsView = {
  /** 能拿来付这一期的钱：项目账上现有的钱，加这一期的收入。 */
  availableCents: number
  /** 这一期要出去的钱：各行实付、付给项目外的经营支出、补以前的欠款。 */
  needCents: number
  expenseCents: number
  repayCents: number
  /** 差多少。够付时是 0。 */
  shortfallCents: number
}

/** 各方谈定的实付方案。 */
export type PlanView = {
  /** 各方是怎么谈的，发起方照实录下来的。 */
  note: string
  at: string
}

/** 一笔欠款：某一期照方案没付、约好以后补的。 */
export type DebtView = {
  id: string
  subjectName: string
  roleName: string
  periodLabel: string
  amountCents: number
  paidCents: number
  /** 还欠多少。 */
  owedCents: number
  status: DebtStatusValue
  /** 是不是欠访问者自己的。只有本人能放弃。 */
  mine: boolean
}

/** 页面上的一期。 */
export type PeriodView = {
  id: string
  sequence: number
  label: string
  revenueCents: number
  costCents: number
  /** 经营结余：收入减成本。R9：它、可分配收入、本期归股东是三个数，分开显示。 */
  profitCents: number
  /** 可分配收入：经营结余减去旧欠和当期应还的债务，小于零按零算。还没核算、或是旧算法算的那几期为 null。 */
  distributableCents: number | null
  /** 本期归股东的结果，亏了是负数。留在项目里，不在这一期付。为 null 的情况同上。 */
  toEquityCents: number | null
  source: string
  status: PeriodStatusValue
  computedAt: string | null
  settledAt: string | null
  payouts: PayoutView[]
  /** 这一期拿出多少钱补以前的欠款。排在收入分成之前。 */
  repayCents: number
  /** 各方谈定的实付方案。没有时为 null：照应得的全额付。 */
  plan: PlanView | null
  /** 钱够不够付。只有确认中的那一期才算；其余时候为 null。 */
  funds: FundsView | null
  /** 这一期实付出去的合计。 */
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
  /** 这笔钱的性质：投资款、借款、经营收款、经营成本、分配……页面上按它标。 */
  nature: EntryRow['nature']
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
  /** 其中投入款这一本：各方出资到位的合计，投资款和借款都算。分配不动它。 */
  investedCents: number
  /** 投入款里借来的那一部分：借款到位的合计。它要照债权的条款还，不是项目自己的钱。没有借款时是 0。 */
  borrowedCents: number
  /** 其中经营结余这一本：历期收款减去已经付出去的。它归股东，留在项目里；是负数时说明亏掉的部分用了投入款。 */
  operatingCents: number
  /** 累计分给各方多少。 */
  distributedCents: number
  /** 欠款，早的在前。 */
  debts: DebtView[]
  /** 现在一共还欠各方多少。 */
  owedCents: number
  /** 访问者能不能开期、录数、核算、执行。只有发起方能（R13）。 */
  canManage: boolean
  /** 支付是不是模拟的。 */
  paymentSimulated: boolean
}

/** 台账上的余额：进的减出的。 */
export function balanceOf(entries: EntryRow[]): number {
  return entries.reduce(
    (sum, entry) => sum + (entry.direction === 'in' ? entry.amount_cents : -entry.amount_cents),
    0
  )
}

/**
 * 投入款这一本：出资到位的合计（docs/PRE-SETTING.md 第 1 节，项目账户分两本台账）。
 * 余额减去它，就是经营收款那一本。那一本是负数时，说明各方约定动用过投入款。
 */
export function investedOf(entries: EntryRow[]): number {
  return entries
    .filter((entry) => entry.kind === 'contribution')
    .reduce((sum, entry) => sum + entry.amount_cents, 0)
}

/** 现在一共还欠多少：还开着的欠款，各自减去已经补的。 */
export function owedOf(debts: DebtRow[]): number {
  return debts
    .filter((debt) => debt.status === 'open')
    .reduce((sum, debt) => sum + debt.amount_cents - debt.paid_cents, 0)
}

/** 算「够不够付」时看的一行：在哪一段、应得多少、这一期打算付多少。 */
type FundLine = { stage: 'cost' | 'distribution'; amountCents: number; payCents: number }

/**
 * 这一期的钱够不够付（DR-051；docs/PRE-SETTING.md 第 4.5 节）。
 *
 * 要出去的有三笔：分账单上各行这一期实付的；成本里付给项目外的那一部分
 * （录的成本 = 付给成本段角色的 + 付给项目外的）；补以前的欠款。
 * 能拿来付的：项目账上现有的钱，加这一期收进来的。经营成本和债务照付，用的是整个账户的钱；
 * 收入分成只在这一期有可分配收入时才有，所以它动不到投入款。
 */
function fundsOf(input: {
  row: PeriodRow
  lines: readonly FundLine[]
  entries: EntryRow[]
  owedCents: number
}): FundsView {
  const costStageCents = input.lines
    .filter((line) => line.stage === 'cost')
    .reduce((sum, line) => sum + line.amountCents, 0)
  const expenseCents = Math.max(0, input.row.cost_cents - costStageCents)
  const repayCents = Math.min(input.row.repay_cents, input.owedCents)
  const availableCents = balanceOf(input.entries) + input.row.revenue_cents
  const needCents = input.lines.reduce((sum, line) => sum + line.payCents, 0) + expenseCents + repayCents
  return {
    availableCents,
    needCents,
    expenseCents,
    repayCents,
    shortfallCents: Math.max(0, needCents - availableCents)
  }
}

/**
 * 付给一方的一笔钱，在台账上记成什么性质（迁移 0026）。
 *
 * 债权的本息先还利息、再还本金，两种分开记——还欠债权人多少本金，是清算时要用的数。
 * 收入分成记成收入分成。其余的照这一行所在的段：成本段是经营成本，分配段是分配
 * （后一种只有切换到三类权益之前算的旧分账才有）。
 *
 * @param paidBeforeCents 这一行之前已经付了多少。补付欠款时要接着上一次往下分
 */
function entryParts(
  line: {
    claim: PayoutClaimValue | null
    stage: PayoutStageValue
    amountCents: number
    principalCents: number
  },
  paidBeforeCents: number,
  payCents: number
): { nature: EntryNatureValue; cents: number }[] {
  if (line.claim !== 'debt') {
    return [{ nature: line.claim === 'share' ? 'share' : line.stage, cents: payCents }]
  }
  const part = splitDebtPayment({
    interestCents: line.amountCents - line.principalCents,
    principalCents: line.principalCents,
    paidBeforeCents,
    payCents
  })
  const parts: { nature: EntryNatureValue; cents: number }[] = [
    { nature: 'interest', cents: part.interestCents },
    { nature: 'principal', cents: part.principalCents }
  ]
  return parts.filter((item) => item.cents > 0)
}

/**
 * 拿一笔钱补欠款：早欠的先补，补到这笔钱用完为止。每一笔都走支付机构、记台账。
 *
 * 结算一期（补以前的欠款）和清算（把还欠着的先补上）用的是这同一段。
 * 补的是哪一种钱，看这笔欠款出自的那一行分账；那一行当期付过的、以前补过的，都算已经付了。
 *
 * @param input.budgetCents 能拿来补的钱
 * @param input.accountRef 给支付机构看的出款说明
 * @param input.periodId 这一次补付记在哪一期名下。清算不属于哪一期，给 null
 */
export async function debtRepayStatements(
  database: D1Database,
  input: {
    projectId: string
    debts: readonly DebtRow[]
    budgetCents: number
    accountRef: string
    periodId: string | null
    summaryOf: (debt: DebtRow) => string
    accountId: string
    at: string
  }
): Promise<D1PreparedStatement[]> {
  const provider = getPaymentProvider()
  const statements: D1PreparedStatement[] = []
  let left = input.budgetCents
  for (const debt of input.debts) {
    if (debt.status !== 'open' || left <= 0) {
      continue
    }
    const amountCents = Math.min(left, debt.amount_cents - debt.paid_cents)
    left -= amountCents
    const receipt = await provider.collect({
      contributionId: debt.id,
      accountExternalId: input.accountRef,
      payerSubjectId: debt.subject_id,
      payerName: debt.subject_name,
      amountCents
    })
    statements.push(repayDebtStatement(database, { debtId: debt.id, amountCents, at: input.at }))
    const line = {
      claim: debt.claim,
      stage: debt.stage,
      amountCents: debt.line_amount_cents,
      principalCents: debt.principal_cents
    }
    for (const part of entryParts(line, debt.line_paid_cents + debt.paid_cents, amountCents)) {
      statements.push(
        insertEntryStatement(database, {
          id: newId(),
          projectId: input.projectId,
          direction: 'out',
          kind: 'payout',
          nature: part.nature,
          amountCents: part.cents,
          summary: input.summaryOf(debt),
          periodId: input.periodId,
          subjectId: debt.subject_id,
          externalId: receipt.externalId,
          occurredAt: input.at,
          accountId: input.accountId
        })
      )
    }
  }
  return statements
}

/** 一行分账这一期实付多少：有方案照方案，没有就是应得的全额。 */
function payOf(row: PayoutRow): number {
  return row.pay_cents ?? row.amount_cents
}

function toFundLine(row: PayoutRow): FundLine {
  return { stage: row.stage, amountCents: row.amount_cents, payCents: payOf(row) }
}

/**
 * 把一期和它的分账单拼成页面上的样子。
 *
 * 确认中的那一期多算两样：钱够不够付；不够、又还没有方案时，
 * **照顺序付的话每一行付得到多少**——那是给各方商量用的参考，不是平台的决定。
 */
function toPeriod(
  row: PeriodRow,
  rows: PayoutRow[],
  context: { mySubjectIds: string[]; entries: EntryRow[]; owedCents: number }
): PeriodView {
  const funds =
    row.status === 'confirming'
      ? fundsOf({
          row,
          lines: rows.map(toFundLine),
          entries: context.entries,
          owedCents: context.owedCents
        })
      : null
  const reference =
    funds !== null && funds.shortfallCents > 0 && row.plan_at === null
      ? payInOrder(
          funds.availableCents - funds.expenseCents - funds.repayCents,
          rows.map((item) => ({ id: item.id, position: item.position, amountCents: item.amount_cents }))
        )
      : null
  const positions = [...new Set(rows.map((item) => item.position))].sort((first, second) => first - second)

  const payouts: PayoutView[] = rows.map((item) => ({
    id: item.id,
    roleName: item.role_name,
    subjectId: item.subject_id,
    subjectName: item.subject_name,
    stage: item.stage,
    amountCents: item.amount_cents,
    basis: item.basis,
    status: item.status,
    note: item.note,
    paidAt: item.paid_at,
    externalId: item.external_id,
    mine: context.mySubjectIds.includes(item.subject_id),
    rank: item.position === 0 ? null : positions.indexOf(item.position) + 1,
    payCents: payOf(item),
    rest: item.rest,
    referenceCents: reference === null ? null : (reference.get(item.id) as number),
    claim: item.claim,
    equityCents: item.equity_cents
  }))

  return {
    id: row.id,
    sequence: row.sequence,
    label: row.label,
    revenueCents: row.revenue_cents,
    costCents: row.cost_cents,
    profitCents: row.revenue_cents - row.cost_cents,
    distributableCents: row.distributable_cents,
    toEquityCents: row.to_equity_cents,
    source: row.source,
    status: row.status,
    computedAt: row.computed_at,
    settledAt: row.settled_at,
    payouts,
    repayCents: row.repay_cents,
    plan: row.plan_at === null ? null : { note: row.plan_note, at: row.plan_at },
    funds,
    totalCents: payouts.reduce((sum, item) => sum + item.payCents, 0),
    confirmedCount: payouts.filter((item) => item.status === 'confirmed' || item.status === 'paid').length,
    disputedCount: payouts.filter((item) => item.status === 'disputed').length,
    paidCount: payouts.filter((item) => item.status === 'paid').length,
    mine: payouts.filter((item) => item.mine && item.status === 'pending')
  }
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
  const [periodRows, entryRows, debtRows] = await Promise.all([
    listPeriods(database, projectId),
    listEntries(database, projectId),
    listDebts(database, projectId)
  ])
  const owedCents = owedOf(debtRows)

  const periods: PeriodView[] = []
  for (const row of periodRows) {
    const payouts = await listPayouts(database, row.id)
    periods.push(
      toPeriod(row, payouts, { mySubjectIds: context.mySubjectIds, entries: entryRows, owedCents })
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
      nature: row.nature,
      amountCents: row.amount_cents,
      summary: row.summary,
      externalId: row.external_id,
      occurredAt: row.occurred_at
    })),
    balanceCents,
    investedCents,
    borrowedCents: entryRows
      .filter((entry) => entry.nature === 'loan')
      .reduce((sum, entry) => sum + entry.amount_cents, 0),
    operatingCents: balanceCents - investedCents,
    distributedCents: entryRows
      .filter((entry) => entry.kind === 'payout')
      .reduce((sum, entry) => sum + entry.amount_cents, 0),
    debts: debtRows.map((debt) => ({
      id: debt.id,
      subjectName: debt.subject_name,
      roleName: debt.role_name,
      periodLabel: `第 ${debt.period_sequence} 期 · ${debt.period_label}`,
      amountCents: debt.amount_cents,
      paidCents: debt.paid_cents,
      owedCents: debt.status === 'open' ? debt.amount_cents - debt.paid_cents : 0,
      status: debt.status,
      mine: context.mySubjectIds.includes(debt.subject_id)
    })),
    owedCents,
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
    // 照方案少付的那一行：本人放弃的那部分不再算应得；记了欠款的照样算，只是还没到账。
    const payCents = row.pay_cents ?? row.amount_cents
    group.earnedCents += row.rest === 'waived' ? payCents : row.amount_cents
    if (row.status === 'paid') {
      group.paidCents += payCents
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
  if ((await findOpenResolution(database, projectId)) !== null) {
    return { status: 'resolution_open' }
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

/** 核算时要的东西：两组条款、角色（条款加上一份带什么权益）、各行参与。由路由从别的功能取齐之后传进来。 */
export type SettlementBasis = {
  classes: CapitalClasses
  roles: readonly PeriodRole[]
  participations: readonly {
    /** 哪一行参与。分账要按它对上合约（R3）。 */
    id: string
    roleId: string
    subjectId: string
    subjectName: string
    units: number
  }[]
}

/**
 * 「这一期有情况，要商量」发给谁：分账单上的每一方，加上发起方（DR-051）。
 * 一个主体只发一条；`except` 是不用通知的那一方——提异议的人自己。
 */
async function attentionRequests(
  database: D1Database,
  projectId: string,
  subjectIds: readonly string[],
  title: string,
  except: string | null
): Promise<NoticeRequest[]> {
  const initiator = await findInitiator(database, projectId)
  return [...new Set([...subjectIds, initiator])]
    .filter((subjectId) => subjectId !== except)
    .map((subjectId) => ({
      subjectId,
      kind: 'period.attention' as const,
      title,
      href: PROJECT_PATHS.settlement(projectId),
      projectId
    }))
}

/**
 * 按这一期的实际经营数据，算出分账单（算法在 src/domain/terms/period.ts）。
 *
 * 权益结构说不通时不算（例如没有人持股、分配段的角色一份权益都不带），把差什么说给发起方听——
 * 硬算会算出一份少了人的单子，而且没有人看得出来。
 *
 * 以前欠着没付的排在收入分成之前：这一期账上的钱付完当期的成本、债务和收入分成之后，
 * 能补多少补多少，补不完的继续欠着。
 *
 * 算完发现钱不够付，**当场提醒分账单上的每一方和发起方**，让他们去商量（DR-051）。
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

  const [entries, debts, loans] = await Promise.all([
    listEntries(database, projectId),
    listDebts(database, projectId),
    listLoans(database, projectId)
  ])
  // 借给项目、已经到位的钱：债权的本息照它算。
  const participations = basis.participations.map((item) => ({ ...item, loanCents: loans.get(item.id) ?? 0 }))
  const blockers = periodBlockers(basis.classes, basis.roles, participations)
  if (blockers.length > 0) {
    return { status: 'not_ready', text: blockers.join(' ') }
  }

  const owedCents = owedOf(debts)
  const debtArrearsCents = owedOf(debts.filter((debt) => debt.claim === 'debt'))
  const balanceCents = balanceOf(entries)
  const result = computeCapitalPeriod({
    periodId: row.id,
    sequence: row.sequence,
    revenueCents: row.revenue_cents,
    costCents: row.cost_cents,
    costArrearsCents: owedCents - debtArrearsCents,
    debtArrearsCents,
    accountCents: balanceCents,
    // 留存 = 账上的钱 − 各方投进来的钱 − 欠着没付的（那些在发生的那一期已经算过了）。
    retainedCents: balanceCents - investedOf(entries) - owedCents,
    classes: basis.classes,
    roles: basis.roles,
    participations
  })
  const repayCents = Math.min(
    owedCents,
    Math.max(0, balanceCents + row.revenue_cents - result.costCents - result.debtDueCents - result.shareCents)
  )

  const at = operation.now.toISOString()
  const statements: D1PreparedStatement[] = [
    // 重新核算前先把上一次算的清掉。付过的那几行删不掉（SQL 条件里排除了）。
    deletePendingPayoutsStatement(database, row.id)
  ]

  const made: FundLine[] = []
  /** 这一轮要通知谁去确认自己那一行。攒起来，最后和分账单放进同一批。 */
  const pending: NoticeRequest[] = []
  for (const line of result.lines) {
    made.push({ stage: line.stage, amountCents: line.amountCents, payCents: line.amountCents })
    // 金额为零的那一行也通知：「这一期你分到 0」「归股东的钱留在项目里」本身就是他要知道的事，
    // 而且他照样有权说「不对」。不通知等于替他决定了这件事不重要（R10、R12、DR-060）。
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
        participationId: line.participationId,
        subjectId: line.subjectId,
        roleName: line.roleName,
        stage: line.stage,
        amountCents: line.amountCents,
        basis: line.basis,
        position: line.position,
        claim: line.claim,
        principalCents: line.principalCents,
        equityCents: line.equityCents
      })
    )
  }

  statements.push(
    markComputedStatement(database, {
      projectId,
      periodId: row.id,
      snapshot: JSON.stringify({ revenueCents: row.revenue_cents, repayCents, ...result }),
      repayCents,
      distributableCents: result.distributableCents,
      toEquityCents: result.toEquityCents,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'period.computed',
      actorSubjectId: actor.acting.id,
      summary: `第 ${row.sequence} 期算出分账单，共 ${made.length} 行，待各方确认`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.compute',
      targetType: 'project',
      targetId: projectId,
      detail: {
        periodId: row.id,
        lines: made.length,
        distributable: result.distributableCents,
        toEquity: result.toEquityCents,
        repayCents
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  )

  // 钱够不够付，算完当场就知道。不够就提醒每一方——等到发起方点「执行分配」才说，
  // 别人就只能从发起方嘴里听到这件事了。
  const funds = fundsOf({
    row: { ...row, repay_cents: repayCents },
    lines: made,
    entries,
    owedCents
  })
  if (funds.shortfallCents > 0) {
    const shortfall = formatMoney(funds.shortfallCents)
    statements.push(
      projectEventStatement(database, {
        id: newId(),
        projectId,
        kind: 'period.shortfall',
        actorSubjectId: actor.acting.id,
        summary: `第 ${row.sequence} 期的钱不够付，还差 ${shortfall}。先不执行分配，等各方商量出办法`,
        at
      })
    )
    pending.push(
      ...(await attentionRequests(
        database,
        projectId,
        pending.map((item) => item.subjectId),
        `第 ${row.sequence} 期的钱不够付，还差 ${shortfall}，等各方商量怎么办`,
        null
      ))
    )
  }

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
 * 有异议时平台不判谁对谁错，只把异议记下来、挡住这一期的分配，
 * 并且**提醒分账单上的其他各方和发起方**（DR-051）——一个人的异议会让所有人这一期都拿不到钱，
 * 他们有权当时就知道。剩下的事线下谈，谈定之后由发起方退回重算。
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
  // 分账行有外键指着它那一期，所以这一期必定在（DR-017）。
  const period = (await findPeriod(database, projectId, row.period_id)) as PeriodRow
  // 只有确认中的那一期能表态。分完的那一期里金额为零的行没有「已付」这个状态，
  // 不拦的话本人事后还能把它改成「有异议」——钱都分完了，那句异议挡不住任何事，只会把记录弄乱。
  if (row.status === 'paid' || period.status !== 'confirming') {
    return { status: 'not_confirming' }
  }
  if (!actor.subjects.some((subject) => subject.id === row.subject_id)) {
    return { status: 'not_allowed' }
  }

  const at = operation.now.toISOString()
  const status = input.agree ? 'confirmed' : 'disputed'
  const payouts = await listPayouts(database, row.period_id)

  const attention: D1PreparedStatement[] = []
  if (!input.agree) {
    attention.push(
      ...(await noticeStatements(
        database,
        await attentionRequests(
          database,
          projectId,
          payouts.map((item) => item.subject_id),
          `第 ${period.sequence} 期「${row.role_name}」有人提了异议，这一期暂时分不了`,
          row.subject_id
        ),
        at
      ))
    )
  } else if (
    row.status === 'disputed' &&
    !payouts.some((item) => item.id !== row.id && item.status === 'disputed')
  ) {
    // 最后一条异议撤回了。钱也够付的话，这一期就没有要商量的事了，各方那条提醒一起销掉。
    const [entries, debts] = await Promise.all([
      listEntries(database, projectId),
      listDebts(database, projectId)
    ])
    const funds = fundsOf({
      row: period,
      lines: payouts.map(toFundLine),
      entries,
      owedCents: owedOf(debts)
    })
    if (funds.shortfallCents === 0) {
      attention.push(...doneForProjectStatements(database, { kind: 'period.attention', projectId }, at))
    }
  }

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
    )),
    ...attention
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/**
 * 退回重算：从「各方确认」回到「录数据」。
 *
 * 有人提异议、或者发现数录错了，就退回去。之前的确认一并作废——
 * 数要是变了，之前认的就不是现在这一份（和方案出新版本是同一个道理，R5）。
 * 实付方案也一并作废，各方手里那条「这一期有情况」的提醒销掉。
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
    }),
    ...doneForProjectStatements(database, { kind: 'period.attention', projectId }, at)
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/** 实付方案里的一行：这一期付多少，没付的那部分怎么办。 */
export type PlanLine = { payoutId: string; payCents: number; rest: PayoutRestValue | null }

/**
 * 录一份各方谈定的实付方案（DR-051）。
 *
 * 钱不够付时，平台的默认做法是整期不付。但各方可以商量出别的办法——
 * 谁先拿、谁缓一缓、谁这一期不要了——平台不规定办法，只管三件事：
 *
 *   方案说得通：每一行实付不超过应得；少付的那部分必须说清是记欠款还是本人不要了。
 *   方案付得出：照它付，账上的钱够。
 *   **每一方都点头**：方案一录，之前的确认全部作废，每一行重新等本人确认。
 *   发起方录得了方案，但替不了任何人同意它。
 */
export async function planPeriod(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { periodId: string; note: string; lines: readonly PlanLine[] },
  operation: Operation
): Promise<SettlementWriteResult> {
  const row = await findPeriod(database, projectId, input.periodId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status !== 'confirming') {
    return { status: 'not_confirming' }
  }

  const payouts = await listPayouts(database, row.id)
  const planned: { payout: PayoutRow; payCents: number; rest: PayoutRestValue | null }[] = []
  for (const payout of payouts) {
    const line = input.lines.find((item) => item.payoutId === payout.id)
    if (line === undefined) {
      return {
        status: 'plan_invalid',
        text: `方案里缺了「${payout.role_name}」（${payout.subject_name}）这一行。`
      }
    }
    if (line.payCents > payout.amount_cents) {
      return {
        status: 'plan_invalid',
        text: `「${payout.role_name}」这一期应得 ${formatMoney(payout.amount_cents)}，实付不能比它多。`
      }
    }
    const short = line.payCents < payout.amount_cents
    if (short && line.rest === null) {
      return {
        status: 'plan_invalid',
        text: `「${payout.role_name}」少付的那部分要说清怎么办：记欠款以后补，还是本人这一期不要了。`
      }
    }
    planned.push({ payout, payCents: line.payCents, rest: short ? line.rest : null })
  }

  const [entries, debts] = await Promise.all([
    listEntries(database, projectId),
    listDebts(database, projectId)
  ])
  const funds = fundsOf({
    row,
    lines: planned.map((item) => ({
      stage: item.payout.stage,
      amountCents: item.payout.amount_cents,
      payCents: item.payCents
    })),
    entries,
    owedCents: owedOf(debts)
  })
  if (funds.shortfallCents > 0) {
    return { status: 'plan_short', shortfallCents: funds.shortfallCents }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    planPeriodStatement(database, {
      projectId,
      periodId: row.id,
      note: input.note,
      at
    }),
    ...planned.map((item) =>
      planPayoutStatement(database, {
        periodId: row.id,
        payoutId: item.payout.id,
        payCents: item.payCents,
        rest: item.rest
      })
    ),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'period.planned',
      actorSubjectId: actor.acting.id,
      summary: `第 ${row.sequence} 期录了各方谈定的实付方案，之前的确认作废，待各方重新确认`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.plan',
      targetType: 'project',
      targetId: projectId,
      detail: {
        periodId: row.id,
        // 明细只收单个的值，所以整份方案存成一段 JSON 文字。
        lines: JSON.stringify(
          planned.map((item) => ({ payoutId: item.payout.id, payCents: item.payCents, rest: item.rest }))
        )
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    // 「钱不够，去商量」这件事有了结果；接下来等着每一方做的是确认这份方案。
    ...doneForProjectStatements(database, { kind: 'period.attention', projectId }, at),
    ...(await noticeStatements(
      database,
      planned.map((item) => ({
        subjectId: item.payout.subject_id,
        kind: 'payout.to_confirm' as const,
        title: `第 ${row.sequence} 期「${item.payout.role_name}」的实付方案等你确认`,
        href: PROJECT_PATHS.settlement(projectId),
        projectId
      })),
      at
    ))
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/**
 * 执行分配：把钱付给各方，并记台账。
 *
 * 四道前置：这一期在确认中、没有异议、每一行都确认过了、钱够付。
 *
 * **有一行有异议就全期付不了**，不是「跳过他、先付别人」。理由：
 * 分账是一个整体，各方之和严格等于总额（R7）。少付一行，
 * 剩下的钱算谁的？所以异议要先解决——线下谈定之后退回重算。
 *
 * **钱不够也付不了**（DR-051）：平台不替各方决定谁少拿。
 * 各方谈定了办法、录成实付方案、每一方都确认了，就照方案付（DR-051）：
 * 每一行付方案里的数，约好以后补的记成欠款。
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

  // 第四道：钱够不够付。看的是整个账户：项目账上现有的钱，加这一期的收入。
  const [entries, debts] = await Promise.all([
    listEntries(database, projectId),
    listDebts(database, projectId)
  ])
  const funds = fundsOf({
    row,
    lines: payouts.map(toFundLine),
    entries,
    owedCents: owedOf(debts)
  })
  if (funds.shortfallCents > 0) {
    return { status: 'insufficient_funds', shortfallCents: funds.shortfallCents }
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
        nature: 'revenue',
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
    const payCents = payOf(payout)
    // 照方案约好以后补的那部分，记成一笔欠款。它排在以后各期的分配之前。
    if (payout.rest === 'deferred') {
      statements.push(
        insertDebtStatement(database, {
          id: newId(),
          projectId,
          periodId: row.id,
          payoutId: payout.id,
          subjectId: payout.subject_id,
          roleName: payout.role_name,
          amountCents: payout.amount_cents - payCents,
          at
        })
      )
    }
    // 这一期实付为零的那几行不用付，也不记台账——一笔零元的流水只会让账难读。
    // 但分账单上那一行仍然在，它说的是「这一期你拿到 0」。
    if (payCents <= 0) {
      continue
    }
    const receipt = await provider.collect({
      contributionId: payout.id,
      accountExternalId: `period:${row.id}`,
      payerSubjectId: payout.subject_id,
      payerName: payout.subject_name,
      amountCents: payCents
    })
    statements.push(
      markPaidStatement(database, {
        periodId: row.id,
        payoutId: payout.id,
        externalId: receipt.externalId,
        at
      })
    )
    const line = {
      claim: payout.claim,
      stage: payout.stage,
      amountCents: payout.amount_cents,
      principalCents: payout.principal_cents
    }
    for (const part of entryParts(line, 0, payCents)) {
      statements.push(
        insertEntryStatement(database, {
          id: newId(),
          projectId,
          direction: 'out',
          kind: 'payout',
          nature: part.nature,
          amountCents: part.cents,
          summary:
            payout.rest === null
              ? `第 ${row.sequence} 期付给 ${payout.subject_name}（${payout.role_name}）`
              : `第 ${row.sequence} 期照各方谈定的方案付给 ${payout.subject_name}（${payout.role_name}）`,
          periodId: row.id,
          subjectId: payout.subject_id,
          externalId: receipt.externalId,
          occurredAt: at,
          accountId: actor.accountId
        })
      )
    }
  }

  // 补以前的欠款：早欠的先补，补到这一期留出来的那笔钱用完为止。
  statements.push(
    ...(await debtRepayStatements(database, {
      projectId,
      debts,
      budgetCents: funds.repayCents,
      accountRef: `period:${row.id}`,
      periodId: row.id,
      summaryOf: (debt) =>
        `第 ${row.sequence} 期补付 ${debt.subject_name}（${debt.role_name}）第 ${debt.period_sequence} 期的欠款`,
      accountId: actor.accountId,
      at
    }))
  )

  // 成本里付给项目外的那一部分也是真金白银出去的，记一笔。
  // 不记的话台账上的余额每结一期就虚高一截，「账上够不够付」也就无从查起。
  if (funds.expenseCents > 0) {
    statements.push(
      insertEntryStatement(database, {
        id: newId(),
        projectId,
        direction: 'out',
        kind: 'expense',
        nature: 'expense',
        amountCents: funds.expenseCents,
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
      summary:
        row.plan_at === null
          ? `第 ${row.sequence} 期分配完成`
          : `第 ${row.sequence} 期照各方谈定的方案分配完成`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.period.settle',
      targetType: 'project',
      targetId: projectId,
      detail: { periodId: row.id, lines: payouts.length, planned: row.plan_at !== null },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    ...doneForProjectStatements(database, { kind: 'period.attention', projectId }, at)
  )
  await database.batch(statements)
  return { status: 'done', id: row.id }
}

/**
 * 放弃别人欠自己的一笔款。
 *
 * **只有本人做得了**——发起方不能替人说「这笔不要了」。
 * 放弃之后这笔欠款就此了结，改不回来；项目要结束，账上不能留着没了结的欠款。
 */
export async function waiveDebt(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  debtId: string,
  operation: Operation
): Promise<SettlementWriteResult> {
  const debt = await findDebt(database, projectId, debtId)
  if (debt === null) {
    return { status: 'not_found' }
  }
  if (!actor.subjects.some((subject) => subject.id === debt.subject_id)) {
    return { status: 'not_allowed' }
  }
  if (debt.status !== 'open') {
    return { status: 'debt_closed' }
  }

  const at = operation.now.toISOString()
  const owed = formatMoney(debt.amount_cents - debt.paid_cents)
  const results = await database.batch([
    waiveDebtStatement(database, { projectId, debtId: debt.id, subjectId: debt.subject_id, at }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'debt.waived',
      actorSubjectId: debt.subject_id,
      summary: `${debt.subject_name} 放弃了第 ${debt.period_sequence} 期「${debt.role_name}」还欠着的 ${owed}`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: debt.subject_id,
      action: 'project.debt.waive',
      targetType: 'project',
      targetId: projectId,
      detail: { debtId: debt.id, owedCents: debt.amount_cents - debt.paid_cents },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: debt.id } : { status: 'not_found' }
}
