/**
 * 结算每个动作成功与失败时给人看的话。
 *
 * 写法和别处一致：说清**发生了什么**、以及**下一步该怎么办**。
 */
import type { NoticeMessage } from '../../design/ui/Notice'

/** 成功之后跳转时带上的记号。 */
export const SETTLEMENT_NOTICES = {
  opened: {
    tone: 'success',
    title: '这一期开始了。',
    text: '先把这一期实际的收入和成本录进来，再按合约算出各方应得多少。'
  },
  recorded: {
    tone: 'success',
    title: '经营数据记下了。',
    text: '确认数对了就核算。核算之后这组数就冻住了——要改得退回来重录。'
  },
  computed: {
    tone: 'success',
    title: '分账单算出来了。',
    text: '成本段照各角色的条款算，分配段按债权、收入分成、股权算。现在等各方逐行确认——股东这一期到手是 0 也要确认。'
  },
  responded: {
    tone: 'success',
    title: '你的意见记下了。',
    text: '有异议的话，这一期暂时分不了——线下谈定之后，由发起方退回重算。'
  },
  reopened: {
    tone: 'info',
    title: '这一期退回重算了。',
    text: '之前的确认一并作废：数变了，之前认的就不是现在这一份。重新录数、重新核算、重新确认。'
  },
  planned: {
    tone: 'success',
    title: '实付方案记下了，等各方重新确认。',
    text: '方案一录，之前的确认全部作废：各方当初认的是全额，现在要认的是方案里的数。每一方都确认之后才能照方案付。'
  },
  waived: {
    tone: 'info',
    title: '这笔欠款你放弃了。',
    text: '它就此了结，改不回来。项目动态里留了一条记录。'
  },
  settled: {
    tone: 'success',
    title: '这一期分完了。',
    text: '每一笔都记进了台账。台账只追加不修改——要更正只能再记一笔冲正，不能抹掉历史。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 失败时给人看的话。键和 service 返回的 status 一一对应。 */
export const SETTLEMENT_FAILURES = {
  not_found: {
    tone: 'warning',
    title: '没找到这一期。',
    text: '它可能刚被改动过。刷新一下这一页看看现在的状态。'
  },
  not_allowed: {
    tone: 'warning',
    title: '这件事你做不了。',
    text: '开期、录数、核算、执行分配只有发起方能做；认不认自己那一行，只有本人说了算。'
  },
  not_collecting: {
    tone: 'warning',
    title: '这一期已经核算过了。',
    text: '核算之后数就冻住了——各方确认的是按这组数算出来的分账单。要改就先退回重算。'
  },
  not_confirming: {
    tone: 'warning',
    title: '这一期现在不在确认中。',
    text: '还没核算，或者已经分完了。刷新一下看看它现在走到哪一步。'
  },
  already_open: {
    tone: 'warning',
    title: '上一期还没结算完。',
    text: '同一时间只开一期：两期同时等着确认的话，各方分不清自己在确认哪一期。先把上一期走完。'
  },
  nothing_to_compute: {
    tone: 'warning',
    title: '还没有人承担角色，算不出分账单。',
    text: '去「各方」那一页把人指派上，或者在「募资」那一页让资金方认购。'
  },
  has_disputes: {
    tone: 'warning',
    title: '有人对分账有异议，这一期分不了。',
    text: '分账是一个整体，各方之和严格等于总额——少付一行，剩下的钱算谁的？先把异议谈清楚，再退回重算。'
  },
  not_all_confirmed: {
    tone: 'warning',
    title: '还有人没确认。',
    text: '每一行都要当事方本人点头才能付。催一下还没表态的那几位。'
  },
  // 具体差什么由 service 给出；这一条是兜底的说法。
  not_ready: {
    tone: 'warning',
    title: '投资权益还没填齐，这一期算不了。',
    text: '去「生意」那一页的「投资权益」一栏，把角色的一份带什么权益、以及债权和收入分成的条款填齐。'
  },
  // 具体差多少由 routes 填进去；这一条是兜底的说法。
  insufficient_funds: {
    tone: 'warning',
    title: '项目账上的钱不够付这一期，没有执行分配。',
    text: '这一期要付的钱从项目账上出：账上原有的钱加上这一期的收入。钱不够时平台不替各方决定谁少拿：分账单上的每一方都收到了提醒，商量出办法之后，由发起方在这一页录成实付方案，各方确认了就照方案付；数录错了就退回重算。'
  },
  // 具体哪一行不对由 service 给出；这一条是兜底的说法。
  plan_invalid: {
    tone: 'warning',
    title: '这份方案录不进去。',
    text: '每一行这一期实付多少都要填，不能比应得的多；少付的那部分要说清是记欠款以后补，还是本人这一期不要了。'
  },
  // 具体差多少由 routes 填进去。
  plan_short: {
    tone: 'warning',
    title: '照这份方案付，钱还是不够。',
    text: '把实付的数再往下调，没付的那部分记欠款以后补，或者本人这一期不要了。'
  },
  debt_closed: {
    tone: 'warning',
    title: '这笔欠款已经了结了。',
    text: '它已经补完，或者本人已经放弃。刷新一下这一页看看现在的状态。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 跳转回来时把记号还原成一条提示。认不出来就不显示。 */
export function resolveSettlementNotice(key: string | undefined): NoticeMessage | null {
  if (key === undefined) {
    return null
  }
  return key in SETTLEMENT_NOTICES ? SETTLEMENT_NOTICES[key as keyof typeof SETTLEMENT_NOTICES] : null
}
