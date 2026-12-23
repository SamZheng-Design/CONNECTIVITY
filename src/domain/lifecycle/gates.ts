/**
 * 进入一个阶段要满足什么，以及各阶段里才能办的事（docs/PRE-SETTING.md 第 4.1、4.2 节）。
 *
 * 负责：给定项目现在的实际情况，说出「还差什么所以进不了下一阶段」；
 *       说出募资、合约、到位、结算这四类事分别在哪个阶段才能办。
 * 不负责：这些实际情况怎么查出来（见 src/features/projects/repo.ts）；
 *         从哪个阶段能走到哪个阶段（见 stages.ts）；谁有权推进（见 actions.ts）。
 *
 * 为什么单独一个文件：阶段表（stages.ts）说的是「路怎么连」，这里说的是「门开不开」。
 * 此前只有路没有门——发起方一个人就能把项目一路推到结束，方案没人确认、合约没人签也拦不住。
 *
 * 只管往前走。往回退（见第 4.3 节）是发起方处理意外的出口，不设条件。
 *
 * 这个文件不引用除同目录之外的任何东西：纯计算，可以单独测。
 */
import { MAIN_LINE, STAGE_LABELS } from './stages'
import type { ProjectStage } from './stages'

/** 一个项目现在的实际情况。全是数出来的事实，不含判断。 */
export type StageFacts = {
  /** 有没有一版正在生效的方案。 */
  hasProposal: boolean
  /** 项目里的人：发起方加成员。 */
  memberCount: number
  /** 其中对当前这一版方案做完「认可事」「认可利」两项确认的。 */
  confirmedCount: number
  /** 资金角色有几个。 */
  capitalRoleCount: number
  /** 还没有人承担的角色（含资金角色）。 */
  vacantRoleCount: number
  /** 其中不是资金角色的。 */
  vacantNonCapitalRoleCount: number
  /** 还在接受认购的募资要约。 */
  openOfferCount: number
  /** 一共几行参与。 */
  participationCount: number
  /** 其中还没有「依据当前方案、已签」的合约的。 */
  unsignedParticipationCount: number
  /** 项目账户开了没有。 */
  hasAccount: boolean
  /** 应到位的清单上一共几项。 */
  contributionCount: number
  /** 其中还没有核验的。 */
  unverifiedContributionCount: number
  /** 已经分完的结算期。 */
  settledPeriodCount: number
  /** 开了但还没分完的结算期。 */
  unsettledPeriodCount: number
  /** 还欠着的款有几笔：记了欠款，还没补完，本人也没放弃。 */
  openDebtCount: number
  /** 项目账上现在的钱，整数分。 */
  balanceCents: number
}

/** 从 from 到 to 是不是往前走。 */
function isForward(from: ProjectStage, to: ProjectStage): boolean {
  return MAIN_LINE.indexOf(to) > MAIN_LINE.indexOf(from)
}

/** 方案这一关：有一版方案，而且项目里的人都对它点了头。进募资、进签约都要过。 */
function proposalBlockers(facts: StageFacts): string[] {
  if (!facts.hasProposal) {
    return ['还没有发布方案版本。先在「方案」那一页把谈定的结果发布成一版。']
  }
  const waiting = facts.memberCount - facts.confirmedCount
  return waiting > 0 ? [`还有 ${waiting} 方没有对当前这一版方案做完「认可事」「认可利」两项确认。`] : []
}

/**
 * 进不了下一阶段的原因。空数组就是可以进。
 *
 * 每一句都说得出「差的是什么、差多少」，不写「条件不满足」这种话——
 * 发起方看了要知道下一步去找谁、办什么。
 *
 * @param from 项目现在的阶段
 * @param to 想进入的阶段
 * @param facts 项目现在的实际情况
 */
