/**
 * 广场帖子的入参结构。
 *
 * 能填的只有标题、正文、类型，以及（可选的）关联哪个项目角色。
 * 发帖人是谁由当前代表的身份决定，不让填——填得了就能冒名发帖。
 */
import { z } from 'zod'

/** 帖子标题。一句话说清「我有什么」或者「我要什么」。 */
export const postTitleSchema = z
  .string()
  .trim()
  .min(1, '标题要填一句话。')
  .max(60, '标题最多 60 个字，详细的写在正文里。')

/** 正文，可以不写。 */
export const postBodySchema = z.string().max(2000, '正文最多 2000 字。')

/** 帖子类型。和建表时的 CHECK 是同一套词。 */
export const POST_KINDS = ['supply', 'demand', 'update'] as const
export type PostKind = (typeof POST_KINDS)[number]

export const POST_KIND_LABELS: Record<PostKind, string> = {
  supply: '我有',
  demand: '我要',
  update: '动态'
}

/** 每种帖子在页面上的一句说明。 */
export const POST_KIND_HINTS: Record<PostKind, string> = {
  supply: '手上有场地、资金、手艺、渠道，想找地方用起来',
  demand: '要办一件事，缺某一方',
  update: '项目或者业务的进展，不求人，只通个气'
}

export function isPostKind(value: string): value is PostKind {
  return (POST_KINDS as readonly string[]).includes(value)
}
