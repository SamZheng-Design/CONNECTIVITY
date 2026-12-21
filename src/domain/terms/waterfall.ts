/**
 * 钱不够时照顺序付：排在前面的先付满，付到没有为止。
 *
 * 负责：给定能拿来付的钱和一张带顺位的应付清单，算出每一行付得到多少。
 * 不负责：决定要不要这样付。这只是平台给各方看的**参考方案**——
 * 真正怎么付由各方商量，发起方录成实付方案，每一方确认之后才执行（DR-051）。
 *
 * 两条规矩：
 *   顺位数字小的先付。前一个顺位没付满，后面的一分都付不到。
 *   同一个顺位的几行按应得的比例分（R2：同一角色内线性换算），各行之和严格等于付出去的数（R7）。
 */
import { splitByWeights } from '../model/split'

/** 应付清单上的一行。 */
export type DueLine = {
  id: string
  /** 付款顺位。数字小的先付；相同的按比例分。 */
  position: number
  /** 应得多少，整数分。 */
  amountCents: number
}

/**
 * 照顺序付。
 * @param availableCents 能拿来付的钱，整数分。小于零按零算
 * @returns 每一行付得到多少，键是行的 id。合计等于「能付的钱」和「应付合计」里小的那个
 */
export function payInOrder(availableCents: number, lines: readonly DueLine[]): Map<string, number> {
  const pays = new Map<string, number>()
  let left = Math.max(0, availableCents)
  const positions = [...new Set(lines.map((line) => line.position))].sort((first, second) => first - second)
  for (const position of positions) {
    const group = lines.filter((line) => line.position === position)
    const due = group.reduce((sum, line) => sum + line.amountCents, 0)
    const total = Math.min(due, left)
    left -= total
    splitByWeights(
      total,
      group.map((line) => line.amountCents)
    ).forEach((share, index) => {
      // splitByWeights 的结果和传进去的权重一一对应，所以这一行必定在（DR-017）。
      pays.set((group[index] as DueLine).id, share)
    })
  }
  return pays
}