export function entryBlockers(from: ProjectStage, to: ProjectStage, facts: StageFacts): string[] {
  if (!isForward(from, to)) {
    return []
  }
  const blockers: string[] = []
  if (to === 'confirming') {
    if (!facts.hasProposal) {
      blockers.push('还没有发布方案版本。先在「方案」那一页把谈定的结果发布成一版。')
    }
    if (facts.vacantNonCapitalRoleCount > 0) {
      blockers.push(`还有 ${facts.vacantNonCapitalRoleCount} 个非资金角色没有人承担。`)
    }
  }
  if (to === 'funding') {
    blockers.push(...proposalBlockers(facts))
    if (facts.vacantNonCapitalRoleCount > 0) {
      blockers.push(`还有 ${facts.vacantNonCapitalRoleCount} 个非资金角色没有人承担。`)
    }
    if (facts.capitalRoleCount === 0) {
      blockers.push('这个项目没有资金角色，不需要募资，可以直接进入签约。')
    }
  }
  if (to === 'signing') {
    blockers.push(...proposalBlockers(facts))
    if (facts.vacantRoleCount > 0) {
      blockers.push(`还有 ${facts.vacantRoleCount} 个角色没有人承担。资金角色要先在募资阶段找到出资的人。`)
    }
    if (facts.openOfferCount > 0) {
      blockers.push(`还有 ${facts.openOfferCount} 份募资要约在接受认购。先停止认购，参与的各方才算定下来。`)
    }
  }
  if (to === 'funded') {
    if (facts.participationCount === 0) {
      blockers.push('还没有任何一方承担角色，没有合约可签。')
    }
    if (facts.unsignedParticipationCount > 0) {
      blockers.push(`还有 ${facts.unsignedParticipationCount} 行参与没有签完依据当前方案的合约。`)
    }
  }
  if (to === 'operating') {
    if (!facts.hasAccount) {
      blockers.push('还没有开立项目账户。')
    }
    if (facts.contributionCount === 0) {
      blockers.push('还没有列出各方应到位的清单。')
    }
    if (facts.unverifiedContributionCount > 0) {
      blockers.push(`还有 ${facts.unverifiedContributionCount} 项出资或交付没有核验到位。`)
    }
  }
  if (to === 'closed') {
    if (facts.settledPeriodCount === 0) {
      blockers.push('还没有完成过一期结算。')
    }
    if (facts.unsettledPeriodCount > 0) {
      blockers.push(`还有 ${facts.unsettledPeriodCount} 期结算没有分完。`)
    }
    if (facts.openDebtCount > 0) {
      blockers.push(`还有 ${facts.openDebtCount} 笔欠款没有补付，本人也没有放弃。`)
    }
    // 账上的钱有主：借款要还，剩下的归股东。不分掉就结束，这些钱就没有了去处。
    if (facts.balanceCents > 0) {
      blockers.push(
        '项目账上还有钱没有分掉。在「结算」那一页提出清算：先还借款的本金，剩下的按持股分给股东，分完项目自动结束。'
      )
    }
  }
  return blockers
}

/**
 * 项目里分阶段办的四类事。
 *   funding     开募资要约、认购
 *   contracts   生成合约、签署
 *   ledger      开项目账户、列应到位清单、交付、核验
 *   settlement  开结算期、录数、核算、确认、分配
 */
export const STAGE_WORKS = ['funding', 'contracts', 'ledger', 'settlement'] as const
export type StageWork = (typeof STAGE_WORKS)[number]

/** 每一类事在哪个阶段办。和阶段总表（第 4.1 节）一一对应。 */
const WORK_STAGE: Record<StageWork, ProjectStage> = {
  funding: 'funding',
  contracts: 'signing',
  ledger: 'funded',
  settlement: 'operating'
}

const WORK_LABELS: Record<StageWork, string> = {
  funding: '募资和认购',
  contracts: '生成和签署合约',
  ledger: '出资到位和核验',
  settlement: '结算和分配'
}

/** 这一类事现在能不能办。 */
export function stageAllows(stage: ProjectStage, work: StageWork): boolean {
  return WORK_STAGE[work] === stage
}

/** 办不了的时候给人看的那句话：现在在哪个阶段、这件事要到哪个阶段。 */
export function stageRefusal(stage: ProjectStage, work: StageWork): { title: string; text: string } {
  const needed = STAGE_LABELS[WORK_STAGE[work]]
  return {
    title: `项目现在在「${STAGE_LABELS[stage]}」阶段，${WORK_LABELS[work]}要到「${needed}」阶段才能办。`,
    text: `阶段由发起方在项目页上推进；每一步都有要先满足的条件，页面上会写明还差什么。`
  }
}
