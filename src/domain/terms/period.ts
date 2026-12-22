/**
 * 一期的分账单：把经营成本和三类投资权益合在一起，算出这一期每一行参与该拿什么
 * （docs/PRE-SETTING.md 第 4.5 节；docs/WORKFLOW.md DR-052 到 DR-060）。
 *
 * 纯计算。不碰数据库、不碰界面。结算（src/features/settlement）核算一期用的就是这一份；
 * 项目页·生意的试算、各方、方案快照、合约文本用的也是这一份（previewPeriod）。
 *
 * 一个角色的钱只有一种算法（DR-059）：
 *
 *   成本段的角色      照自己的条款拿经营成本：固定金额，或者按业务量提成。和以前一样。
 *   分配段、是借款的  照债权的条款收本息。
 *   分配段、带收入分成的  按可分配收入的比例分。
 *   分配段、只持股的  这一期不付：归股东的钱留在项目里，等分红。
 *
 * 分配段的角色原来的「固定金额」「按基数分成」「分剩下的」在这里一概不看。
 *
 * 持股可以叠在任何一种上面（运营团队拿管理费、同时以劳务入股；投资人既有收入分成又是股东）。
 * 每个股东在这一期都有一个数：本期归股东的结果里，按他的持股对应多少。这个数不付，
 * 但要他本人确认（DR-060）——收入、成本一变，他的留存就跟着变。
 *
 * **一行参与在一期里最多一行**（R3）：持股对应的数写在他本来就有的那一行上；
 * 只持股的，单独一行、应付为 0。债权人的还款计划走完之后不再出行。
 */
import { splitByWeights } from '../model/split'
import { REPAYMENT_METHOD_LABELS, settleCapitalPeriod } from './capital'
import { calculateParticipation } from './participation'
import type { RoleTerms } from './participation'
import { capitalHoldings, debtDue, rightsBlockers, seatLabel } from './rights'
import type { CapitalClasses } from './rights'

/** 一个角色：它的条款，加上一份带着什么投资权益。 */
export type PeriodRole = RoleTerms & {
  lends: boolean
  shareUnits: number
  equityUnits: number
}

/** 一行参与：谁在哪个角色上承担了几份。 */
export type PeriodParticipation = {
  id: string
  roleId: string
  subjectId: string
  subjectName: string
  units: number
  /** 这一行参与借给项目、已经到位的钱。台账上性质是「借款」的那一部分；不是借款的为 0。 */
  loanCents: number
}

/**
 * 这一行凭什么拿钱。
 *   cost    经营成本
 *   debt    债权的本息
 *   share   收入分成
 *   equity  只持股：这一期不付
 */
export type PeriodClaim = 'cost' | 'debt' | 'share' | 'equity'

/** 分账单上的一行。 */
export type PeriodLine = {
  participationId: string
  roleId: string
  roleName: string
  subjectId: string
  subjectName: string
  stage: 'cost' | 'distribution'
  claim: PeriodClaim
  /** 这一期应付给他多少。只持股的是 0。 */
  amountCents: number
  /** 债权那一行里，本金是多少；其余是利息。别的行是 0。 */
  principalCents: number
  /**
   * 本期归股东的结果里，按他的持股对应多少。亏的那一期是负数。不持股的为 null。
   * **这个数不付**：它留在项目里。
   */
  equityCents: number | null
  /** 这一行的钱怎么来的，一句话写给人看。不带金额——金额由页面照上面几个数显示。 */
  basis: string
  /** 付款顺位。数字小的先付；同一顺位的几行相同。 */
  position: number
}

/** 算一期要用到的数。金额都是整数分。 */
export type PeriodInput = {
  /** 这一期的编号。成本段的角色按经营数据提成时，记下依据的是哪一期（R4）。 */
  periodId: string
  /** 第几期，从 1 开始。债权照它对上还款计划的那一期。 */
  sequence: number
  revenueCents: number
  /** 录进来的经营成本合计：付给成本段角色的，加付给项目外的。 */
  costCents: number
  /** 以前各期欠着没付的经营费用。 */
  costArrearsCents: number
  /** 以前各期没还上的本息。 */
  debtArrearsCents: number
  /** 期初项目账上一共有多少钱。 */
  accountCents: number
  /** 期初的留存：经营那一本账的余额。亏了是负数。 */
  retainedCents: number
  classes: CapitalClasses
  roles: readonly PeriodRole[]
  participations: readonly PeriodParticipation[]
}

