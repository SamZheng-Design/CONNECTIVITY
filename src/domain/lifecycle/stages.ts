/**
 * 项目的阶段，以及阶段之间怎么走。对应 docs/PRE-SETTING.md 第 4 节，全站只有这一份。
 *
 * 负责：九个阶段的先后、中文名称、一句话说明、卡片上的主数字说的是什么、能不能从这一步走到那一步。
 * 不负责：谁有权推进（见 ./actions.ts）；数据库怎么存（见 src/features/projects/repo.ts）。
 *
 * 这个文件不引用任何其他目录：它是纯计算，可以单独测，也可以给浏览器里的交互块用。
 */

/** 项目的阶段，按先后排列。 */
export const PROJECT_STAGES = [
  'draft',
  'forming',
  'confirming',
  'funding',
  'signing',
  'funded',
  'operating',
  'closed',
  'terminated'
] as const

export type ProjectStage = (typeof PROJECT_STAGES)[number]

/** 正常往前走的那条主线，不含“已终止”。 */
export const MAIN_LINE: ProjectStage[] = [
  'draft',
  'forming',
  'confirming',
  'funding',
  'signing',
  'funded',
  'operating',
  'closed'
]

export const STAGE_LABELS: Record<ProjectStage, string> = {
  draft: '草稿',
  forming: '组局',
  confirming: '确认',
  funding: '募资',
  signing: '签约',
  funded: '到位',
  operating: '运营',
  closed: '结束',
  terminated: '已终止'
}

/** 这个阶段在做什么，一句话。写给项目页上的阶段条用。 */
export const STAGE_SUMMARIES: Record<ProjectStage, string> = {
  draft: '发起方在补全模型、背景和角色。还没有公开，别人看不到。',
  forming: '承接线下谈判。成员看资料、试算、讨论；发起方邀请、审批、把谈定的结果录成方案。',
  confirming: '发起方发布了一个方案版本，各成员逐人确认“认可事”和“认可利”。',
  funding: '资金角色开放认购，按角色总量封顶，先到先得。这一步可以跳过。',
  signing: '系统按方案版本为每个参与生成一张合约，各方查看并签署自己的那一张。',
  funded: '出资方出资，非现金贡献方标记交付，发起方核验。',
  operating: '按结算期走账：汇集经营数据、核对、按合约核算、各方确认、执行分配。',
  closed: '合作期满并完成最后一期结算。总账可查。',
  terminated: '项目已终止。记录保留、可查，不再接受任何操作。'
}

/** 卡片上的主数字说的是什么（第 4.1 节的“卡片主数字”一列）。 */
export const STAGE_METRIC_LABELS: Record<ProjectStage, string> = {
  draft: '不公开',
  forming: '已有人承担的角色',
  confirming: '已确认的成员',
  funding: '已认购金额',
  signing: '已签合约',
  funded: '已到位金额',
  operating: '已分账期数',
  closed: '累计分配金额',
  terminated: '终止原因'
}

/** 这个阶段的项目算不算“在进行中”：草稿、结束、终止都不算。 */
export function isActive(stage: ProjectStage): boolean {
  return stage !== 'draft' && stage !== 'closed' && stage !== 'terminated'
}

/** 这个阶段还能不能改动。终止和结束之后一律不能（第 4.3 节）。 */
export function isFinal(stage: ProjectStage): boolean {
  return stage === 'closed' || stage === 'terminated'
}

/** 这个阶段的项目有没有可能出现在首页项目流上：要发布过，而且没结束。 */
export function isPublishable(stage: ProjectStage): boolean {
  return stage !== 'draft' && stage !== 'terminated'
}

/** 主线上的第几步，从 1 开始。不在主线上（已终止）时为 null。 */
export function stepOf(stage: ProjectStage): number | null {
  const index = MAIN_LINE.indexOf(stage)
  return index === -1 ? null : index + 1
}

/**
 * 从一个阶段可以走到哪些阶段。
 *
 * 往前是主线的下一步；募资可以跳过（确认之后直接签约）。
 * 往回按第 4.3 节：确认退回组局、募资退回确认、签约退回组局或募资、到位退回签约。
 * 任何没结束的阶段都可以终止。
 */
const NEXT: Record<ProjectStage, ProjectStage[]> = {
  draft: ['forming'],
  // 募资可以跳过：非资金角色全部确认、又没有资金角色时，直接去签约。
  forming: ['confirming'],
  confirming: ['funding', 'signing', 'forming'],
  funding: ['signing', 'confirming'],
  signing: ['funded', 'forming', 'funding'],
  funded: ['operating', 'signing'],
  operating: ['closed'],
  closed: [],
  terminated: []
}

/** 从 from 能不能走到 to。终止是例外：没结束的项目随时可以终止。 */
export function canMoveTo(from: ProjectStage, to: ProjectStage): boolean {
  if (to === 'terminated') {
    return !isFinal(from)
  }
  return NEXT[from].includes(to)
}

/** 从这个阶段可以走到的全部阶段，含终止。 */
export function nextStagesOf(stage: ProjectStage): ProjectStage[] {
  return isFinal(stage) ? [] : [...NEXT[stage], 'terminated']
}

/** 一段文字是不是合法的阶段。用来把数据库里读出的值收窄成类型。 */
export function isProjectStage(value: string): value is ProjectStage {
  return (PROJECT_STAGES as readonly string[]).includes(value)
}
