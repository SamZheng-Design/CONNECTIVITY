/**
 * 办完一件事、跳到下一页之后，在页面顶部显示的一句结果。
 *
 * 做法是在跳转的网址上带一个参数 notice，值是下面表里的一个名字。
 * 页面只显示表里有的话，所以别人改写这个参数也没法让页面显示任意文字。
 */
import type { NoticeTone } from '../../design/ui/Notice'

/** 网址参数的名字。 */
export const NOTICE_PARAMETER = 'notice'

/** 页面顶部的一条提示。 */
export type PageNotice = {
  tone: NoticeTone
  title: string
  text?: string
}

const NOTICES = {
  signed_out: { tone: 'success', title: '已退出登录。' },
  welcome: {
    tone: 'success',
    title: '注册成功，已经登录。',
    text: '平台为你建了一个个人身份，称呼暂时是“用户”加手机号后四位，可以在本页下方修改。'
  },
  company_added: {
    tone: 'success',
    title: '企业已添加。',
    text: '你是它的管理员。可以在下面的列表里，或者页头右上角的身份菜单里切换到它。'
  },
  renamed: { tone: 'success', title: '称呼已修改。' }
} as const satisfies Record<string, PageNotice>

/** 可以用的提示的名字。 */
export type NoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveNotice(key: string | undefined): PageNotice | null {
  return key !== undefined && Object.hasOwn(NOTICES, key) ? NOTICES[key as NoticeKey] : null
}

/** 给一个网址带上提示的名字。 */
export function withNotice(href: string, key: NoticeKey): string {
  return `${href}${href.includes('?') ? '&' : '?'}${NOTICE_PARAMETER}=${key}`
}
