/**
 * 项目页 · 方案办完一件事之后，在页面顶部显示的那句结果。
 * 通用做法见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  published: {
    tone: 'success',
    title: '方案发布出去了。',
    text: '这一版从现在起冻住，改不了了——要改就再出一版。各成员的确认重新开始。'
  },
  confirmed: {
    tone: 'success',
    title: '记下你的确认了。',
    text: '确认是一个事实，记下就撤不回。改主意了就等发起方出新版本，在新版本上不确认。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type ProposalNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveProposalNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}

/** 一次动作没办成时，写给用户的那句话。 */
export const PROPOSAL_FAILURES = {
  not_found: {
    tone: 'error',
    title: '没找到要操作的那一版。',
    text: '可能发起方刚发布了新的一版。刷新一下再试。'
  },
  not_allowed: {
    tone: 'error',
    title: '你发布不了方案版本。',
    text: '条款是线下谈定的，由发起方录入并发布。你看得到全部，也确认得了，但改不了（R13）。'
  },
  nothing_to_publish: {
    tone: 'warning',
    title: '这个项目还没有角色，没什么可确认的。',
    text: '先去「生意」那一页把有哪几方、各自怎么拿钱定下来，再回来发布方案。'
  },
  not_ready: {
    tone: 'warning',
    title: '投资权益还没有填齐，这一版先发不了。',
    text: '去「生意」那一页的「投资权益」里补齐。'
  },
  already_confirmed: {
    tone: 'warning',
    title: '这一件你已经认过了。',
    text: '同一个人对同一版的同一件事只确认一次。'
  },
  invalid: {
    tone: 'error',
    title: '有几栏还没填对。',
    text: '下面标红的地方改一下再提交。'
  }
} as const satisfies Record<string, NoticeMessage>
