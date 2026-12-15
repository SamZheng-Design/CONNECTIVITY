/**
 * 募资的入参结构：每份金额、总份数、起认份数、截止日、认购份数、附言。
 *
 * 和别处一样，出错的话写清楚「哪里不对、怎么改」，不只说一句「格式错误」。
 */
import { z } from 'zod'

/** 金额上限：一千亿元。超过这个数多半是把元当成分填了。 */
const MAX_CENTS = 100_000_000_000_00

/**
 * 每份多少钱，单位是分。
 *
 * 为什么不允许填小数份：一份就是 R2 里的那个「份」，
 * 要更细的颗粒度就把每份金额调小，而不是让人认 0.5 份。
 */
export const unitPriceSchema = z
  .number({ message: '每份金额要填一个数。' })
  .int('每份金额精确到分，不能有小数。')
  .positive('每份金额要大于零。零份额的要约没有意义。')
  .max(MAX_CENTS, '这个金额太大了，确认一下是不是把「元」当成「分」填了。')

/** 总共开放几份。 */
export const totalUnitsSchema = z
  .number({ message: '总份数要填一个数。' })
  .int('份数是整数。要更细的颗粒度，就把每份金额调小。')
  .positive('总份数要大于零。')
  .max(9_999_999, '总份数最多七位。')

/** 起认几份。 */
export const minUnitsSchema = z
  .number({ message: '起认份数要填一个数。' })
  .int('份数是整数。')
  .positive('起认份数至少是 1。')
  .max(9_999_999, '起认份数最多七位。')

/** 认购几份。 */
export const subscribeUnitsSchema = z
  .number({ message: '认购份数要填一个数。' })
  .int('份数是整数。认不了半份——要更细就看这份要约的每份金额。')
  .positive('认购份数至少是 1。')
  .max(9_999_999, '认购份数最多七位。')

/**
 * 截止日。只收 YYYY-MM-DD，页面上用的就是日期控件。
 *
 * 不在这里判「是不是未来」：那要知道今天是几号，而「今天」属于一次具体的操作，
 * 不属于格式校验。判断放在 service 里，用 operation.now。
 */
export const closesAtSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, '截止日按「年-月-日」填，例如 2027-03-31。')

/** 写给认购人看的话。 */
export const offerNoteSchema = z.string().max(500, '这段说明最多 500 字。')

/** 认购时写的一句话。 */
export const subscribeNoteSchema = z.string().max(200, '附言最多 200 字。')

/** 核对一个数的结果。和 platform/forms 的 FieldResult 同形，只是值是数字。 */
export type NumberResult = { ok: true; value: number } | { ok: false; message: string }

/**
 * 核对一项填的是不是合格的数。
 *
 * 为什么不用 platform/forms 的 parseField：那个只收字符串结构（出的也是字符串）。
 * 募资这一块填的全是数——份数、每份金额——文字和数字之间要转一道，
 * 转不出来本身就是一种「填错了」，得有自己的一句话。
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
  // 校验没过就一定至少有一条 issue。不写 `issue === undefined ? … : …`
  // 那个三元：它的前一支永远走不到，留着只会让人以为它在起作用（DR-017）。
  const [issue] = parsed.error.issues
  return { ok: false, message: String(issue?.message) }
}