/** 一期算出来的结果。 */
export type PeriodResult = {
  lines: PeriodLine[]
  /** 付给成本段角色的合计。 */
  costStageCents: number
  /** 经营成本里付给项目外的那一部分。录的成本没超过成本段角色拿的钱时是 0。 */
  expenseCents: number
  /** 这一期的全部经营成本 = 上面两项之和。 */
  costCents: number
  /** 经营结余 = 营业收入 − 经营成本。可以是负数。 */
  surplusCents: number
  /** 本期照还款计划应还的本息，全体债权人合计。 */
  debtDueCents: number
  /** 排在收入分成之前要付的：旧欠的费用、没还上的债务、本期应还的债务。 */
  seniorCents: number
  /** 可分配收入。小于零按零算。 */
  distributableCents: number
  /** 收入分成合计。 */
  shareCents: number
  /** 本期归股东的结果 = 经营结余 − 本期应还的债务 − 收入分成。亏了是负数。等于各行 equityCents 之和。 */
  toEquityCents: number
  /** 期末的留存，照「该付的都付了」算。 */
  retainedAfterCents: number
  /** 这一期必须付的：经营成本、旧欠、债务。 */
  neededCents: number
  /** 能拿来付的：期初账上的钱，加这一期的收入。 */
  availableCents: number
  /** 整个账户都不够付时差多少。够付时是 0。 */
  shortfallCents: number
}

function percentOf(perMille: number): string {
  return `${perMille / 10}%`
}

/** 各行参与在某一类里一共持有多少份。 */
function unitsOn(
  roles: readonly PeriodRole[],
  participations: readonly PeriodParticipation[],
  pick: (role: PeriodRole) => number
): number {
  return participations.reduce((sum, item) => {
    const role = roles.find((candidate) => candidate.id === item.roleId)
    return sum + (role === undefined ? 0 : item.units * pick(role))
  }, 0)
}

/**
 * 条款和份数说不说得通。**试算和结算都先过这一关。**
 *
 * 在权益结构本身说得通（rightsBlockers）之外，多查三条——都是「算得出来、但会有人该拿没拿到」的情况：
 *
 *   成本段的角色又是借款或者带收入分成：一个角色的钱只有一种算法。要两样都有，分成两个角色。
 *   分配段的角色一份什么权益都不带：它一分钱都拿不到，而且分账单上看不出少了它。
 *   收入分成认掉的份数比总份数多。
 */
function termsBlockers(
  classes: CapitalClasses,
  roles: readonly PeriodRole[],
  participations: readonly PeriodParticipation[]
): string[] {
  const blockers = rightsBlockers(
    classes,
    roles.map((role) => ({
      roleId: role.id,
      roleName: role.name,
      lends: role.lends,
      shareUnits: role.shareUnits,
      equityUnits: role.equityUnits
    }))
  )
  for (const role of roles) {
    if (role.stage === 'cost' && (role.lends || role.shareUnits > 0)) {
      blockers.push(
        `「${role.name}」在成本段，拿的是经营成本，不能同时是借款或者带收入分成。要两样都有，分成两个角色。`
      )
    }
    if (role.stage === 'distribution' && !role.lends && role.shareUnits === 0 && role.equityUnits === 0) {
      blockers.push(
        `「${role.name}」在分配段，但一份不带任何投资权益。分配段的角色只按债权、收入分成、股权拿钱，现在这样它拿不到钱。`
      )
    }
  }

  if (classes.share !== null) {
    const subscribed = unitsOn(roles, participations, (role) => role.shareUnits)
    if (subscribed > classes.share.totalUnits) {
      blockers.push(
        `收入分成已经认掉 ${subscribed} 份，比总份数 ${classes.share.totalUnits} 份多。把总份数调大，或者减少各角色带的份数。`
      )
    }
  }
  return blockers
}

/**
 * 这个项目现在能不能照三类权益**结算**一期。为空就是能算。
 *
 * 比 termsBlockers 多查一条：持股的角色还没有人承担——本期归股东的结果没有人对应，也没有人确认。
 * 试算不查这一条：人还没到的时候，账照样要算得出来。
 */
