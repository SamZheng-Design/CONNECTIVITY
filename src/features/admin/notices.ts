/**
 * 运营后台里，办完一件事、跳到下一页之后，在页面顶部显示的那句结果。
 * 通用的做法见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  approved: { tone: 'success', title: '已通过。', text: '这个身份现在是“已实名”级别。' },
  rejected: {
    tone: 'success',
    title: '已驳回。',
    text: '申请人会在认证页上看到驳回的原因，可以改了资料再提交。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type AdminNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveAdminNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}
