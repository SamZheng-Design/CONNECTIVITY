/**
 * 随机数和摘要。全部使用运行环境自带的 Web Crypto。
 *
 * 负责：生成编号、登录凭证、数字验证码；计算摘要。
 * 不负责：这些值怎样使用和保存（见各功能）。
 */

/** 生成一个全局不重复的编号。 */
export function newId(): string {
  return crypto.randomUUID()
}

/**
 * 生成一个登录凭证：32 个随机字节，写成网址里可以直接用的文字。
 * 凭证只交给浏览器；数据库里只存它的摘要。
 */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

/** 一个随机字节小于这个数才采用，这样 0 到 9 每个数字出现的机会完全相等。 */
const UNBIASED_BYTE_LIMIT = 250

/**
 * 生成一串随机数字，例如六位验证码。
 * @param length 位数，必须是正整数
 * @throws RangeError 位数不是正整数时
 */
export function randomDigits(length: number): string {
  if (!Number.isInteger(length) || length <= 0) {
    throw new RangeError(`位数必须是正整数，实际收到 ${String(length)}`)
  }
  let digits = ''
  while (digits.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < UNBIASED_BYTE_LIMIT && digits.length < length) {
        digits += String(byte % 10)
      }
    }
  }
  return digits
}

/**
 * 计算一段文字的 SHA-256 摘要。
 * @returns 64 个十六进制字符
 */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