export function periodBlockers(
  classes: CapitalClasses,
  roles: readonly PeriodRole[],
  participations: readonly PeriodParticipation[]
): string[] {
  const blockers = termsBlockers(classes, roles, participations)
  if (
    roles.some((role) => role.equityUnits > 0) &&
    unitsOn(roles, participations, (role) => role.equityUnits) === 0
  ) {
    blockers.push('持股的角色还没有人承担：本期归股东的结果没有人对应，也没有人确认。')
  }
  return blockers
}

/**
 * 算一期的分账单。
 *
 * 说不通时直接报错，不算出一份少了人的单子（见 periodBlockers）。调用的人应当先查 periodBlockers，
 * 把原因说给发起方听。
 *
 * 顺位：成本段的角色照各自设的先后；然后是债权；然后是收入分成；只持股的排最后（它这一期不付）。
 */
export function computeCapitalPeriod(input: PeriodInput): PeriodResult {
  const [broken] = periodBlockers(input.classes, input.roles, input.participations)
  if (broken !== undefined) {
    throw new Error(broken)
  }
  return settleLines(input)
}

/** 算的那一段。结算（computeCapitalPeriod）和试算（previewPeriod）走的是同一段。 */
function settleLines(input: PeriodInput): PeriodResult {
  if (!Number.isSafeInteger(input.sequence) || input.sequence < 1) {
    throw new Error('期数必须是从 1 开始的整数')
  }

  // 一、成本段：照各自的条款算，和切换之前是同一个引擎。
  // 成本段的角色极少按「可分配现金」提成；真有的话，基数照旧口径：经营结余减去先补的旧欠。
  const costRoles = input.roles.filter((role) => role.stage === 'cost')
  const costAccount = calculateParticipation({
    basis: {
      versionId: input.periodId,
      revenueCents: input.revenueCents,
      profitCents: input.revenueCents - input.costCents,
      distributableCents:
        input.revenueCents - input.costCents - input.costArrearsCents - input.debtArrearsCents
    },
    roles: costRoles,
    participations: input.participations
      .filter((item) => costRoles.some((role) => role.id === item.roleId))
      .map((item) => ({
        roleId: item.roleId,
        subjectId: item.subjectId,
        subjectName: item.subjectName,
        units: item.units
      }))
  })
  // 没有人承担的成本角色不出现在分账单上：那笔钱留在项目账户里，不凭空派给谁。
  const costLines = costAccount.lines.filter((line) => line.subjectId !== null)
  const costStageCents = costLines.reduce((sum, line) => sum + line.amountCents, 0)
  const expenseCents = Math.max(0, input.costCents - costStageCents)
  const costCents = costStageCents + expenseCents

  // 二、三类权益各自谁持有多少。
  const holdings = capitalHoldings(
    input.classes,
    input.roles.map((role) => ({
      roleId: role.id,
      roleName: role.name,
      lends: role.lends,
      shareUnits: role.shareUnits,
      equityUnits: role.equityUnits
    })),
    input.participations.map((item) => ({
      id: item.id,
      roleId: item.roleId,
      units: item.units,
      paidCents: item.loanCents
    }))
  )
  const debt = input.classes.debt
  const dueLines = debt === null ? [] : debtDue(debt, holdings.lenders, input.sequence)
  const debtDueCents = dueLines.reduce((sum, line) => sum + line.interestCents + line.principalCents, 0)

  // 三、成本 → 债权 → 收入分成 → 股东。
  const settled = settleCapitalPeriod({
    revenueCents: input.revenueCents,
    costCents,
    costArrearsCents: input.costArrearsCents,
    debtDueCents,
    debtArrearsCents: input.debtArrearsCents,
    accountCents: input.accountCents,
    retainedCents: input.retainedCents,
    share: holdings.share
  })
  // 旧欠在它发生的那一期已经记在股东头上了（那一期的成本和债务是照全额算的），
  // 补它的这一期不再扣第二次。它只影响可分配收入：旧欠排在收入分成之前。
  const toEquityCents = settled.toEquityCents + input.costArrearsCents + input.debtArrearsCents
  const equityTotal = holdings.equity.reduce((sum, holder) => sum + holder.units, 0)
  const equityShares = splitByWeights(
    toEquityCents,
    holdings.equity.map((holder) => holder.units)
  )

  // 四、拼成分账单。一行参与一行。
  const costOrder = [...new Set(costLines.map((line) => line.roleId))]
  const afterCost = costOrder.length
  const ordered = [...input.roles].sort(
    (left, right) =>
      (left.stage === 'cost' ? 0 : 1) - (right.stage === 'cost' ? 0 : 1) ||
      left.priority - right.priority ||
      left.id.localeCompare(right.id)
  )
  const lines: PeriodLine[] = []
  for (const role of ordered) {
    for (const item of input.participations.filter((candidate) => candidate.roleId === role.id)) {
      const equityIndex = holdings.equity.findIndex((holder) => holder.id === item.id)
      // 持股的那几行在 equityShares 里一一对应，所以取得到（DR-017）。
      const equityCents = equityIndex === -1 ? null : (equityShares[equityIndex] as number)
      const equityText =
        equityIndex === -1 ? '' : `持 ${item.units * role.equityUnits} 股（共 ${equityTotal} 股）`
      const also = equityText === '' ? '' : `；另${equityText}`
      const common = {
        participationId: item.id,
        roleId: role.id,
        roleName: role.name,
        subjectId: item.subjectId,
        subjectName: item.subjectName,
        stage: role.stage,
        equityCents
      }

      if (role.stage === 'cost') {
        // 这一行是用同一份参与算出来的，所以必定找得到（DR-017）。
        const cost = costLines.find(
          (line) => line.roleId === role.id && line.subjectId === item.subjectId
        ) as (typeof costLines)[number]
        lines.push({
          ...common,
          claim: 'cost',
          amountCents: cost.amountCents,
          principalCents: 0,
          basis: `${cost.basis}${also}`,
          position: costOrder.indexOf(role.id) + 1
        })
      } else if (role.lends) {
        // 借款的角色必有债权条款（periodBlockers 查过），所以取得到（DR-017）。
        const terms = debt as NonNullable<typeof debt>
        // 还款计划走完之后，这位债权人在这一期没有要确认的事，不出这一行——
        // 出一行零元的让他确认，他不点，别人这一期就都拿不到钱。还欠着没还上的，走欠款那一边。
        if (input.sequence > terms.periods) {
          continue
        }
        // 每个债权人都在还款名单里，所以取得到（DR-017）。
        const due = dueLines.find((line) => line.id === item.id) as (typeof dueLines)[number]
        lines.push({
          ...common,
          claim: 'debt',
          amountCents: due.interestCents + due.principalCents,
          principalCents: due.principalCents,
          basis: `债权：年利率 ${terms.annualRateBp / 100}%，第 ${input.sequence} 期（共 ${terms.periods} 期），${REPAYMENT_METHOD_LABELS[terms.method]}`,
          position: afterCost + 1
        })
      } else if (role.shareUnits > 0) {
        // 带收入分成的角色必有收入分成条款、必在分成名单里，所以两项都取得到（DR-017）。
        const share = input.classes.share as NonNullable<CapitalClasses['share']>
        const line = settled.shareLines.find(
          (candidate) => candidate.id === item.id
        ) as (typeof settled.shareLines)[number]
        lines.push({
          ...common,
          claim: 'share',
          amountCents: line.amountCents,
          principalCents: 0,
          basis: `收入分成：全部认满时合计分可分配收入的 ${percentOf(share.perMille)}，持 ${item.units * role.shareUnits} 份（共 ${share.totalUnits} 份）${also}`,
          position: afterCost + 2
        })
      } else {
        lines.push({
          ...common,
          claim: 'equity',
          amountCents: 0,
          principalCents: 0,
          basis: `${equityText}：这一期不付，归股东的钱留在项目里`,
          position: afterCost + 3
        })
      }
    }
  }

  return {
    lines,
    costStageCents,
    expenseCents,
    costCents,
    surplusCents: settled.surplusCents,
    debtDueCents,
    seniorCents: settled.seniorCents,
    distributableCents: settled.distributableCents,
    shareCents: settled.shareCents,
    toEquityCents,
    retainedAfterCents: settled.retainedAfterCents,
    neededCents: settled.neededCents,
    availableCents: settled.availableCents,
    shortfallCents: settled.shortfallCents
  }
}

