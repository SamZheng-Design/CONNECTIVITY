/**
 * 表单提交的通用处理。各功能的路由都从这里取，不各写各的。
 *
 * 负责：读出表单里的各项；按结构核对一项入参，给出整理后的值，或者写给用户看的原因；数据编号的格式。
 * 不负责：某个功能自己的入参结构（见各功能的 schema.ts）。
 */
import type { Context } from 'hono'
import { z } from 'zod'
import type { AppEnv } from './env'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** 数据的编号。 */
export const idSchema = z.string().regex(UUID_PATTERN, '编号的格式不对。')

/** 一项入参核对的结果：合规时给出整理后的值，不合规时给出写给用户看的原因。 */
export type FieldResult = { ok: true; value: string } | { ok: false; message: string }

/**
 * 核对一项入参。
 * @param schema 这一项的结构
 * @param input 用户填的原文
 */
export function parseField(schema: z.ZodType<string, string>, input: string): FieldResult {
  const parsed = schema.safeParse(input)
  if (parsed.success) {
    return { ok: true, value: parsed.data }
  }
  return { ok: false, message: parsed.error.issues[0]?.message ?? '填写的内容不合规。' }
}

/** 一项数字入参核对的结果。 */
export type NumberFieldResult = { ok: true; value: number } | { ok: false; message: string }

/**
 * 核对一项整理之后是数字的入参：金额（元 → 分）、比例（百分比 → 千分数）、期数、份数。
 * 与 parseField 是同一件事，只是整理出来的是数字。
 */
export function parseNumberField(schema: z.ZodType<number, string>, input: string): NumberFieldResult {
  const parsed = schema.safeParse(input)
  if (parsed.success) {
    return { ok: true, value: parsed.data }
  }
  // 不合规时 zod 至少给出一条原因；几条一起给时只说第一条，一次改一处。
  return {
    ok: false,
    message: parsed.error.issues
      .map((issue) => issue.message)
      .slice(0, 1)
      .join('')
  }
}

/**
 * 读出表单里的各项。文件之类不是文字的项一律当作没填。
 * @returns 一个按名字取值的函数；没有这一项时返回空字符串
 */
export async function readForm(context: Context<AppEnv>): Promise<(name: string) => string> {
  const body = await context.req.parseBody()
  return (name) => {
    const value = body[name]
    return typeof value === 'string' ? value : ''
  }
}
