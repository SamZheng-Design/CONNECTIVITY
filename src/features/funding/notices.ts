/**
 * 募资每个动作成功与失败时给人看的话。
 *
 * 写法和别处一致：说清**发生了什么**、以及**下一步该怎么办**，
 * 不写「操作失败」这种说了等于没说的话。
 */
import type { NoticeMessage } from '../../design/ui/Notice'

/** 成功之后跳转时带上的记号。 */
export const FUNDING_NOTICES = {
  opened: {
    tone: 'success',
    title: '这个角色开始募资了。',
    text: '项目成员和看得到这个项目的人现在能认购了。认够份数或者到了截止日，就把它关掉。'
  },
  closed: {
    tone: 'info',
    title: '已经停止认购。',
    text: '已经认下的份数不受影响。没募满的话，可以缩减规模重出一版方案，或者终止这个项目。'
  },
  subscribed: {
    tone: 'success',
    title: '认购记下了。',
    text: '你已经在这个角色上占了对应的份数，接下来会按方案生成你的合约。认购不是付款——钱什么时候进项目账户，到位那一步再说。'
  },
  withdrawn: {
    tone: 'info',
    title: '认购已经撤回。',
    text: '你在这个角色上的份数一并去掉了。要约还开着的话，可以重新认一个别的份数。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 失败时给人看的话。键和 service 返回的 status 一一对应。 */
export const FUNDING_FAILURES = {
  not_found: {
    tone: 'warning',
    title: '没找到这一份要约。',
    text: '它可能已经被撤下了。刷新一下这一页看看现在还开着哪几份。'
  },
  not_allowed: {
    tone: 'warning',
    title: '这件事你做不了。',
    text: '开放和停止认购只有发起方能做；撤回认购只有本人能做——别人替不了你决定要不要出钱。'
  },
  not_capital: {
    tone: 'warning',
    title: '这个角色不能开放认购。',
    text: '只有出钱的角色才谈得上认购。房东出的是房子、教练出的是时间，他们由发起方在「各方」那一页直接指派。'
  },
  already_open: {
    tone: 'warning',
    title: '这个角色已经在募资了。',
    text: '一个角色同时只有一份要约。要换条件的话，先把现在这一份停掉。'
  },
  closed: {
    tone: 'warning',
    title: '这一份已经停止认购了。',
    text: '停止之后认不了，也撤不了——这时候要进来或者退出，得和发起方谈。'
  },
  past_due: {
    tone: 'warning',
    title: '已经过了截止日。',
    text: '截止日当天还能认，第二天就不行了。要继续募的话，由发起方停掉这一份、重开一份新的。'
  },
  below_min: {
    tone: 'warning',
    title: '份数低于起认的要求。',
    text: '这份要约写明了至少认几份。起认份数不能超过总份数。'
  },
  not_enough_left: {
    tone: 'warning',
    title: '剩下的份数不够了。',
    text: '先到先得，刚才可能有人认走了。刷新看看还剩多少，再决定认几份。'
  },
  already_subscribed: {
    tone: 'warning',
    title: '你在这一份上已经认过了。',
    text: '同一个人在同一份要约上只占一行。要加认或者减认，先撤回再重新认一个份数。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 跳转回来时把记号还原成一条提示。认不出来就不显示。 */
export function resolveFundingNotice(key: string | undefined): NoticeMessage | null {
  if (key === undefined) {
    return null
  }
  return key in FUNDING_NOTICES ? FUNDING_NOTICES[key as keyof typeof FUNDING_NOTICES] : null
}