/** 试算时的一行参与：谁在哪个角色上承担了几份。 */
export type PreviewParticipation = {
  roleId: string
  subjectId: string
  subjectName: string
  units: number
  /** 这一方认购了多少钱。借款的角色，试算拿它当本金。没有认购的是 0。 */
  pledgedCents: number
}

/** 试算出来的一行。 */
export type PreviewLine = {
  roleId: string
  roleName: string
  stage: 'cost' | 'distribution'
  /** 凭什么拿钱。投资权益没填齐、算不了的那几行为 null。 */
  claim: PeriodClaim | null
  /** 还没有人承担的那一行，这两项是 null。 */
  subjectId: string | null
  subjectName: string | null
  /** 这一期付给他多少。只持股的是 0。 */
  amountCents: number
  /** 本期归股东的结果里，按他的持股对应多少。不付，留在项目里。不持股的为 null。 */
  equityCents: number | null
  basis: string
}

/** 试算的结果。 */
export type PeriodPreview = {
  /** 依据的是哪一版经营账（R4）。 */
  basisVersionId: string
  /** 每个角色至少一行：有人承担的一人一行，没有人承担的一行占位。 */
  lines: PreviewLine[]
  /** 还没有人承担的角色。 */
  unclaimedRoles: string[]
  /** 付给成本段角色的合计，含还没有人承担的。 */
  costStageCents: number
  /** 这一期付给分配段各方的合计：已经认掉的那几份收入分成。 */
  distributedCents: number
  /** 投资权益还差什么。不为空时分配段各行都算不了，金额是 0。 */
  blockers: string[]
  /**
   * 三类权益的合计，**收入分成按全部认满算**——试算要回答的是「照这份条款，认满之后是什么样」。
   * 投资权益没填齐时为 null。
   */
  capital: {
    /** 可分配收入：经营结余小于零按零算。 */
    distributableCents: number
    /** 收入分成全部认满时合计分出去多少。 */
    shareCents: number
    /** 收入分成全部认满时，本期归股东多少。留在项目里，不在这一期付。 */
    toEquityCents: number
  } | null
}

