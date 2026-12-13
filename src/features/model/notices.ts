/**
 * 项目页·生意办完一件事之后，在页面顶部显示的那句结果。
 * 通用做法见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  applied: {
    tone: 'success',
    title: '已经把这一版抄一份进来了。',
    text: '从现在起两边各走各的：模型改版不动这个项目，你在这里改数也不会回头改模型。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type ModelNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveModelNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}

/** 一次动作没办成时，写给用户的那句话。 */
export const MODEL_FAILURES = {
  not_found: { tone: 'error', title: '没有找到这个项目。' },
  not_allowed: {
    tone: 'error',
    title: '你改不了这个项目的模型。',
    text: '条款是线下谈定的，由发起方录进来。你看得到，但改不了。'
  },
  already_filled: {
    tone: 'warning',
    title: '这个项目已经有内容了。',
    text: '套用模型只能在空项目上做一次。要换一套，先把现有的量、参数和角色删掉。'
  },
  template_unusable: {
    tone: 'error',
    title: '选的这一版不能用。',
    text: '只能套用已发布的版本。草稿随时会变，不能作为依据。'
  }
} as const satisfies Record<string, NoticeMessage>
