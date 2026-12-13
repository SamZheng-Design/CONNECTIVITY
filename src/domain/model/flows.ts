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
 *   revenue    营业收入的一项，例如课时收入、场租收入、票房、赞助
 *   cost       成本的一项，例如房租、教练课时费、艺人秀费、场租、制作费
 *   investment 一次性投入，例如建店投入、设备款。它不进当期损益，但要占用资金
 *   info       只是写在那里给人看的，不参与计算，例如「合同到期日」
 *
 * 规模本身不在这里：它是「量」，见 quantities.ts。
 * 原先把规模混在参数里，既要当数字又要当计量项，两头不是。
 */
export const PARAMETER_FLOWS = ['revenue', 'cost', 'investment', 'info'] as const
export type ParameterFlow = (typeof PARAMETER_FLOWS)[number]

export const PARAMETER_FLOW_LABELS: Record<ParameterFlow, string> = {
  revenue: '收入',
  cost: '成本',
  investment: '一次性投入',
  info: '备注'
}

/** 这一类在账上怎么回事，写在页面上让人一眼看懂。 */
export const PARAMETER_FLOW_HINTS: Record<ParameterFlow, string> = {
  revenue: '进营业收入。',
  cost: '从营业收入里扣掉。房东的租金、教练的课时费、艺人的秀费都在这里。',
  investment: '开门之前就要花出去的钱。不进当期损益，但要有人先垫上。',
  info: '只是记在账上给人看，不参与计算。'
}

export function isParameterFlow(value: string): value is ParameterFlow {
  return (PARAMETER_FLOWS as readonly string[]).includes(value)
}

/**
 * 这个参数和它抄来的那一版模型的关系（核心规则 R10 的后半句）。
 *
 * 项目 apply 一个 SBU 时是把模型抄一份过来，之后各走各的。
 * 这个标记让人一眼看出「标准假设 → 本案」改了哪几项。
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

/**
 * 参数的来源（核心规则 R10 的前半句）。标着「待补」的不当作零。
 */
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
