/**
 * 经营账里，一个参数在账上是什么位置。
 *
 * 纯定义，不碰数据库，也不碰界面。
 *
 * 生意库的模板参数原本只标了「来源」和「跟着什么变」，没有标「它是收入还是成本」。
 * 不标的话，一堆数字摆在那里算不出任何指标。这一层把它补上。
 */

/**
 * 一个参数在账上算什么。
 *   revenue 营业收入的一项，例如课时收入、场租收入
 *   cost    成本的一项，例如房租、教练课时费、水电
 *   scale   规模本身，不进收入也不进成本，但别的参数跟着它变，例如场地数、教练人数
 *   info    只是写在那里给人看的，不参与计算，例如「合同到期日」
 */
export const PARAMETER_FLOWS = ['revenue', 'cost', 'scale', 'info'] as const
export type ParameterFlow = (typeof PARAMETER_FLOWS)[number]

export const PARAMETER_FLOW_LABELS: Record<ParameterFlow, string> = {
  revenue: '收入',
  cost: '成本',
  scale: '规模',
  info: '备注'
}

/** 这一类在账上怎么回事，写在页面上让人一眼看懂。 */
export const PARAMETER_FLOW_HINTS: Record<ParameterFlow, string> = {
  revenue: '进营业收入。',
  cost: '从营业收入里扣掉。房东的租金、教练的课时费都在这里。',
  scale: '规模本身，不进收入也不进成本。改了它，跟着它变的收入和成本一起变。',
  info: '只是记在账上给人看，不参与计算。'
}

export function isParameterFlow(value: string): value is ParameterFlow {
  return (PARAMETER_FLOWS as readonly string[]).includes(value)
}

/**
 * 这个参数和模板的关系（核心规则 R10 的后半句）。
 *   inherited 沿用模板给的值，没动过
 *   modified  在模板的基础上改过
 *   added     模板里没有，这个项目自己加的
 */
export const PARAMETER_ORIGINS = ['inherited', 'modified', 'added'] as const
export type ParameterOrigin = (typeof PARAMETER_ORIGINS)[number]

export const PARAMETER_ORIGIN_LABELS: Record<ParameterOrigin, string> = {
  inherited: '沿用模板',
  modified: '已修改',
  added: '本项目新增'
}

export function isParameterOrigin(value: string): value is ParameterOrigin {
  return (PARAMETER_ORIGINS as readonly string[]).includes(value)
}
