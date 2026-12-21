/**
 * 结算的入参结构：期次名称、实际收入、实际成本、数据来源、异议理由、实付方案的说明。
 *
 * 金额在页面上填的是「元」，这里收到的已经是转好的「分」（R7：整数分）。
 */
import { z } from 'zod'

/** 金额上限：一千亿元。超过这个数多半是把元当成分填了。 */
const MAX_CENTS = 100_000_000_000_00

/** 这一期说的是哪一段，例如「2027 年 3 月」。 */
export const periodLabelSchema = z
  .string()
  .trim()
  .min(1, '给这一期起个名字，例如「2027 年 3 月」。')
  .max(40, '期次名称最多 40 个字。')

/**
 * 这一期实际的收入或成本，单位是分。
 *
 * **允许为零**：一期做砸了、一分钱没收到，那也是事实，要能录进来。
 * 零收入的那一期照样要出分账单——房东的租金该付还是该付，
 * 只是分配段没钱可分。这正是各方当初要看清楚的风险。
 */
export const periodAmountSchema = z
  .number({ message: '这一项要填一个数。' })
  .int('金额精确到分，不能有小数。')
  .min(0, '金额不能是负数。某一项收错了的话，在台账上记一笔冲正。')
  .max(MAX_CENTS, '这个金额太大了，确认一下是不是把「元」当成「分」填了。')

/** 这一期的数据怎么来的。R10：每个参数都要标来源，「待补」不当作零。 */
export const sourceSchema = z.string().max(200, '来源说明最多 200 字。')

/** 有异议时写的理由。 */
export const payoutNoteSchema = z.string().max(500, '这段说明最多 500 字。')

/**
 * 实付方案里「各方是怎么谈定的」。必须写：这份方案不是平台算出来的，
 * 是各方商量出来的，日后回头看得知道当时是怎么说的。
 */
export const planNoteSchema = z
  .string()
  .trim()
  .min(1, '写一句各方是怎么谈定的，例如「运营团队同意这一期先拿一半，其余下期补」。')
  .max(500, '这段说明最多 500 字。')

/** 核对一个数的结果。和 funding 那边同形。 */
export type NumberResult = { ok: true; value: number } | { ok: false; message: string }

/**
 * 核对一项填的是不是合格的数。
 *
 * 和 platform/forms 的 parseField 分开：那个只收字符串结构。
 * 结算这一块填的是金额，文字和数字之间要转一道，转不出来本身就是一种「填错了」。
 *
 * @param input 已经从表单文字转成数字的值。转不出来时传 null
 */
export function parseNumber(schema: z.ZodType<number, number>, input: number | null): NumberResult {
  if (input === null) {
    return { ok: false, message: '这一项要填一个数。' }
  }
  const parsed = schema.safeParse(input)
  if (parsed.success) {
    return { ok: true, value: parsed.data }
  }
  // 校验没过就一定至少有一条 issue，所以不写那一支走不到的兜底（DR-017）。
  const [issue] = parsed.error.issues
  return { ok: false, message: String(issue?.message) }
}
