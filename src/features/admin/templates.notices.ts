/**
 * 模板管理里，办完一件事、跳到下一页之后，在页面顶部显示的那句结果。
 * 通用的做法见 src/platform/notices.ts；这里只是模板管理这一摊的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  sector_created: { tone: 'success', title: '行业已新建。' },
  bu_created: { tone: 'success', title: '业务已新建。' },
  sbu_created: { tone: 'success', title: '店型已新建。' },
  draft_created: {
    tone: 'success',
    title: '草稿已新建。',
    text: '先把建议参数和默认角色填好，再发布。发布之后这一版就固定了。'
  },
  quantity_added: {
    tone: 'success',
    title: '规模项已加入。',
    text: '下面加参数时，可以让它跟着这个规模项变。'
  },
  quantity_removed: { tone: 'success', title: '规模项已删除。' },
  parameter_added: { tone: 'success', title: '参数已加入。' },
  parameter_removed: { tone: 'success', title: '参数已删除。' },
  role_added: { tone: 'success', title: '角色已加入。' },
  role_removed: { tone: 'success', title: '角色已删除。' },
  debt_terms_set: { tone: 'success', title: '债权的条款定好了。' },
  debt_terms_cleared: { tone: 'success', title: '这一版不设债权了。' },
  share_terms_set: { tone: 'success', title: '收入分成的条款定好了。' },
  share_terms_cleared: { tone: 'success', title: '这一版不设收入分成了。' },
  published: {
    tone: 'success',
    title: '已发布。',
    text: '这一版的内容从现在起固定不变。要改只能基于它另起一版，已经按它发起的项目不受影响。'
  },
  retired: {
    tone: 'success',
    title: '已停用。',
    text: '新项目选不到这一版了。已经引用它的项目照旧。'
  },
  discarded: { tone: 'success', title: '草稿已丢弃。' }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type TemplateNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveTemplateNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}

/** 一次维护动作没办成时，写给用户的那句话。 */
export const TEMPLATE_FAILURES = {
  not_found: { tone: 'error', title: '没有找到要操作的内容。', text: '它可能刚刚被别人删掉了。' },
  duplicate: {
    tone: 'error',
    title: '名称或网址片段已经被占用。',
    text: '同一层里的网址片段不能重复。换一个再试。'
  },
  draft_exists: {
    tone: 'warning',
    title: '这个店型已经有一份草稿了。',
    text: '同一个店型同一时间只能有一份草稿。先把它发布或者丢弃。'
  },
  not_draft: {
    tone: 'warning',
    title: '这一版不是草稿，内容改不动。',
    text: '模板版本一经发布就固定了。要改请另起一版。'
  },
  no_roles: {
    tone: 'warning',
    title: '一个角色都没有，不能发布。',
    text: '模板的用处就是给项目一套默认角色。至少加一个再发布。'
  },
  not_published: {
    tone: 'warning',
    title: '只有已发布的版本才能停用。',
    text: '草稿请直接丢弃。'
  },
  duplicate_key: {
    tone: 'error',
    title: '这一版里已经有一个标识相同的规模项。',
    text: '标识在同一版里不能重复。换一个再试。'
  },
  unknown_quantity: {
    tone: 'error',
    title: '要跟着变的那个规模项不在这一版里。',
    text: '先把规模项加上，或者选「不随规模变」。'
  },
  quantity_in_use: {
    tone: 'warning',
    title: '还有参数跟着这个规模项变，删不掉。',
    text: '先把那几条参数删掉，再删这个规模项。'
  },
  rights_conflict: {
    tone: 'warning',
    title: '债权不能和收入分成、股权合在同一份投资里。',
    text: '借的钱要还，买股权和分成的钱不退，各有各的协议。要两样都有，分成两个角色。'
  }
} as const satisfies Record<string, NoticeMessage>
