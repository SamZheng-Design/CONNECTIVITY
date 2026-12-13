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

export function isRoleCategory(value: string): value is RoleCategory {
  return (ROLE_CATEGORIES as readonly string[]).includes(value)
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

export function isRoleReward(value: string): value is RoleReward {
  return (ROLE_REWARDS as readonly string[]).includes(value)
}
