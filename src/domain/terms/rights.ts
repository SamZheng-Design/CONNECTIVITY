/**
 * 一个角色的一份带着哪几种投资权益，以及由此算出每一类里谁持有多少（DR-055）。
 *
 * 纯计算。不碰数据库、不碰界面。结算和试算都照这里算出来的持有情况分钱（period.ts）。
 *
 * 三类权益是可选的，而且可以合在一份投资里（docs/PRE-SETTING.md 第 4.5 节）：
 *
 *   只出钱借给项目的            → 债权
 *   买未来可分配收入的一个比例   → 收入分成
 *   拥有项目资产和剩余利益       → 股权
 *   既是股东、又另有一份收入分成 → 一份投资同时带收入分成和股权
 *   不出钱也持股（发起方以统筹入股）→ 只带股权，出资额为零
 *
 * **同类同权靠结构保证，不靠检查**：债权和收入分成的条款只有一组，挂在项目上，
 * 不挂在角色上——角色只说「我这一份带不带、带几份」。所以两个角色都带收入分成时，
 * 它们拿的必然是同一组条款下的份额，没有地方给其中一个单开条件（R1）。
 * 股权没有条款：每一股都一样。
 */
import { REPAYMENT_METHOD_LABELS, debtSchedule } from './capital'
import type { DebtTerms, Holding, ShareClass } from './capital'

/** 项目一级的两组条款。没有哪一类，那一项就是 null。 */
export type CapitalClasses = {
  debt: DebtTerms | null
  /** 收入分成：全部认满时合计分可分配收入的千分之几，一共多少份。 */
  share: { perMille: number; totalUnits: number } | null
}

/** 一个角色的一份带着什么。三项都不带的就是不参与分配的角色：场地、人工这些拿成本的。 */
export type RoleRights = {
  roleId: string
  roleName: string
  /** 这个角色出的钱是借给项目的：照债权条款还本付息。 */
  lends: boolean
  /** 每一份带几份收入分成。0 就是不带。 */
  shareUnits: number
  /** 每一份带几股。0 就是不带。 */
  equityUnits: number
}

/** 一行参与：谁在哪个角色上承担了几份、实际出了多少钱。 */
export type RightsParticipation = {
  id: string
  roleId: string
  units: number
  /** 已经到位的现金。不出钱的参与是 0。 */
  paidCents: number
}

/** 一个债权人和他的本金。 */
export type Lender = {
  id: string
  principalCents: number
}

/** 三类里各自谁持有多少。喂给 capital.ts 的引擎。 */
export type CapitalHoldings = {
  lenders: Lender[]
  share: ShareClass | null
  equity: Holding[]
}

/**
 * 一个角色的一份带着什么，写成一句给人看的话。模板、项目、方案里说的是同一句。
 */
export function rightsLabel(rights: Pick<RoleRights, 'lends' | 'shareUnits' | 'equityUnits'>): string {
  if (rights.lends) {
    return '借款：照债权的条款还本付息'
  }
  const parts: string[] = []
  if (rights.shareUnits > 0) {
    parts.push(`${rights.shareUnits} 份收入分成`)
  }
  if (rights.equityUnits > 0) {
    parts.push(`${rights.equityUnits} 股`)
  }
  return parts.length === 0 ? '不带投资权益' : `每一份带 ${parts.join('、')}`
}

/**
 * 一个角色的一份带着什么、照什么条款，写成一句完整的话。各方、方案、合约、募资页上说的是同一句。
 * 那一类的条款还没定时，只说带着什么。
 */
export function seatLabel(
  classes: CapitalClasses,
  rights: Pick<RoleRights, 'lends' | 'shareUnits' | 'equityUnits'>
): string {
  const label = rightsLabel(rights)
  if (rights.lends) {
    const debt = classes.debt
    return debt === null
      ? label
      : `借款：年利率 ${debt.annualRateBp / 100}%，分 ${debt.periods} 期，${REPAYMENT_METHOD_LABELS[debt.method]}`
  }
  const share = classes.share
  return rights.shareUnits === 0 || share === null
    ? label
    : `${label}；收入分成全部认满时合计分可分配收入的 ${share.perMille / 10}%，共 ${share.totalUnits} 份`
}

