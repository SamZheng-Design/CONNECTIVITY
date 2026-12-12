/**
 * 认证功能里，办完一件事、跳到下一页之后，在页面顶部显示的那句结果。
 * 通用的做法（网址参数、只认表里有的名字）见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  submitted: {
    tone: 'success',
    title: '认证申请已提交。',
    text: '运营人员审核之后，结果会显示在这一页上。审核期间不需要再做什么。'
  },
  operator_added: {
    tone: 'success',
    title: '经办人已授权。',
    text: '对方下次打开页面时，身份菜单里就有这家企业。'
  },
  operator_removed: { tone: 'success', title: '经办人已撤销。' }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type VerifyNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveVerifyNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}