/**
 * 试算：照计划的收入和成本，一期的账是什么样。
 *
 * **算的是结算用的同一段**（settleLines）。项目页·生意、各方、方案快照、合约文本都取这一份，
 * 所以签约时看到的数和结算时算出来的数出自同一处。
 *
 * 和结算只有四处不同，都因为试算时钱还没有动、人也可能还没到齐：
 *
 *   没有旧欠，没有期初的钱。
 *   借款的本金，结算时是实际到位的钱；试算时钱还没到，**照这一方认购的金额算**（pledgedCents），
 *   算的是还款计划的第 1 期。还没有认购金额的出借人，本金是 0，本息也是 0。
 *   没有人承担的成本角色，钱照样算出来，标「还没有人承担」；
 *   没有人承担的分配段角色金额是 0，它值多少要看认掉几份，认满时的合计在 capital 里。
 *   投资权益没填齐时不报错：成本段照算，分配段各行是 0，差什么写在 blockers 里。
 *
 * @param input.versionId 这份经营账的版本号
 * @param input.participations 谁承担了哪个角色。空数组表示条款已定、人还没到
 */
export function previewPeriod(input: {
  versionId: string
  revenueCents: number
  costCents: number
  classes: CapitalClasses
  roles: readonly PeriodRole[]
  participations: readonly PreviewParticipation[]
}): PeriodPreview {
  const people: PeriodParticipation[] = input.participations.map((item) => ({
    roleId: item.roleId,
    subjectId: item.subjectId,
    subjectName: item.subjectName,
    units: item.units,
    id: `party:${item.roleId}:${item.subjectId}`,
    loanCents: item.pledgedCents
  }))
  const taken = (role: PeriodRole): boolean => people.some((item) => item.roleId === role.id)
  const blockers = termsBlockers(input.classes, input.roles, people)
  const usable = blockers.length === 0

  // 没有人承担的成本角色补一个空位：这一项的钱是条款定的，不用等人到。
  const vacant = input.roles.filter((role) => role.stage === 'cost' && !taken(role))
  const seats: PeriodParticipation[] = vacant.map((role) => ({
    id: `vacant:${role.id}`,
    roleId: role.id,
    subjectId: '',
    subjectName: '',
    units: 1,
    loanCents: 0
  }))

  // 权益没填齐时只算成本段，权益一概不看。空位不持股：没有人的位子不该分走股东的数。
  const roles = input.roles
    .filter((role) => usable || role.stage === 'cost')
    .map((role) =>
      usable && !vacant.includes(role) ? role : { ...role, lends: false, shareUnits: 0, equityUnits: 0 }
    )
  const plan = {
    periodId: input.versionId,
    sequence: 1,
    revenueCents: input.revenueCents,
    costCents: input.costCents,
    costArrearsCents: 0,
    debtArrearsCents: 0,
    accountCents: 0,
    retainedCents: 0
  }
  const result = settleLines({
    ...plan,
    classes: usable ? input.classes : { debt: null, share: null },
    roles,
    participations: [...seats, ...people.filter((item) => roles.some((role) => role.id === item.roleId))]
  })

  const lines: PreviewLine[] = []
  for (const role of input.roles) {
    const common = { roleId: role.id, roleName: role.name, stage: role.stage }
    const made = result.lines.filter((line) => line.roleId === role.id)
    for (const line of made) {
      const empty = line.participationId === `vacant:${role.id}`
      lines.push({
        ...common,
        claim: line.claim,
        subjectId: empty ? null : line.subjectId,
        subjectName: empty ? null : line.subjectName,
        amountCents: line.amountCents,
        equityCents: line.equityCents,
        basis: empty
          ? `${line.basis}（还没有人承担）`
          : line.claim === 'debt'
            ? `${line.basis}。本金照认购的金额算，结算时以实际到位的为准；以后各期照还款计划`
            : line.basis
      })
    }
    if (made.length > 0) {
      continue
    }
    // 走到这里的只有分配段的角色：还没有人承担，或者投资权益没填齐、这一项算不了。
    const basis = usable ? seatLabel(input.classes, role) : '投资权益还没有填齐，这一项算不了'
    const claim: PeriodClaim | null = usable
      ? role.lends
        ? 'debt'
        : role.shareUnits > 0
          ? 'share'
          : 'equity'
      : null
    const takers = people.filter((item) => item.roleId === role.id)
    const rows =
      takers.length === 0
        ? [{ subjectId: null, subjectName: null, basis: `${basis}（还没有人承担）` }]
        : takers.map((item) => ({ subjectId: item.subjectId, subjectName: item.subjectName, basis }))
    for (const row of rows) {
      lines.push({ ...common, ...row, claim, amountCents: 0, equityCents: null })
    }
  }

  // 认满时的合计：同一个算法，把收入分成当作全部认掉。借款的本息照已经认购的本金算。
  const share = input.classes.share
  const full = settleCapitalPeriod({
    ...plan,
    costCents: result.costCents,
    debtDueCents: result.debtDueCents,
    share: share === null ? null : { ...share, holders: [{ id: 'full', units: share.totalUnits }] }
  })

  return {
    basisVersionId: input.versionId,
    lines,
    unclaimedRoles: input.roles.filter((role) => !taken(role)).map((role) => role.name),
    costStageCents: result.costStageCents,
    distributedCents: lines
      .filter((line) => line.stage === 'distribution')
      .reduce((sum, line) => sum + line.amountCents, 0),
    blockers,
    capital: usable
      ? {
          distributableCents: full.distributableCents,
          shareCents: full.shareCents,
          toEquityCents: full.toEquityCents
        }
      : null
  }
}

