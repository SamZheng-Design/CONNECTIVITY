/**
 * 生意库里各种取值的叫法和形状，页面和后台共用这一份。
 *
 * 负责：模板版本的状态、参数的来源、角色的类别与收益形式，各自怎么称呼、用哪种图形标记。
 * 不负责：这些取值本身能不能存进数据库（那是 migrations/0006_library.sql 的 CHECK）。
 *
 * 状态一律靠形状区分，不靠颜色（docs/WORKFLOW.md 第 4 节）。
 */
import type { MarkShape } from '../../design/ui/Mark'

/** 模板版本的状态。 */
export const TEMPLATE_STATUSES = ['draft', 'published', 'retired'] as const
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number]

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  draft: '草稿',
  published: '已发布',
  retired: '已停用'
}

export const TEMPLATE_STATUS_SHAPES: Record<TemplateStatus, MarkShape> = {
  draft: 'half',
  published: 'solid',
  retired: 'cross'
}

/** 网址参数里拿到的字符串是不是一个模板状态。 */
export function isTemplateStatus(value: string): value is TemplateStatus {
  return (TEMPLATE_STATUSES as readonly string[]).includes(value)
}

/** 经营账参数的来源。核心规则 R10：每个参数都要标明来源，待补的不当作零。 */
export const PARAMETER_SOURCES = ['fact', 'reference', 'assumption', 'todo'] as const
export type ParameterSource = (typeof PARAMETER_SOURCES)[number]

export const PARAMETER_SOURCE_LABELS: Record<ParameterSource, string> = {
  fact: '事实',
  reference: '外部参考',
  assumption: '假设',
  todo: '待补'
}

export function isParameterSource(value: string): value is ParameterSource {
  return (PARAMETER_SOURCES as readonly string[]).includes(value)
}

/** 参数值的形式。money 的值存在 amount_cents 里，其余存在 value_text 里。 */
export const PARAMETER_KINDS = ['money', 'percent', 'count', 'text'] as const
export type ParameterKind = (typeof PARAMETER_KINDS)[number]

export const PARAMETER_KIND_LABELS: Record<ParameterKind, string> = {
  money: '金额',
  percent: '百分比',
  count: '数量',
  text: '文字'
}

export function isParameterKind(value: string): value is ParameterKind {
  return (PARAMETER_KINDS as readonly string[]).includes(value)
}

/** 角色的类别。 */
export const ROLE_CATEGORIES = ['capital', 'labor', 'resource', 'coordination'] as const
export type RoleCategory = (typeof ROLE_CATEGORIES)[number]

export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  capital: '资金',
  labor: '劳动',
  resource: '资源',
  coordination: '统筹'
}

/** 每一类角色举个例子，填表的人照着对号入座。 */
export const ROLE_CATEGORY_HINTS: Record<RoleCategory, string> = {
  capital: '出钱的：投资人、债权人。',
  labor: '出力的：教练、店长、前台、场务。',
  resource: '出资源的：房东（场地）、渠道方、设备提供方。',
  coordination: '牵头把事办成的：发起方。统筹本身也是一个角色，与其他角色并排，条款对成员公开。'
}

export function isRoleCategory(value: string): value is RoleCategory {
  return (ROLE_CATEGORIES as readonly string[]).includes(value)
}

/** 结算模式。recurring 按月反复结算（长期经营）；one_off 一次性结清（单次项目，例如一场演出）。 */
export const SETTLEMENT_MODES = ['recurring', 'one_off'] as const
export type SettlementMode = (typeof SETTLEMENT_MODES)[number]

export const SETTLEMENT_MODE_LABELS: Record<SettlementMode, string> = {
  recurring: '按月结算',
  one_off: '一次性结清'
}

export function isSettlementMode(value: string): value is SettlementMode {
  return (SETTLEMENT_MODES as readonly string[]).includes(value)
}

/**
 * 角色在哪一段结算。
 *   cost         在算出可分配收入之前结算：房东、教练、员工。
 *   distribution 从可分配收入里分：投资人、发起方。
 * 两段加起来等于营业收入，不多不少。
 */
export const ROLE_STAGES = ['cost', 'distribution'] as const
export type RoleStage = (typeof ROLE_STAGES)[number]

export const ROLE_STAGE_LABELS: Record<RoleStage, string> = {
  cost: '成本段',
  distribution: '分配段'
}

/** 这一段是怎么回事，写在页面上让人一眼看懂。 */
export const ROLE_STAGE_HINTS: Record<RoleStage, string> = {
  cost: '在算出可分配收入之前结算。房东、教练、员工都在这一段：他们也在平台上签约，每月从项目账户收钱。',
  distribution: '从可分配收入里分。投资人、发起方在这一段。'
}

export function isRoleStage(value: string): value is RoleStage {
  return (ROLE_STAGES as readonly string[]).includes(value)
}

/**
 * 经营账参数的数量驱动：改了场地数、营业时长、教练人数之后，哪些参数跟着变。
 * 没有它，发起项目时改一个场地数，成本不会跟着动。
 */
export const PARAMETER_DRIVERS = ['none', 'courts', 'hours', 'coaches', 'area', 'revenue', 'volume'] as const
export type ParameterDriver = (typeof PARAMETER_DRIVERS)[number]

export const PARAMETER_DRIVER_LABELS: Record<ParameterDriver, string> = {
  none: '不随规模变',
  courts: '随场地数',
  hours: '随营业时长',
  coaches: '随教练人数',
  area: '随租赁面积',
  revenue: '随营业收入',
  volume: '随业务量'
}

export function isParameterDriver(value: string): value is ParameterDriver {
  return (PARAMETER_DRIVERS as readonly string[]).includes(value)
}

/** 收益形式。四种，见 docs/PRE-SETTING.md 第 13 节 D7。 */
export const ROLE_REWARDS = ['fixed', 'revenue_share', 'debt', 'equity'] as const
export type RoleReward = (typeof ROLE_REWARDS)[number]

export const ROLE_REWARD_LABELS: Record<RoleReward, string> = {
  fixed: '固定报酬',
  revenue_share: '收入分成',
  debt: '债权（约定回报）',
  equity: '股权（剩余分配）'
}

/**
 * 分配顺序的模板默认值，小的先拿（docs/PRE-SETTING.md 第 13 节 D8）：
 * 固定报酬、债权、收入分成、股权。发起方可以改。
 */
export const DEFAULT_PRIORITY: Record<RoleReward, number> = {
  fixed: 10,
  debt: 20,
  revenue_share: 30,
  equity: 40
}

export function isRoleReward(value: string): value is RoleReward {
  return (ROLE_REWARDS as readonly string[]).includes(value)
}
