/**
 * 「各方」这一页填的那几样东西合不合规。
 *
 * 只有两样：份数、附言。条款不在这里填——条款挂在角色上，在「生意」那一页（R1）。
 */
import { z } from 'zod'

/**
 * 承担的份数。
 *
 * 份数就是个比例，填什么单位无所谓，只要同一个角色内部口径一致：
 * 两方六四开就填 6 和 4；按出资额分就填 20 和 60。
 * 平台不校验这个比例合不合理——那是他们自己先谈好的，这里只如实记下来。
 *
 * 只认整数：小数会让「各份之和严格等于总额」（R7）变成一笔糊涂账，
 * 要表达 1.5 : 1 就填 3 : 2。
 */
export const unitsSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{0,6}$/, '份数填 1 到 9999999 的整数。要表达 1.5 比 1，就填 3 比 2。')
  .transform((value) => Number(value))

/** 指派时记一句话，例如「线下 12 月 3 日谈定」。可以不填。 */
export const assignNoteSchema = z.string().trim().max(200, '这句话最多 200 字。')

/** 取第一条不合规的原因。没有时用给定的那一句。 */
export function firstMessage(error: z.ZodError, fallback: string): string {
  const issue = error.issues[0]
  return issue === undefined ? fallback : issue.message
}
