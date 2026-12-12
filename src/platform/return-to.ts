/**
 * “回到原处”：把人带去登录、认证或切换身份之前，记下他原来在哪里；办完之后送他回去。
 * 对应 docs/PRE-SETTING.md 第 3.3 节。
 *
 * 做法是把原来的地址放在网址参数 next 里带着走。
 * 这个参数可以被任何人随手改写，所以每次使用之前都必须经过 sanitizeReturnTo：
 * 只接受本站内部的路径，绝不把人送到别的网站。
 *
 * 负责：核对一个“回去的地址”是否安全；把它拼到网址上；取出当前请求的地址。
 * 不负责：什么时候带人离开（由各功能决定）。
 */

/** 网址参数的名字。 */
export const RETURN_TO_PARAMETER = 'next'

const MAX_LENGTH = 512
/** 反斜杠和控制字符。有的浏览器把反斜杠当作斜杠，可以借此跳到别的网站。 */
const UNSAFE_CHARACTERS = /[\\\u0000-\u001f\u007f]/

/**
 * 核对一个“回去的地址”。
 * @returns 安全时原样返回；不安全、没有、或者太长时返回 null
 */
export function sanitizeReturnTo(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LENGTH) {
    return null
  }
  // 必须是本站内部的路径：以一个斜杠开头。两个斜杠开头会被浏览器当成另一个网站。
  if (!value.startsWith('/') || value.startsWith('//')) {
    return null
  }
  return UNSAFE_CHARACTERS.test(value) ? null : value
}

/**
 * 给一个网址带上“回去的地址”。地址不安全或没有时，原样返回这个网址。
 * @param href 要去的地方，例如 /login
 * @param returnTo 办完之后回到哪里
 */
export function withReturnTo(href: string, returnTo: string | null | undefined): string {
  const safe = sanitizeReturnTo(returnTo)
  if (safe === null) {
    return href
  }
  return `${href}${href.includes('?') ? '&' : '?'}${RETURN_TO_PARAMETER}=${encodeURIComponent(safe)}`
}

/**
 * 取出一个完整网址里“路径加参数”的部分，作为之后回来的地址。
 * @param url 完整的请求网址
 */
export function locationOf(url: string): string {
  const parsed = new URL(url)
  return `${parsed.pathname}${parsed.search}`
}
