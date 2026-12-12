/**
 * 账户功能的入参结构，以及几个写死的限度。
 *
 * 负责：核对用户填的手机号、验证码、名称是否合规，并把它们整理成统一的写法。
 * 不负责：业务判断，例如验证码对不对、名称是否重复（见 service.ts）。
 */
import { z } from 'zod'

/** 验证码的位数。 */
export const LOGIN_CODE_LENGTH = 6
/** 验证码的有效时间。 */
export const LOGIN_CODE_TTL_SECONDS = 10 * 60
/** 一个验证码最多可以试几次。 */
export const LOGIN_CODE_MAX_ATTEMPTS = 5
/** 同一个手机号，在这段时间里最多可以请求几次验证码。 */
export const LOGIN_CODE_WINDOW_SECONDS = 10 * 60
export const LOGIN_CODE_WINDOW_LIMIT = 5
/** 登录状态保持多久。到期后需要重新登录。 */
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60

const PHONE_PATTERN = /^1[3-9]\d{9}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** 去掉手机号里的空格和连字符，以及开头的 +86 或 86。 */
function normalizePhone(input: string): string {
  const digits = input.replace(/[\s-]/g, '').replace(/^\+86/, '')
  return digits.length === 13 && digits.startsWith('86') ? digits.slice(2) : digits
}

/** 手机号：中国大陆 11 位。 */
export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .pipe(z.string().regex(PHONE_PATTERN, '请填写 11 位中国大陆手机号。'))

/** 验证码：固定位数的数字。 */
export const loginCodeSchema = z
  .string()
  .transform((input) => input.replace(/\s/g, ''))
  .pipe(z.string().regex(new RegExp(`^\\d{${LOGIN_CODE_LENGTH}}$`), `验证码是 ${LOGIN_CODE_LENGTH} 位数字。`))

/** 数据的编号。 */
export const idSchema = z.string().regex(UUID_PATTERN, '编号的格式不对。')

/** 把名称里连续的空白压成一个空格，去掉首尾空白。 */
function normalizeName(input: string): string {
  return input.replace(/\s+/g, ' ').trim()
}

/** 企业名称。 */
export const companyNameSchema = z
  .string()
  .transform(normalizeName)
  .pipe(z.string().min(2, '企业名称至少 2 个字。').max(60, '企业名称最多 60 个字。'))

/** 个人的称呼。 */
export const personNameSchema = z
  .string()
  .transform(normalizeName)
  .pipe(z.string().min(1, '请填写称呼。').max(30, '称呼最多 30 个字。'))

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

/**
 * 给手机号打码，只留前三位和后四位。
 * @param phone 11 位手机号
 * @returns 例如 138****0000
 */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}
