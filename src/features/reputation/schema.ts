/**
 * 互评的入参结构。
 *
 * 能填的只有两样：几颗星、一句评语。被评的是谁、哪一类角色，
 * 都由项目里的事实决定，不让人在表单里挑——挑得了的话，
 * 就能给没共事过的人打分，评价也就没有依据了。
 */
import { z } from 'zod'

/** 1 到 5 颗星。 */
export const starsSchema = z.number().int('星数要是整数。').min(1, '至少一颗星。').max(5, '最多五颗星。')

/** 评语，可以不写。 */
export const ratingNoteSchema = z.string().max(300, '这段评语最多 300 字。')

/** 和 platform/forms 的 parseField 分开：那个只收字符串结构。 */
export type NumberResult = { ok: true; value: number } | { ok: false; message: string }

export function parseStars(input: number | null): NumberResult {
  if (input === null) {
    return { ok: false, message: '要选一个 1 到 5 的星数。' }
  }
  const parsed = starsSchema.safeParse(input)
  if (parsed.success) {
    return { ok: true, value: parsed.data }
  }
  // 校验没过就一定至少有一条 issue。不写三元：前一支永远走不到（DR-017）。
  const [issue] = parsed.error.issues
  return { ok: false, message: String(issue?.message) }
}
