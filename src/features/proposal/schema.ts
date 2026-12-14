/**
 * 「方案」这一页填的那两样东西合不合规。
 *
 * 只有两样：发布时写的改动说明、确认时写的那句话。
 * 条款不在这里填——条款在「生意」那一页，人在「各方」那一页。
 */
import { z } from 'zod'

/**
 * 这一版和上一版比改了什么，写给要确认的人看。
 *
 * 可以不写，但强烈建议写：各成员看到的是「又来了一版」，
 * 不写的话他们得自己逐项比对才知道改了哪里。
 */
export const proposalSummarySchema = z.string().trim().max(500, '改动说明最多 500 字。')

/** 确认时写的一句话，可以不写。 */
export const confirmNoteSchema = z.string().trim().max(200, '这句话最多 200 字。')

/** 取第一条不合规的原因。没有时用给定的那一句。 */
export function firstMessage(error: z.ZodError, fallback: string): string {
  const issue = error.issues[0]
  return issue === undefined ? fallback : issue.message
}
