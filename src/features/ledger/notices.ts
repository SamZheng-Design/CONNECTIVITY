/**
 * 到位每个动作成功与失败时给人看的话。
 *
 * 写法和别处一致：说清**发生了什么**、以及**下一步该怎么办**。
 */
import type { NoticeMessage } from '../../design/ui/Notice'

/** 成功之后跳转时带上的记号。 */
export const LEDGER_NOTICES = {
  account_opened: {
    tone: 'success',
    title: '项目账户开好了。',
    text: '账户开在第三方支付机构，平台只发指令、接结果，不碰钱。接下来可以列出各方应到位的贡献。'
  },
  listed: {
    tone: 'success',
    title: '应到位的清单列出来了。',
    text: '各方会在这一页看到自己该出什么。出钱的打款到项目账户，出场地出时间的交付之后标一下。'
  },
  delivered: {
    tone: 'success',
    title: '记下了，等发起方核验。',
    text: '核验通过之后这一项就定了，谁也改不动。要是发起方说没收到，会打回来让你重来一次。'
  },
  verified: {
    tone: 'success',
    title: '核验通过。',
    text: '这一项到位了。核验过的记录改不动——真要撤只能另记一笔反向的，不能抹掉历史。'
  },
  returned: {
    tone: 'info',
    title: '已经打回。',
    text: '这一项退回「还没到位」，对方可以重来一次。打回这件事留了痕。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 失败时给人看的话。键和 service 返回的 status 一一对应。 */
export const LEDGER_FAILURES = {
  not_found: {
    tone: 'warning',
    title: '没找到这一项。',
    text: '它可能刚被改动过。刷新一下这一页看看现在的清单。'
  },
  not_allowed: {
    tone: 'warning',
    title: '这件事你做不了。',
    text: '开户、列清单、核验只有发起方能做；说「我交了」只有本人能做——别人替不了你宣布你出了钱。'
  },
  no_account: {
    tone: 'warning',
    title: '项目还没有账户。',
    text: '钱得有地方去。先开一个项目账户，再列应到位的清单。'
  },
  account_exists: {
    tone: 'warning',
    title: '这个项目已经有账户了。',
    text: '一个项目只有一个账户。账户开了就不改不删——它是外部编号的存根。'
  },
  not_all_signed: {
    tone: 'warning',
    title: '还有合约没签完。',
    text: '到位是按合约来的。先让各方把自己那一份签了，再列清单——不然列出来的数没有合约撑着。'
  },
  nothing_to_list: {
    tone: 'info',
    title: '没有新的要列。',
    text: '要么都已经列过了，要么出钱的角色还没有人认购。出钱的金额只能来自认购，不能手填。'
  },
  already_delivered: {
    tone: 'info',
    title: '这一项你已经标过了。',
    text: '现在等发起方核验。要是标错了，让发起方打回来重标。'
  },
  already_verified: {
    tone: 'warning',
    title: '这一项已经核验过了。',
    text: '核验过的记录改不动。真要撤，得在台账上另记一笔反向的，不能抹掉历史。'
  },
  not_delivered: {
    tone: 'warning',
    title: '这一项还没人说交了。',
    text: '核验和打回都要等贡献方先标一下。没人说交了的东西，核验什么？'
  }
} as const satisfies Record<string, NoticeMessage>

/** 跳转回来时把记号还原成一条提示。认不出来就不显示。 */
export function resolveLedgerNotice(key: string | undefined): NoticeMessage | null {
  if (key === undefined) {
    return null
  }
  return key in LEDGER_NOTICES ? LEDGER_NOTICES[key as keyof typeof LEDGER_NOTICES] : null
}
