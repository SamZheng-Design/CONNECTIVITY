/**
 * 经营账引擎：一套参数进去，一份账出来。
 *
 * 纯计算。不碰数据库、不碰界面、不认识项目和成员。给它同样的输入，永远得到同样的输出。
 *
 * 账分两段（Sam 的说法：项目的每一方都是角色，不只是投资人）：
 *   成本段 cost          房东、教练、员工。在算出可分配收入之前结算。
 *   分配段 distribution  投资人、发起方。从可分配收入里分。
 * 两段加起来等于营业收入，不多不少（核心规则 R7）。
 *
 * 三个数分开算、分开显示（核心规则 R9）：
 *   营业收入 revenue       这门生意收进来多少
 *   可分配收入 distributable 扣掉全部成本之后剩多少
 *   各方所得 lines          这些钱具体落到谁头上
 */
import { perMilleOf, splitByWeights } from './split'
import type { ParameterFlow } from './flows'

/** 规模：改了它，跟着它变的收入和成本一起变。 */
export type Scale = {
  courts: number
  hours: number
  coaches: number
  area: number
  volume: number
}

/** 什么都没填时的规模。全是 1，相当于不缩放。 */
export const UNIT_SCALE: Scale = { courts: 1, hours: 1, coaches: 1, area: 1, volume: 1 }

/** 一个参数跟着什么变。与生意库 template_parameters.driver 一致。 */
export type Driver = 'none' | 'courts' | 'hours' | 'coaches' | 'area' | 'revenue' | 'volume'

/** 算账用的一条参数。 */
export type AccountParameter = {
  id: string
  label: string
  /** 在账上是收入、成本、规模还是备注。 */
  flow: ParameterFlow
  /** 金额，整数分。基准规模下的数。 */
  amountCents: number
  /** 跟着什么变。 */
  driver: Driver
  /** 来源是「待补」。待补的不当作零，单独列出来提醒（核心规则 R10）。 */
  pending?: boolean
}

/** 算账用的一条角色条款。 */
export type AccountRole = {
  id: string
  name: string
  /** 在哪一段结算。 */
  stage: 'cost' | 'distribution'
  /** 固定金额，整数分。与 perMille 二选一。 */
  amountCents?: number
  /** 按千分数取。5% 写成 50。与 amountCents 二选一。 */
  perMille?: number
  /** 分配段里按权重分剩余时的权重。 */
  weight?: number
  /** 同一段里谁先拿。数字小的先。 */
  priority: number
}

/** 账上的一行：谁、拿多少、凭什么。 */
export type AccountLine = {
  roleId: string
  name: string
  stage: 'cost' | 'distribution'
  amountCents: number
  /** 这一行的钱是怎么来的，一句话写给人看。 */
  basis: string
}

/** 算出来的一份账。 */
export type Account = {
  /** 营业收入。 */
  revenueCents: number
  /** 成本段合计：参数里的成本，加上成本段各角色拿走的。 */
  costCents: number
  /** 可分配收入 = 营业收入 − 成本段合计。可以是负数。 */
  distributableCents: number
  /** 分配段实际分出去的合计。 */
  distributedCents: number
  /** 分完之后账上还剩多少。权重都是 0 时，钱留在这里。 */
  retainedCents: number
  /** 每一方拿多少，成本段在前、分配段在后。 */
  lines: AccountLine[]
  /** 标着「待补」的参数的名字。待补不当作零，要让人看见（核心规则 R10）。 */
  pendingLabels: string[]
}

/** 算一份账要给的东西。 */
export type AccountInput = {
  parameters: readonly AccountParameter[]
  roles: readonly AccountRole[]
  /** 现在的规模。 */
  scale?: Partial<Scale>
  /** 基准规模：参数上的金额是在这个规模下填的。不给时按 UNIT_SCALE。 */
  baseScale?: Partial<Scale>
}

/** 把给了一半的规模补全。 */
function fullScale(partial: Partial<Scale> | undefined): Scale {
  return { ...UNIT_SCALE, ...partial }
}

/**
 * 按驱动把一个金额缩放到当前规模。
 * 基准规模是 0 时不缩放：没有基准就没有比例可言，照原数用。
 */
function scaled(amountCents: number, driver: Driver, now: Scale, base: Scale): number {
  if (driver === 'none' || driver === 'revenue') {
    return amountCents
  }
  const baseValue = base[driver]
  if (baseValue === 0) {
    return amountCents
  }
  return Math.round((amountCents * now[driver]) / baseValue)
}

