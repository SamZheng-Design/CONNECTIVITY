/**
 * 哪个动作需要哪个认证级别。对应 docs/PRE-SETTING.md 第 3.3 节的级别表，全站只有这一份。
 *
 * 负责：动作的清单、每个动作要求的最低级别、够不够的判断。
 * 不负责：不够的时候怎么办（把人带去登录或认证，见 src/platform/gate.ts）；
 *         在项目里是什么身份（权限的第三层，积木 B05）。
 */
import { meetsLevel } from './levels'
import type { AccessLevel } from './levels'

/** 受级别约束的动作，以及各自要求的最低级别。新增一个受约束的动作时在这里加一行。 */
export const ACTION_LEVELS = {
  'project.follow': 'registered',
  'project.discuss': 'registered',
  'plaza.post': 'registered',
  'project.create': 'verified',
  'proposal.confirm': 'verified',
  'marketplace.view_detail': 'verified',
  'funding.subscribe': 'verified',
  // 评价会留在对方的公开名片上，而且删不掉。能留下这种痕迹的人，
  // 自己也得是实名的——匿名的人砸别人的声誉，代价不对等。
  'rating.give': 'verified',
  'contract.sign': 'onboarded',
  'funding.pay': 'onboarded',
  'payout.receive': 'onboarded'
} as const satisfies Record<string, AccessLevel>

/** 一个受级别约束的动作。 */
export type GatedAction = keyof typeof ACTION_LEVELS

/** 动作的中文名称，写给用户看。 */
export const ACTION_LABELS: Record<GatedAction, string> = {
  'project.follow': '关注项目',
  'project.discuss': '在项目里评论和讨论',
  'plaza.post': '在广场发供需帖',
  'project.create': '发起项目',
  'proposal.confirm': '确认方案',
  'marketplace.view_detail': '看 Marketplace 上项目的详情',
  'funding.subscribe': '认购',
  'rating.give': '评价共事过的人',
  'contract.sign': '签约',
  'funding.pay': '出资',
  'payout.receive': '收款'
}

/** 全部受约束的动作，按登记的先后。 */
export const GATED_ACTIONS = Object.keys(ACTION_LEVELS) as GatedAction[]

/** 一个动作要求的最低级别。 */
export function requiredLevelFor(action: GatedAction): AccessLevel {
  return ACTION_LEVELS[action]
}

/**
 * 这个级别能不能做这个动作。
 * @param level 访问者现在的级别：没登录是访客，登录后是他当前代表的主体的级别
 */
export function canPerform(level: AccessLevel, action: GatedAction): boolean {
  return meetsLevel(level, ACTION_LEVELS[action])
}

/** 刚好从这个级别开始可以做的动作。用来说明“到了这一级，多了什么”。 */
export function actionsUnlockedAt(level: AccessLevel): GatedAction[] {
  return GATED_ACTIONS.filter((action) => ACTION_LEVELS[action] === level)
}
