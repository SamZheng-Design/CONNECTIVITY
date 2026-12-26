/**
 * 项目状态：平台的状态机上，一个项目现在走到了哪个状态。全站只有这一份。
 *
 * 阶段（./stages.ts）说的是「现在在办哪一步」，状态说的是「已经过了哪个关口」。
 * 平台的状态机是：共创 → 方案就绪 → 投资参与确认 → 投入落地 → 经营 → 完成，另有终止。
 * 中间三个是关口，各有各的证据，是三件不同的事（docs/PRE-SETTING.md 第 4.1 节）：
 *   方案就绪       非资金各方都确认了各自的责任
 *   投资参与确认   出资的人确认了金额和条件
 *   投入落地       合约生效、投入全部到位
 *
 * 负责：这条线上六个状态的先后和名称；主线上八个阶段各自落在哪个状态上；给人看的那句话。
 * 不负责：阶段怎么走、门开不开（见 ./stages.ts、./gates.ts）。
 *         状态只由阶段推出来，不另外判断，也不另外存，所以它不会和阶段对不上。
 *
 * 对应关系照「进入每个阶段要满足什么」来（./gates.ts）：过了哪道门，就到了哪个状态。
 *   草稿、组局、确认   共创。确认阶段里各方还在表态；全部确认完、推进之后才是方案就绪
 *   募资               方案就绪。进募资要全员确认、非资金角色都有人承担
 *   签约、到位         投资参与确认。进签约要每个角色都有人、认购已经停止、全员确认
 *   运营               经营。进运营要合约签完、投入全部核验，这一步同时跨过「投入落地」
 *   结束               完成
 * 所以没有哪个阶段停在「投入落地」上；募资被跳过时，「方案就绪」也是一步跨过。
 *
 * 已终止的项目不在这条线上：平台状态机里的「终止」就是「已终止」这个阶段本身，不用再对一遍。
 *
 * 这个文件只引用同目录的阶段表：纯计算，可以单独测。
 */
import type { ProjectStage } from './stages'

/** 这条线上的六个状态，按先后排列。 */
export const PROJECT_STATE_LINE = [
  'co_creating',
  'plan_ready',
  'investment_confirmed',
  'inputs_landed',
  'operating',
  'completed'
] as const

export type ProjectState = (typeof PROJECT_STATE_LINE)[number]

/** 主线上的阶段：除了「已终止」之外的八个。 */
export type MainLineStage = Exclude<ProjectStage, 'terminated'>

export const PROJECT_STATE_LABELS: Record<ProjectState, string> = {
  co_creating: '共创',
  plan_ready: '方案就绪',
  investment_confirmed: '投资参与确认',
  inputs_landed: '投入落地',
  operating: '经营',
  completed: '完成'
}

/** 到了这个状态意味着什么。既用来说「现在是什么」，也用来说「下一个要什么」。 */
const MEANINGS: Record<ProjectState, string> = {
  co_creating: '发起方在搭这门生意、找人、谈条件',
  plan_ready: '非资金各方都确认了各自的责任',
  investment_confirmed: '出资的人确认了金额和条件',
  inputs_landed: '合约生效、投入全部到位',
  operating: '投入已经落地，按期结算、分配',
  completed: '最后一期结完，账上的钱分完'
}

const STATE_OF_STAGE: Record<MainLineStage, ProjectState> = {
  draft: 'co_creating',
  forming: 'co_creating',
  confirming: 'co_creating',
  funding: 'plan_ready',
  signing: 'investment_confirmed',
  funded: 'investment_confirmed',
  operating: 'operating',
  closed: 'completed'
}

/** 项目在这个阶段时，落在平台的哪个状态上。 */
export function projectStateOf(stage: MainLineStage): ProjectState {
  return STATE_OF_STAGE[stage]
}

/**
 * 给人看的那句话：现在是哪个状态、它意味着什么；后面还有状态时，下一个是什么。
 * 写给项目页上「项目状态」那一行用。
 */
export function describeProjectState(state: ProjectState): string {
  const now = `现在是「${PROJECT_STATE_LABELS[state]}」：${MEANINGS[state]}。`
  const next = PROJECT_STATE_LINE[PROJECT_STATE_LINE.indexOf(state) + 1]
  return next === undefined ? now : `${now}下一个是「${PROJECT_STATE_LABELS[next]}」：${MEANINGS[next]}。`
}
