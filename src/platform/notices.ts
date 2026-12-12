/**
 * 办完一件事、跳到下一页之后，在页面顶部显示一句结果：这件事的通用做法。
 *
 * 做法是在跳转的网址上带一个参数 notice，值是一个名字；页面拿这个名字去自己的表里取话。
 * 页面只显示表里有的话，所以别人改写这个参数也没法让页面显示任意文字。
 *
 * 负责：参数的名字；按名字从表里取；把名字拼到网址上。
 * 不负责：每个功能有哪些话（见各功能的 notices.ts）。
 */

/** 网址参数的名字。 */
export const NOTICE_PARAMETER = 'notice'

/**
 * 按名字从一张表里取一条提示。
 * @param table 这个功能的全部提示
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function pickNotice<Message>(
  table: Readonly<Record<string, Message>>,
  key: string | undefined
): Message | null {
  return key !== undefined && Object.hasOwn(table, key) ? (table[key] ?? null) : null
}

/** 给一个网址带上提示的名字。 */
export function appendNotice(href: string, key: string): string {
  return `${href}${href.includes('?') ? '&' : '?'}${NOTICE_PARAMETER}=${encodeURIComponent(key)}`
}
