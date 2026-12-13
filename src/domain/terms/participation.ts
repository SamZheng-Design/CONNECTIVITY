/**
 * 参与账引擎：各方出什么、负什么责、得什么。
 *
 * 纯计算。不碰数据库、不碰界面。
 *
 * **这一层引用一份已经算好的经营账，自己不算生意。** 核心规则 R4：
 * 先算经营账，再算参与账；参与账必须引用一个确定的经营账版本。
 * 所以这里的入口要一个 basis：可分配现金是多少、出自哪一版。
 *
 * 核心规则 R1：条款只存在于角色上，没有给某个主体单开条件的地方。
 * 核心规则 R3：一个主体兼任多个角色，每个角色分开计算、分开签约、分账单上分行。
 * 核心规则 R7：任何一次分摊，各方之和必须严格等于总额。
 * 核心规则 R13：发起方没有专属收益通道，要拿钱只能承担角色。
 *
 * 这一层同样不出现任何一个具体行业的词。
 */
import { splitByWeights } from '../model/split'

/**
 * 一个角色怎么拿钱。
 *   fixed         固定金额。房东的月租、艺人的保底秀费
 *   share_of_base 按基数的千分数。「营业收入的 5%」「净票房的 10%」
 *   residual      分剩下的。投资人、发起方按权重分可分配现金的余额
 */
export const REWARD_KINDS = ['fixed', 'share_of_base', 'residual'] as const
export type RewardKind = (typeof REWARD_KINDS)[number]

export const REWARD_KIND_LABELS: Record<RewardKind, string> = {
  fixed: '固定金额',
  share_of_base: '按比例分成',
  residual: '分剩下的'
}

export function isRewardKind(value: string): value is RewardKind {
  return (REWARD_KINDS as readonly string[]).includes(value)
}

/**
 * 在哪一段结算。
 *   cost         在算出可分配现金之前就结掉：房东、教练、艺人、员工。
 *                他们一样在平台上签约、一样从项目账户收钱，只是不承担经营结果。
 *   distribution 从可分配现金里分：投资人、发起方。
 */
export const SETTLEMENT_STAGES = ['cost', 'distribution'] as const
export type SettlementStage = (typeof SETTLEMENT_STAGES)[number]

export const SETTLEMENT_STAGE_LABELS: Record<SettlementStage, string> = {
  cost: '成本段',
  distribution: '分配段'
}

export function isSettlementStage(value: string): value is SettlementStage {
  return (SETTLEMENT_STAGES as readonly string[]).includes(value)
}

/** 一个角色的条款。条款挂在角色上，不挂在人身上（R1）。 */
export type RoleTerms = {
  id: string
  name: string
  stage: SettlementStage
  reward: RewardKind
  /** reward 为 fixed 时：金额，整数分。 */
  amountCents?: number
  /** reward 为 share_of_base 时：千分数。5% 写成 50。 */
  perMille?: number
  /** reward 为 share_of_base 时：按哪个基数算。不写时按可分配现金。 */
  base?: 'revenue' | 'profit' | 'distributable'
  /** reward 为 residual 时：分余额的权重。 */
  weight?: number
  /** 同一段里谁先拿。数字小的先。 */
  priority: number
}

/**
 * 一个主体在一个角色上承担的数量。
 *
 * 同一个角色可以由几个人按同一条件分担（R2：同一角色内按数量线性换算）。
 * 一个主体兼几个角色，就在这里出现几条，各自分开算（R3）。
 */
export type Participation = {
  roleId: string
  subjectId: string
  subjectName: string
  /** 承担的份数。两个投资人各出一半，就是 1 和 1；按出资额就填出资额。 */
  units: number
}

/** 参与账依据的那一份经营账。 */
export type AccountBasis = {
  /** 哪一版经营账。参与账必须引用一个确定的版本（R4）。 */
  versionId: string
  revenueCents: number
  profitCents: number
  distributableCents: number
}

/** 分账单上的一行：哪个角色、哪个主体、拿多少、凭什么。 */
export type ShareLine = {
  roleId: string
  roleName: string
  stage: SettlementStage
  subjectId: string | null
  subjectName: string | null
  amountCents: number
  /** 这一行的钱怎么来的，一句话写给人看。 */
  basis: string
}

/** 算出来的一份参与账。 */
export type Participation_Account = {
  /** 引用的经营账版本（R4）。 */
  basisVersionId: string
  /** 成本段合计。 */
  costStageCents: number
  /** 分配段实际分出去的合计。 */
  distributedCents: number
  /** 分完之后还剩多少。权重都是 0 时钱留在这里。 */
  retainedCents: number
  /** 分账单，成本段在前、分配段在后。 */
  lines: ShareLine[]
  /** 还没有人认领的角色名。 */
  unclaimedRoles: string[]
}

export type ParticipationInput = {
  basis: AccountBasis
  roles: readonly RoleTerms[]
  /** 谁承担了哪个角色。为空表示条款已定、人还没到（角色可以先于人存在）。 */
  participations?: readonly Participation[]
}

