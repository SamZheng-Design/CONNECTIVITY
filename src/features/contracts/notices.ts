/**
 * 项目页 · 合约办完一件事之后，在页面顶部显示的那句结果。
 * 通用做法见 src/platform/notices.ts；这里只是本功能的那张表。
 */
import type { NoticeMessage } from '../../design/ui/Notice'
import { pickNotice } from '../../platform/notices'

const NOTICES = {
  generated: {
    tone: 'success',
    title: '合约生成好了。',
    text: '一行参与一份合约：同一个人兼两个角色就是两份，分开签。各方现在可以签自己那一份了。'
  },
  signed: {
    tone: 'success',
    title: '这一份签好了。',
    text: '签署之后它就定了：发起方也改不动，要变更得走授权流程。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 可以用的提示的名字。 */
export type ContractNoticeKey = keyof typeof NOTICES

/**
 * 按名字取一条提示。
 * @param key 网址参数里的值
 * @returns 表里没有这个名字时返回 null
 */
export function resolveContractNotice(key: string | undefined): NoticeMessage | null {
  return pickNotice<NoticeMessage>(NOTICES, key)
}

/** 一次动作没办成时，写给用户的那句话。 */
export const CONTRACT_FAILURES = {
  not_found: {
    tone: 'error',
    title: '没找到这一份合约。',
    text: '可能发起方刚按新方案重出了合约。刷新一下再试。'
  },
  not_allowed: {
    tone: 'error',
    title: '这一份不是你的，你签不了。',
    text: '合约只能由当事方本人签署。发起方权限再大也不能替别人签字。'
  },
  no_proposal: {
    tone: 'warning',
    title: '还没有发布过方案，生成不了合约。',
    text: '合约的经济条款取自方案版本（R6）。先去「方案」那一页发布一版，再回来生成。'
  },
  nothing_to_generate: {
    tone: 'info',
    title: '没有需要新生成的合约。',
    text: '当前这一版方案下，每一行参与都已经有合约了。'
  },
  already_signed: {
    tone: 'warning',
    title: '这一份已经签过了。',
    text: '签署之后不能重签，也不能撤销。'
  },
  superseded: {
    tone: 'warning',
    title: '方案已经出了新版，这一份是照旧方案出的，签不了。',
    text: '合约的条款取自方案版本（R6）。等发起方按新方案重新生成合约，再签新的那一份。'
  }
} as const satisfies Record<string, NoticeMessage>
