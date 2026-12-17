/**
 * 上架审核与内容管理里，办完一件事、跳回列表之后，在页面顶部显示的那句结果。
 * 通用的做法见 src/platform/notices.ts；这里只是这两个栏目的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  listing_removed: {
    tone: 'success',
    title: '已从 Marketplace 拿下来。',
    text: '项目本身照常运行：成员进得去，合约、台账、分账都不受影响。只是不再出现在对外的募资列表里。'
  },
  listing_restored: {
    tone: 'success',
    title: '已放回 Marketplace。',
    text: '下架记录留着，看得出它被拿下来过、为什么拿的。'
  },
  post_removed: {
    tone: 'success',
    title: '已从广场拿下来。',
    text: '这不等于发帖人自己关了帖子——两件事分开记，发帖人看得出是平台做的。'
  },
  post_restored: {
    tone: 'success',
    title: '已放回广场。',
    text: '帖子回到发帖人原来留下的状态：他关着的还是关着的。'
  },
  no_change: {
    tone: 'warning',
    title: '这一次什么都没改。',
    text: '它本来就是这个状态了。可能是另一位运营人员刚刚处理过。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type ModerationNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveModerationNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}
