/**
 * 「各方」这一页办完一件事之后，在页面顶部显示的那句结果。
 * 通用做法见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  assigned: {
    tone: 'success',
    title: '记下了：这一方承担这个角色。',
    text: '条款没有变——变的只是这一项由谁来分。要改条款得回「生意」那一页。'
  },
  units_changed: {
    tone: 'success',
    title: '份数改好了。',
    text: '这个角色这一项的总额没变，只是几方之间的比例变了。'
  },
  removed: {
    tone: 'success',
    title: '已经把这一方从这个角色上去掉了。',
    text: '角色和条款都还在，只是这一项暂时没有人承担。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type RolesNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveRolesNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}

/** 一次动作没办成时，写给用户的那句话。 */
export const ROLES_FAILURES = {
  not_found: {
    tone: 'error',
    title: '没找到要改的那一条。',
    text: '可能这个角色或这一方刚被人改过。刷新一下再试。'
  },
  not_allowed: {
    tone: 'error',
    title: '你改不了这个项目的各方。',
    text: '谁承担哪个角色由发起方录入——条款和人选都是线下谈定的，线上只是如实记下来（R13）。'
  },
  duplicate: {
    tone: 'warning',
    title: '这一方已经在这个角色上了。',
    text: '同一个人在同一个角色上只占一行。要改他占多少，改那一行的份数就行。'
  },
  invalid: {
    tone: 'error',
    title: '有几栏还没填对。',
    text: '下面标红的地方改一下再提交。'
  }
} as const satisfies Record<string, NoticeMessage>
