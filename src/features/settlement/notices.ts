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
    text: '用的是和当初签约时完全相同的算法，只是换成了这一期真实的收入和成本。现在等各方逐行确认。'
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
  // 具体差多少由 routes 填进去；这一条是兜底的说法。
  insufficient_funds: {
    tone: 'warning',
    title: '经营收款不够付这一期，没有执行分配。',
    text: '分配只从经营收款里出，不动各方的投入款。钱不够时平台不替各方决定谁少拿：线下谈定之后，由发起方退回重算。另外核对一下录的成本——它应当包含付给成本段角色的钱，漏了的话可分配现金会算多。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 跳转回来时把记号还原成一条提示。认不出来就不显示。 */
export function resolveSettlementNotice(key: string | undefined): NoticeMessage | null {
  if (key === undefined) {
    return null
  }
  return key in SETTLEMENT_NOTICES ? SETTLEMENT_NOTICES[key as keyof typeof SETTLEMENT_NOTICES] : null
}
