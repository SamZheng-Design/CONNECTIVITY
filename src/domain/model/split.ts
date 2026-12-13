/**
 * 按比例分钱。整个平台只有这一处做除法。
 *
 * 核心规则 R7：金额一律用整数「分」。任何一次分摊，各方之和必须严格等于总额。
 * 所以不能各自算完各自四舍五入——那样 100 分按三个 1/3 分会变成 99 或 102。
 *
 * 做法是「最大余数法」：先每人取整数部分，剩下的几分按小数部分从大到小一人一分地发完。
 * 这样既没有凭空多出来的钱，也没有凭空消失的钱。
 */

/**
 * 把一笔钱按权重分开。
 *
 * @param totalCents 要分的总额，整数分。可以是 0，也可以是负数（亏损同样要分）
 * @param weights 各方的权重。可以是比例、份额、千分数，不要求加起来等于 1
 * @returns 和 weights 一一对应的金额，整数分，各项之和严格等于 totalCents
 */
export function splitByWeights(totalCents: number, weights: readonly number[]): number[] {
  if (!Number.isInteger(totalCents)) {
    throw new Error('分钱的总额必须是整数分')
  }
  if (weights.length === 0) {
    return []
  }
  if (weights.some((weight) => weight < 0)) {
    throw new Error('分钱的权重不能是负数')
  }

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
  // 权重全是 0 时没有分配依据，谁都不分，钱留在账上。
  if (totalWeight === 0) {
    return weights.map(() => 0)
  }

  // 负数（亏损）单独走一遍正数的分法再取反，这样余数的去向和分钱时一致。
  if (totalCents < 0) {
    return splitByWeights(-totalCents, weights).map((amount) => -amount)
  }

  const exact = weights.map((weight) => (totalCents * weight) / totalWeight)
  const floors = exact.map((value) => Math.floor(value))
  let remaining = totalCents - floors.reduce((sum, value) => sum + value, 0)

  // 小数部分大的先拿。完全相同时按原来的次序，保证同样的输入永远得到同样的结果。
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((left, right) => right.fraction - left.fraction || left.index - right.index)

  const result = [...floors]
  for (const item of order) {
    if (remaining <= 0) {
      break
    }
    result[item.index] = (result[item.index] ?? 0) + 1
    remaining -= 1
  }
  return result
}

/**
 * 按千分数取一笔钱的一部分，向下取整到分。
 * 用在「营收的 5%」这类条款上。向下取整是为了不会因为凑整把钱分超。
 *
 * @param baseCents 基数，整数分
 * @param perMille 千分数。5% 写成 50
 */
export function perMilleOf(baseCents: number, perMille: number): number {
  if (!Number.isInteger(baseCents)) {
    throw new Error('基数必须是整数分')
  }
  if (perMille < 0) {
    throw new Error('千分数不能是负数')
  }
  return Math.floor((baseCents * perMille) / 1000)
}
