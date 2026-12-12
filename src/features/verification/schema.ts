/**
 * 认证功能的入参结构，以及几个写死的限度。
 *
 * 负责：核对姓名、居民身份证号码、统一社会信用代码、审核意见是否合规，并整理成统一的写法；给证件号码打码。
 * 不负责：号码是不是真的属于这个人（那是核验服务和审核人员的事）。
 *
 * 两种号码都自带校验位，按国家标准算：身份证号码是 GB 11643，统一社会信用代码是 GB 32100。
 * 校验位只能拦住抄错、少一位这类笔误，拦不住编造。
 */
import { z } from 'zod'

/** 同一个身份，在这段时间里最多可以提交几次认证。防止被驳回之后反复灌申请。 */
export const VERIFICATION_WINDOW_SECONDS = 24 * 60 * 60
export const VERIFICATION_WINDOW_LIMIT = 5

const ID_NUMBER_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
const ID_NUMBER_CHECK_CHARS = '10X98765432'

/**
 * 算出居民身份证号码的校验位。
 * @param body 号码的前 17 位
 * @returns 第 18 位应当是什么：0 到 9 或 X
 */
export function idNumberCheckChar(body: string): string {
  let sum = 0
  ID_NUMBER_WEIGHTS.forEach((weight, index) => {
    sum += Number(body.charAt(index)) * weight
  })
  return ID_NUMBER_CHECK_CHARS.charAt(sum % 11)
}

/** 八位数字是不是一个真实存在的日期，而且不早于 1900 年。 */
function isRealDate(digits: string): boolean {
  const year = Number(digits.slice(0, 4))
  const month = Number(digits.slice(4, 6))
  const day = Number(digits.slice(6, 8))
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    year >= 1900 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** 居民身份证号码：18 位，出生日期真实存在，校验位正确。空格去掉，末位的 x 统一成大写。 */
export const idNumberSchema = z
  .string()
  .transform((input) => input.replace(/\s/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .regex(/^\d{17}[\dX]$/, '请填写 18 位居民身份证号码。')
      .refine((value) => isRealDate(value.slice(6, 14)), '身份证号码里的出生日期不对，请核对。')
      .refine(
        (value) => idNumberCheckChar(value.slice(0, 17)) === value.charAt(17),
        '身份证号码的校验位不对，请核对有没有抄错。'
      )
  )

/** 统一社会信用代码用到的字符：数字和大写字母，不含 I、O、S、V、Z。字符在这里的位置就是它代表的数。 */
const CREDIT_CODE_CHARS = '0123456789ABCDEFGHJKLMNPQRTUWXY'
const CREDIT_CODE_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28]

/**
 * 算出统一社会信用代码的校验位。
 * @param body 代码的前 17 位
 * @returns 第 18 位应当是什么
 */
export function creditCodeCheckChar(body: string): string {
  let sum = 0
  CREDIT_CODE_WEIGHTS.forEach((weight, index) => {
    sum += CREDIT_CODE_CHARS.indexOf(body.charAt(index)) * weight
  })
  return CREDIT_CODE_CHARS.charAt((31 - (sum % 31)) % 31)
}

/** 统一社会信用代码：18 位，校验位正确。空格去掉，字母统一成大写。 */
export const creditCodeSchema = z
  .string()
  .transform((input) => input.replace(/\s/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .regex(/^[0-9A-HJ-NPQRTUWXY]{18}$/, '请填写 18 位统一社会信用代码。')
      .refine(
        (value) => creditCodeCheckChar(value.slice(0, 17)) === value.charAt(17),
        '统一社会信用代码的校验位不对，请核对有没有抄错。'
      )
  )

/** 把连续的空白压成一个空格，去掉首尾空白。 */
function collapseSpaces(input: string): string {
  return input.replace(/\s+/g, ' ').trim()
}

/** 人名里可以出现的字符：各种文字、间隔号、空格。 */
const PERSON_NAME_PATTERN = /^[\p{L}·• ]+$/u

function personName(label: string): z.ZodType<string, string> {
  return z
    .string()
    .transform(collapseSpaces)
    .pipe(
      z
        .string()
        .min(2, `${label}至少 2 个字。`)
        .max(30, `${label}最多 30 个字。`)
        .regex(PERSON_NAME_PATTERN, `${label}只能包含文字和间隔号。`)
    )
}

/** 个人实名：证件上的姓名。 */
export const legalNameSchema = personName('姓名')

/** 企业认证：法定代表人的姓名。 */
export const representativeNameSchema = personName('法定代表人姓名')

/** 驳回申请时必须写的原因。申请人会看到它。 */
export const reviewNoteSchema = z
  .string()
  .transform(collapseSpaces)
  .pipe(z.string().min(2, '请写明驳回的原因，至少 2 个字。').max(200, '原因最多 200 个字。'))

/** 通过申请时可以写的备注，可以不写。 */
export const optionalNoteSchema = z
  .string()
  .transform(collapseSpaces)
  .pipe(z.string().max(200, '备注最多 200 个字。'))

/**
 * 给居民身份证号码打码：留前 6 位（地区）和后 4 位，中间的出生日期遮住。
 * @param idNumber 18 位号码
 * @returns 例如 110105********002X
 */
export function maskIdNumber(idNumber: string): string {
  return `${idNumber.slice(0, 6)}********${idNumber.slice(-4)}`
}
