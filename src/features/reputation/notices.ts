/**
 * 互评成功与失败时给人看的话。
 *
 * 写法和别处一致：说清**发生了什么**、以及**下一步该怎么办**。
 */
import type { NoticeMessage } from '../../design/ui/Notice'

/** 成功之后跳转时带上的记号。 */
export const REPUTATION_NOTICES = {
  rated: {
    tone: 'success',
    title: '评价记下了。',
    text: '它会出现在对方的公开名片上。改主意了可以改星数——但删不掉，和台账一个道理。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 失败时给人看的话。键和 service 返回的 status 一一对应。 */
export const REPUTATION_FAILURES = {
  not_found: {
    tone: 'warning',
    title: '没找到这个人。',
    text: '他可能已经不在这个项目里了。刷新一下这一页看看现在还有谁。'
  },
  not_allowed: {
    tone: 'warning',
    title: '这个评价你做不了。',
    text: '自己评不了自己。评价要有依据，依据来自共事——自评没有依据。'
  },
  not_a_participant: {
    tone: 'warning',
    title: '这个人在这个项目里没有承担角色。',
    text: '只有真的做过事的人才评得了。只进来看看的关注者不在评价范围里——他没做过事，评什么。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 跳转回来时把记号还原成一条提示。认不出来就不显示。 */
export function resolveReputationNotice(key: string | undefined): NoticeMessage | null {
  if (key === undefined) {
    return null
  }
  return key in REPUTATION_NOTICES ? REPUTATION_NOTICES[key as keyof typeof REPUTATION_NOTICES] : null
}
