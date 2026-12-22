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
  },
  quantity_added: {
    tone: 'success',
    title: '量加好了。',
    text: '接下来可以加收入和成本，让它们跟着这个量变。'
  },
  parameter_added: { tone: 'success', title: '这一项加好了。' },
  role_added: {
    tone: 'success',
    title: '角色加好了。',
    text: '条款先定下来，谁承担这个角色以后再说。'
  },
  quantity_set: {
    tone: 'success',
    title: '规模改好了。',
    text: '跟着它变的收入和成本一起动了；基准值没动。'
  },
  quantity_removed: { tone: 'success', title: '这个量删掉了。' },
  parameter_set: { tone: 'success', title: '金额改好了。' },
  parameter_removed: { tone: 'success', title: '这一项删掉了。' },
  role_set: { tone: 'success', title: '这个角色拿多少改好了。' },
  role_removed: { tone: 'success', title: '角色删掉了。' },
  rights_set: {
    tone: 'success',
    title: '这个角色带的投资权益改好了。',
    text: '试算马上跟着变；结算从下一次核算的那一期起照它算，已经核算过的各期不变。'
  },
  debt_terms_set: {
    tone: 'success',
    title: '债权的条款定好了。',
    text: '所有债权人照这一组条款、按各自的本金算。'
  },
  debt_terms_cleared: { tone: 'success', title: '这个项目不设债权了。' },
  share_terms_set: {
    tone: 'success',
    title: '收入分成的条款定好了。',
    text: '所有带收入分成的角色照这一组条款、按各自的份数算。'
  },
  share_terms_cleared: { tone: 'success', title: '这个项目不设收入分成了。' }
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
  quantity_in_use: {
    tone: 'warning',
    title: '还有参数跟着这个量变，删不掉。',
    text: '先把那几条参数删掉，再删这个量。'
  },
  role_in_use: {
    tone: 'warning',
    title: '这个角色已经在用了，删不掉。',
    text: '已经有人承担它，或者为它发过邀请、开过募资、挂过广场帖子。先把那些处理掉。'
  },
  rights_conflict: {
    tone: 'warning',
    title: '债权不能和收入分成、股权合在同一份投资里。',
    text: '借的钱要还，买股权和分成的钱不退，各有各的协议。要两样都有，分成两个角色。'
  },
  template_unusable: {
    tone: 'error',
    title: '选的这一版不能用。',
    text: '只能套用已发布的版本。草稿随时会变，不能作为依据。'
  },
  invalid: {
    tone: 'error',
    title: '有几栏还没填对。',
    text: '下面标红的地方改一下再提交。已经填的内容都还在。'
  }
} as const satisfies Record<string, NoticeMessage>