/** 按条款算出这个角色总共要拿多少。 */
function roleTotal(role: RoleTerms, basis: AccountBasis, available: number): number {
  if (role.reward === 'fixed') {
    const wanted = role.amountCents ?? 0
    // 钱不够时付到没有为止，不透支。
    return available <= 0 ? 0 : Math.min(wanted, available)
  }
  if (role.reward === 'share_of_base') {
    const perMille = role.perMille ?? 0
    const base =
      role.base === 'revenue'
        ? basis.revenueCents
        : role.base === 'profit'
          ? basis.profitCents
          : basis.distributableCents
    const wanted = Math.floor((base * perMille) / 1000)
    return available <= 0 ? 0 : Math.min(wanted, Math.max(0, available))
  }
  return 0
}

/** 一句话说明这笔钱怎么来的。 */
function basisTextOf(role: RoleTerms, paidInFull: boolean): string {
  if (role.reward === 'fixed') {
    return paidInFull ? '固定金额' : '固定金额（可分配的钱不够，只付了一部分）'
  }
  if (role.reward === 'share_of_base') {
    const label = role.base === 'revenue' ? '营业收入' : role.base === 'profit' ? '净利润' : '可分配现金'
    return `${label}的 ${(role.perMille ?? 0) / 10}%`
  }
  return '分剩下的'
}

/**
 * 算一份参与账。
 *
 * 成本段的角色在经营账里已经算作成本了，这里只是把它摊到人头上，
 * 所以不从可分配现金里再扣一次。分配段才真正动可分配现金。
 */
export function calculateParticipation(input: ParticipationInput): Participation_Account {
  const sorted = (stage: SettlementStage) =>
    [...input.roles]
      .filter((role) => role.stage === stage)
      .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id))

  const participations = input.participations ?? []
  const lines: ShareLine[] = []
  const unclaimedRoles: string[] = []

  /** 把一个角色应得的总额摊到承担它的人头上。没人承担时记一行「待认领」。 */
  function spread(role: RoleTerms, total: number, basisText: string): void {
    const takers = participations.filter((item) => item.roleId === role.id)
    if (takers.length === 0) {
      unclaimedRoles.push(role.name)
      lines.push({
        roleId: role.id,
        roleName: role.name,
        stage: role.stage,
        subjectId: null,
        subjectName: null,
        amountCents: total,
        basis: `${basisText}（还没有人承担）`
      })
      return
    }
    // 同一角色内按份数线性换算（R2），分摊之和严格等于总额（R7）。
    const shares = splitByWeights(
      total,
      takers.map((item) => item.units)
    )
    takers.forEach((taker, index) => {
      lines.push({
        roleId: role.id,
        roleName: role.name,
        stage: role.stage,
        subjectId: taker.subjectId,
        subjectName: taker.subjectName,
        amountCents: shares[index] ?? 0,
        basis: takers.length === 1 ? basisText : `${basisText} × ${taker.units} 份`
      })
    })
  }

  // 成本段：经营账里已经扣过了，这里只摊到人头上。
  let costStageCents = 0
  for (const role of sorted('cost')) {
    const total = roleTotal(role, input.basis, Number.MAX_SAFE_INTEGER)
    costStageCents += total
    spread(role, total, basisTextOf(role, true))
  }

  // 分配段：真正动可分配现金。先付固定和分成的，剩下的按权重分。
  let left = input.basis.distributableCents
  const residual: RoleTerms[] = []

  for (const role of sorted('distribution')) {
    if (role.reward === 'residual') {
      residual.push(role)
      continue
    }
    const wanted =
      role.reward === 'fixed'
        ? (role.amountCents ?? 0)
        : roleTotal(role, input.basis, Number.MAX_SAFE_INTEGER)
    const total = left <= 0 ? 0 : Math.min(wanted, left)
    left -= total
    spread(role, total, basisTextOf(role, total >= wanted))
  }

  if (residual.length > 0) {
    const weights = residual.map((role) => role.weight ?? 0)
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
    const shares = splitByWeights(left > 0 ? left : 0, weights)
    residual.forEach((role, index) => {
      const total = shares[index] ?? 0
      left -= total
      spread(
        role,
        total,
        totalWeight === 0
          ? '没有设分配权重，这一轮不分'
          : `可分配现金的 ${Math.round(((role.weight ?? 0) / totalWeight) * 1000) / 10}%`
      )
    })
  }

  const distributedCents = lines
    .filter((line) => line.stage === 'distribution')
    .reduce((sum, line) => sum + line.amountCents, 0)

  return {
    basisVersionId: input.basis.versionId,
    costStageCents,
    distributedCents,
    retainedCents: input.basis.distributableCents - distributedCents,
    lines,
    unclaimedRoles
  }
}

/** 某个主体在这份参与账里一共拿多少。一人多角色时各行相加，但各行仍分开显示（R3）。 */
export function totalForSubject(account: Participation_Account, subjectId: string): number {
  return account.lines
    .filter((line) => line.subjectId === subjectId)
    .reduce((sum, line) => sum + line.amountCents, 0)
}
