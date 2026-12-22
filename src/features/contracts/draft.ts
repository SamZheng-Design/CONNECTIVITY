/**
 * 把方案版本里的一行，写成一份合约的正文。
 *
 * 纯计算：给它一份方案快照和一行参与，还回一段文字。不碰数据库、不碰界面。
 * 单独放一个文件，是为了能单独测——合约正文是整个平台里最该一字不差的东西。
 *
 * 两条规矩落在这里：
 *
 *   R6  经济条款取自方案版本。正文里的金额、比例、顺序，全部从快照里抄，
 *       不去读项目当前的角色表。项目的数随时会改，合约上写的必须是
 *       签字那一刻双方看到的那一份。
 *
 *   R3  一行参与一份合约。所以这里一次只处理一行，不把同一个人的几个角色并进一份。
 *
 * **这里生成的是「待签的条款内容」，不是有法律效力的合同文本。**
 * 真正的签约文件由电子签机构按这段内容渲染、用印、存证
 * （docs/PRE-SETTING.md 第 12.0 节）。
 */
import { formatMoney } from '../../design/format/money'
import type { ProposalSnapshot } from '../proposal'

/** 生成一份合约正文要用到的东西。 */
export type DraftInput = {
  projectName: string
  /** 第几版方案。写进正文，一眼看得出这份合约依据的是哪一版。 */
  version: number
  /** 当事方。 */
  subjectName: string
  /** 他承担的那个角色，以及这一项的条款。 */
  line: ProposalSnapshot['lines'][number]
  /** 他在这个角色上占几份、分到多少。 */
  party: ProposalSnapshot['lines'][number]['parties'][number]
}

/**
 * 这一方分到的钱是怎么来的，一句话。
 *
 * 一个人独占和几方分担，说法不一样：
 * 独占时就是这一项的全部；几方分担时要写清按份数分、以及各自几份——
 * 否则事后看这份合约，不知道那个数是怎么算出来的。
 */
function shareText(input: DraftInput): string {
  const { line, party } = input
  const totalUnits = line.parties.reduce((sum, item) => sum + item.units, 0)
  if (line.parties.length === 1) {
    return `本项由乙方独自承担，金额为该项全额 ${formatMoney(line.totalCents)}。`
  }
  return (
    `本项总额 ${formatMoney(line.totalCents)}，由 ${line.parties.length} 方按份数分担，` +
    `共 ${totalUnits} 份；乙方占 ${party.units} 份，计 ${formatMoney(party.amountCents)}。`
  )
}

/**
 * 持股的那一方多一句：归股东的钱按他的持股对应多少、这笔钱不在当期支付。
 * 不写的话，只持股的一方看到的是「金额 0」，看不出自己签的是什么。
 */
function equityText(input: DraftInput): string {
  const cents = input.party.equityCents
  return cents === null
    ? ''
    : `乙方持股：照本版方案的经营账，每期归股东的结果里按乙方的持股对应 ${formatMoney(cents)}。` +
        `这笔钱留在项目里，不在当期支付。`
}

/**
 * 写出一份合约的正文。
 *
 * 用的是「甲方 / 乙方」而不是具体名字开头，因为这份文字要能直接交给电子签机构；
 * 但正文里把双方是谁写明白，不留指代不清的地方。
 */
export function draftContract(input: DraftInput): string {
  const { projectName, version, subjectName, line, party } = input
  return [
    `项目：${projectName}`,
    `依据：方案 v${version}`,
    '',
    `甲方：项目发起方`,
    `乙方：${subjectName}`,
    '',
    `一、乙方在本项目中承担「${line.roleName}」。`,
    `二、本项在${line.stageLabel}结算，收益形式为${line.rewardLabel}。计算依据：${line.basis}。`,
    `三、${shareText(input)}${equityText(input)}`,
    `四、本合约的经济条款取自方案 v${version}。甲乙双方如需变更金额、比例、期限或分配顺序，` +
      `须由发起方出具新的方案版本并经各方重新确认，再据此重新签约；不在本合约上直接改动。`,
    `五、本合约一经签署即告生效。签署之后任何一方不得单方面变更或撤销，` + `变更须取得项目约定的授权。`,
    '',
    `金额（乙方本项，每期应付）：${formatMoney(party.amountCents)}`
  ].join('\n')
}