function requireWhole(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name}必须是不小于零的整数`)
  }
}

/** 一个角色带的权益和项目的条款对不对得上。 */
function roleBlockers(classes: CapitalClasses, role: RoleRights): string[] {
  requireWhole('每一份带的收入分成份数', role.shareUnits)
  requireWhole('每一份带的股数', role.equityUnits)
  const blockers: string[] = []
  if (role.lends && classes.debt === null) {
    blockers.push(`「${role.roleName}」是债权，但项目还没有定债权的条款（利率、期数、还法）。`)
  }
  // 借给项目的钱要还，买股权和收入分成的钱不退。合在一份里，同一笔钱就说不清是哪一种。
  if (role.lends && (role.shareUnits > 0 || role.equityUnits > 0)) {
    blockers.push(`「${role.roleName}」是债权，这一版债权不和收入分成、股权合在同一份投资里。`)
  }
  if (role.shareUnits > 0 && classes.share === null) {
    blockers.push(`「${role.roleName}」带收入分成，但项目还没有定收入分成的条款（合计比例、总份数）。`)
  }
  return blockers
}

/**
 * 这个项目的权益结构还差什么。为空就是说得通。
 *
 * 多查一条：**至少要有一个角色持股。** 股东拥有项目的资产和全部剩余利益；
 * 一个股东都没有，剩下的钱和项目结束时的资产就没有归属。
 */
export function rightsBlockers(classes: CapitalClasses, roles: readonly RoleRights[]): string[] {
  const blockers = roles.flatMap((role) => roleBlockers(classes, role))
  if (!roles.some((role) => role.equityUnits > 0)) {
    blockers.push('还没有哪个角色持股：项目的资产和剩余利益没有归属。')
  }
  return blockers
}

/**
 * 由角色带的权益和各行参与，算出三类里各自谁持有多少。
 *
 * 一行参与在一类里的份数 = 承担的份数 × 这个角色每一份带的份数。
 * 一行参与可以同时出现在收入分成和股权两类里——那就是「既是股东、又有收入分成」。
 *
 * 权益和条款对不上时直接报错，不算出一份少了人的名单：
 * 少了的那个人就是该拿钱却没拿到的人，而且没有人看得出来。
 */
export function capitalHoldings(
  classes: CapitalClasses,
  roles: readonly RoleRights[],
  participations: readonly RightsParticipation[]
): CapitalHoldings {
  const [broken] = roles.flatMap((role) => roleBlockers(classes, role))
  if (broken !== undefined) {
    throw new Error(broken)
  }

  const lenders: Lender[] = []
  const shareHolders: Holding[] = []
  const equity: Holding[] = []
  for (const participation of participations) {
    const role = roles.find((item) => item.roleId === participation.roleId)
    if (role === undefined) {
      throw new Error('有一行参与指向了不存在的角色')
    }
    if (role.lends) {
      lenders.push({ id: participation.id, principalCents: participation.paidCents })
    }
    if (role.shareUnits > 0) {
      shareHolders.push({ id: participation.id, units: participation.units * role.shareUnits })
    }
    if (role.equityUnits > 0) {
      equity.push({ id: participation.id, units: participation.units * role.equityUnits })
    }
  }

  return {
    lenders,
    share: classes.share === null ? null : { ...classes.share, holders: shareHolders },
    equity
  }
}

/** 某一期应还给一个债权人的利息和本金。 */
export type DebtDueLine = {
  id: string
  interestCents: number
  principalCents: number
}

/**
 * 第几期应还给每个债权人多少。还款计划之外的期（已经还完了）都是零。
 *
 * 每个人照同一份条款、按自己的本金各算各的（同类同权，见 capital.ts 的 debtSchedule）。
 *
 * @param period 第几期，从 1 开始
 */
export function debtDue(terms: DebtTerms, lenders: readonly Lender[], period: number): DebtDueLine[] {
  return lenders.map((lender) => {
    const installment = debtSchedule(terms, lender.principalCents).find((item) => item.period === period)
    return {
      id: lender.id,
      interestCents: installment?.interestCents ?? 0,
      principalCents: installment?.principalCents ?? 0
    }
  })
}