/**
 * 一笔付给债权人的钱里，利息和本金各是多少：**先还利息，再还本金**。
 *
 * 一期应还的本息没有一次付足时（各方谈定这一期先付一部分、其余以后补），
 * 每一次付的钱都照这个顺序落到利息和本金上。台账上这两种钱分开记——
 * 还欠债权人多少本金，是清算时要用的数。
 *
 * @param input.interestCents 这一期应还的利息
 * @param input.principalCents 这一期应还的本金
 * @param input.paidBeforeCents 这一期的本息之前已经付了多少
 * @param input.payCents 这一次付多少
 */
export function splitDebtPayment(input: {
  interestCents: number
  principalCents: number
  paidBeforeCents: number
  payCents: number
}): { interestCents: number; principalCents: number } {
  for (const [name, value] of [
    ['应还的利息', input.interestCents],
    ['应还的本金', input.principalCents],
    ['已经付的', input.paidBeforeCents],
    ['这一次付的', input.payCents]
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${name}必须是不小于零的整数分`)
    }
  }
  if (input.paidBeforeCents + input.payCents > input.interestCents + input.principalCents) {
    throw new Error('付的钱不能比这一期应还的本息多')
  }
  const interestLeft = Math.max(0, input.interestCents - input.paidBeforeCents)
  const interestCents = Math.min(input.payCents, interestLeft)
  return { interestCents, principalCents: input.payCents - interestCents }
}
