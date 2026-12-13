/**
 * 项目功能里，办完一件事、跳到下一页之后，在页面顶部显示的那句结果。
 * 通用的做法见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  created: {
    tone: 'success',
    title: '项目已建立，现在是草稿。',
    text: '只有你看得到。补齐背景和角色之后，在右边发布出去。'
  },
  published: {
    tone: 'success',
    title: '项目已发布，进入组局。',
    text: '接下来在线下谈，谈定的结果由你录成方案版本。'
  },
  applied: { tone: 'success', title: '申请已提交。', text: '发起方审批之后，你会成为项目成员。' },
  followed: { tone: 'success', title: '已关注。', text: '这个项目会出现在你个人主页的看板上。' },
  joined: { tone: 'success', title: '已加入这个项目。', text: '你现在看得到项目的全部内容。' },
  reviewed: { tone: 'success', title: '已处理这份申请。' },
  advanced: { tone: 'success', title: '项目已推进到下一阶段。' },
  terminated: {
    tone: 'warning',
    title: '项目已终止。',
    text: '记录保留、可查，不再接受任何操作。'
  },
  invited: {
    tone: 'success',
    title: '邀请链接已生成。',
    text: '把它发给对方，对方打开就能加入，不用再审批。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type ProjectNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveProjectNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}

/** 一次动作没办成时，写给用户的那句话。 */
export const PROJECT_FAILURES = {
  not_found: { tone: 'error', title: '没有找到这个项目。' },
  not_allowed: {
    tone: 'error',
    title: '你现在不能做这件事。',
    text: '可能是项目的阶段变了，或者你在这个项目里的身份不允许。刷新页面看看。'
  },
  conflict: {
    tone: 'warning',
    title: '这件事刚才已经被办过了。',
    text: '可能是另一个人同时也做了同样的操作。结果见页面上的内容。'
  },
  invite_unusable: {
    tone: 'error',
    title: '这个邀请链接不能用了。',
    text: '它可能已经被收回、过期，或者次数用完了。向发起方要一条新的。'
  },
  template_unusable: {
    tone: 'error',
    title: '选的模板不能用来发起项目。',
    text: '项目只能依据已发布的模板版本。草稿随时会变，不能作为依据。'
  }
} as const satisfies Record<string, NoticeMessage>
