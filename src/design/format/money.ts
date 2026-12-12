/**
 * 金额的文字格式。
 *
 * 负责：把以“分”为单位的整数金额写成给人看的文字，例如 ¥12,345.67、¥500 万。
 * 不负责：金额的计算和分摊（积木 B06 的 src/domain/money）；金额在页面上的样式（见 ../ui/Money.tsx）。
 *
 * 全程只做整数运算，不经过小数，所以不会出现 0.1 + 0.2 那一类误差。
 */

/** 金额文字的各个组成部分。拆开是为了让页面能给不同部分用不同的轻重。 */
export type MoneyParts = {
  /** 正负号。零和不要求带号的正数为空。 */
  sign: '' | '-' | '+'
  /** 货币符号。 */
  symbol: '¥'
  /** 整数部分，带千位分隔。 */
  integer: string
  /** 小数部分，含小数点，例如 ".67"。没有小数时为空。 */
  fraction: string
  /** 单位。完整写法为空；紧凑写法为“万”或“亿”。 */
  unit: '' | '万' | '亿'
}

export type MoneyFormatOptions = {
  /** 紧凑写法：一万元及以上写成“万”或“亿”，最多保留两位小数。默认不用。 */
  compact?: boolean
  /** 正数是否带加号。用于显示差额。默认不带。 */
  signed?: boolean
}

const CENTS_PER_YUAN = 100
/** 一万元是多少分。 */
const CENTS_PER_WAN = 1_000_000
/** 一亿元是多少分。 */
const CENTS_PER_YI = 10_000_000_000
/** 紧凑写法保留两位小数，所以先换算成“单位的百分之一”。 */
const HUNDREDTHS = 100

/** 给一串数字加千位分隔。 */
function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** 整数除法，结果四舍五入。两个参数都必须是非负整数。 */
function divideRounded(dividend: number, divisor: number): number {
  const quotient = Math.floor(dividend / divisor)
  const remainder = dividend % divisor
  return remainder * 2 >= divisor ? quotient + 1 : quotient
}

/** 把“单位的百分之几”写成整数和小数两部分，小数末尾的零去掉。 */
function splitHundredths(hundredths: number): { integer: string; fraction: string } {
  const whole = Math.floor(hundredths / HUNDREDTHS)
  const rest = hundredths % HUNDREDTHS
  const decimals = String(rest).padStart(2, '0').replace(/0+$/, '')
  return { integer: groupThousands(String(whole)), fraction: decimals === '' ? '' : `.${decimals}` }
}

/**
 * 把金额拆成各个组成部分。
 * @param cents 金额，单位是分，必须是整数
 * @throws RangeError 金额不是整数，或超出可以精确表示的范围时。宁可报错，也不显示一个可能不对的数
 */
export function formatMoneyParts(cents: number, options: MoneyFormatOptions = {}): MoneyParts {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`金额必须是以分为单位的整数，实际收到 ${String(cents)}`)
  }
  const absolute = Math.abs(cents)
  const sign = cents < 0 ? '-' : cents > 0 && options.signed === true ? '+' : ''

  if (options.compact === true && absolute >= CENTS_PER_WAN) {
    const inWan = divideRounded(absolute, CENTS_PER_WAN / HUNDREDTHS)
    // 四舍五入后可能正好进到一亿，例如 9999.995 万。这时改用“亿”。
    const useYi = inWan >= (CENTS_PER_YI / CENTS_PER_WAN) * HUNDREDTHS
    const hundredths = useYi ? divideRounded(absolute, CENTS_PER_YI / HUNDREDTHS) : inWan
    return { sign, symbol: '¥', ...splitHundredths(hundredths), unit: useYi ? '亿' : '万' }
  }

  const yuan = Math.floor(absolute / CENTS_PER_YUAN)
  const remainder = absolute % CENTS_PER_YUAN
  return {
    sign,
    symbol: '¥',
    integer: groupThousands(String(yuan)),
    fraction: `.${String(remainder).padStart(2, '0')}`,
    unit: ''
  }
}

/**
 * 把金额写成一段文字。
 * @param cents 金额，单位是分，必须是整数
 * @returns 例如 "¥12,345.67"、"-¥0.50"、"¥500 万"
 * @throws RangeError 同 formatMoneyParts
 */
export function formatMoney(cents: number, options: MoneyFormatOptions = {}): string {
  const parts = formatMoneyParts(cents, options)
  const unit = parts.unit === '' ? '' : ` ${parts.unit}`
  return `${parts.sign}${parts.symbol}${parts.integer}${parts.fraction}${unit}`
}