/**
 * 算一份经营账。
 *
 * 顺序是固定的，因为后一步要用到前一步的结果：
 *   1. 营业收入：收入类参数按规模缩放之后相加
 *   2. 成本段：成本类参数，加上成本段各角色（房东的租金、教练的课时费）
 *   3. 可分配收入 = 1 − 2
 *   4. 分配段：先按顺序付固定的，剩下的按权重分（投资人、发起方）
 */
export function calculateAccount(input: AccountInput): Account {
  const now = fullScale(input.scale)
  const base = fullScale(input.baseScale)

  // 1. 营业收入。跟着营收变的参数在这一步不参与，否则会绕回自己。
  const revenueCents = input.parameters
    .filter((parameter) => parameter.flow === 'revenue')
    .reduce((sum, parameter) => sum + scaled(parameter.amountCents, parameter.driver, now, base), 0)

  // 2. 成本段。
  const lines: AccountLine[] = []
  let costCents = 0

  for (const parameter of input.parameters) {
    if (parameter.flow !== 'cost') {
      continue
    }
    // 跟着营收变的成本（平台抽成这类）按营收的比例算，不按规模缩放。
    const amount =
      parameter.driver === 'revenue'
        ? baseRatio(parameter.amountCents, revenueCents, baseRevenueOf(input, base))
        : scaled(parameter.amountCents, parameter.driver, now, base)
    costCents += amount
  }

  const costRoles = [...input.roles]
    .filter((role) => role.stage === 'cost')
    .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id))

  for (const role of costRoles) {
    const amount =
      role.perMille === undefined ? (role.amountCents ?? 0) : perMilleOf(revenueCents, role.perMille)
    costCents += amount
    lines.push({
      roleId: role.id,
      name: role.name,
      stage: 'cost',
      amountCents: amount,
      basis: role.perMille === undefined ? '固定金额' : `营业收入的 ${role.perMille / 10}%`
    })
  }

  // 3. 可分配收入。
  const distributableCents = revenueCents - costCents

  // 4. 分配段。先付固定的，再按权重分剩下的。
  const shareRoles = [...input.roles]
    .filter((role) => role.stage === 'distribution')
    .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id))

  let left = distributableCents
  const weighted: AccountRole[] = []

  for (const role of shareRoles) {
    if (role.amountCents === undefined && role.perMille === undefined) {
      weighted.push(role)
      continue
    }
    const wanted =
      role.perMille === undefined ? (role.amountCents ?? 0) : perMilleOf(revenueCents, role.perMille)
    // 钱不够时按顺序付到没有为止，不透支。
    const amount = left <= 0 ? 0 : Math.min(wanted, left)
    left -= amount
    lines.push({
      roleId: role.id,
      name: role.name,
      stage: 'distribution',
      amountCents: amount,
      basis:
        role.perMille === undefined
          ? amount < wanted
            ? '固定金额（可分配收入不够，只付了一部分）'
            : '固定金额'
          : `营业收入的 ${role.perMille / 10}%`
    })
  }

  if (weighted.length > 0) {
    const weights = weighted.map((role) => role.weight ?? 0)
    const shares = splitByWeights(left > 0 ? left : 0, weights)
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
    weighted.forEach((role, index) => {
      const amount = shares[index] ?? 0
      left -= amount
      lines.push({
        roleId: role.id,
        name: role.name,
        stage: 'distribution',
        amountCents: amount,
        basis:
          totalWeight === 0
            ? '没有设分配权重，这一轮不分'
            : `可分配收入的 ${Math.round(((role.weight ?? 0) / totalWeight) * 1000) / 10}%`
      })
    })
  }

  const distributedCents = lines
    .filter((line) => line.stage === 'distribution')
    .reduce((sum, line) => sum + line.amountCents, 0)

  return {
    revenueCents,
    costCents,
    distributableCents,
    distributedCents,
    retainedCents: distributableCents - distributedCents,
    lines,
    pendingLabels: input.parameters
      .filter((parameter) => parameter.pending === true)
      .map((parameter) => parameter.label)
  }
}

/** 基准规模下的营业收入，供「跟着营收变」的成本换算比例。 */
function baseRevenueOf(input: AccountInput, base: Scale): number {
  return input.parameters
    .filter((parameter) => parameter.flow === 'revenue')
    .reduce((sum, parameter) => sum + scaled(parameter.amountCents, parameter.driver, base, base), 0)
}

/** 按营收的变化等比例缩放。基准营收是 0 时照原数用。 */
function baseRatio(amountCents: number, nowRevenue: number, baseRevenue: number): number {
  if (baseRevenue === 0) {
    return amountCents
  }
  return Math.round((amountCents * nowRevenue) / baseRevenue)
}
