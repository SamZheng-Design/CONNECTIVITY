/**
 * 示例号码：格式和校验位都对、但随手编出来的身份证号码和统一社会信用代码。
 *
 * 演示版本的实名核验是模拟的。认证页上给出示例号码，是为了让看演示的人不必填自己真实的证件号码。
 * 只在核验服务是模拟的时候显示，并且标着“示意”。
 */
import { randomDigits } from '../../platform/crypto'
import { creditCodeCheckChar, idNumberCheckChar } from './schema'

/** 示例号码统一用这个地区代码。 */
const SAMPLE_REGION = '110105'

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/** 编一个示例身份证号码：出生日期在 1960 到 1999 年之间，每次不同。 */
export function sampleIdNumber(): string {
  const year = 1960 + (Number(randomDigits(2)) % 40)
  const month = 1 + (Number(randomDigits(2)) % 12)
  const day = 1 + (Number(randomDigits(2)) % 28)
  const body = `${SAMPLE_REGION}${year}${twoDigits(month)}${twoDigits(day)}${randomDigits(3)}`
  return `${body}${idNumberCheckChar(body)}`
}

/** 编一个示例统一社会信用代码，每次不同。 */
export function sampleCreditCode(): string {
  const body = `91${SAMPLE_REGION}${randomDigits(9)}`
  return `${body}${creditCodeCheckChar(body)}`
}
