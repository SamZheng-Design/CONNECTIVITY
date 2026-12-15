/**
 * 支付与虚拟账户服务的接口：给项目开一个账户，并接回每一笔到账。
 *
 * 业务代码只认这个接口，不认具体的服务商。
 * 接入真实机构时新增一个实现，并在 index.ts 里切换，业务代码不动。
 *
 * **平台不碰钱。** 账户开在持牌的第三方支付机构，资金划转由他们执行，
 * 平台只发指令、接结果（docs/PRE-SETTING.md 第 12.0 节）。
 * 自己托管资金要牌照、要承担资金安全的责任，那是另一门生意。
 *
 * 所以这个接口的形状和电子签那个是同一个：
 *   平台这一侧存的是**该收多少、收没收到**，不是付款凭证本身。
 *   真凭证在支付机构那里，平台只存它给的编号。
 *
 * 这里**没有** transfer、withdraw、balance 这几个方法，是有意的：
 *   余额由到位记录推算，不向外部要——两边各存一份就一定有对不上的那天。
 *   出账（分钱）是 B12 的事，到那时再往这个接口上加。
 */

/** 给一个项目开账户时要给对方的东西。 */
export type OpenAccountRequest = {
  /** 平台这边的项目编号，回传时用它对上。 */
  projectId: string
  /** 项目名称。真实机构要用它做账户名和风控。 */
  projectName: string
}

/** 开完之后支付机构回给平台的东西。 */
export type AccountReceipt = {
  /**
   * 支付机构那边的账户编号。
   * 平台只存这一个字符串——真实账户在他们那里，要查就拿它去查。
   */
  externalId: string
  /** 哪家机构开的。 */
  provider: string
  openedAt: string
}

/** 记一笔到账时要给对方的东西。 */
export type CollectRequest = {
  /** 平台这边的应到位编号。 */
  contributionId: string
  /** 收款的那个项目账户，取自 AccountReceipt.externalId。 */
  accountExternalId: string
  /** 付款方是谁。 */
  payerSubjectId: string
  payerName: string
  /** 这一笔多少钱，整数分。 */
  amountCents: number
}

/** 到账之后支付机构回给平台的东西。 */
export type CollectReceipt = {
  /** 支付机构那边的流水号。真凭证在他们那里。 */
  externalId: string
  provider: string
  /** 到账时间，由支付机构给。 */
  paidAt: string
}

export interface PaymentProvider {
  /** 实现的名字，写进账户记录和操作记录。 */
  readonly name: string
  /**
   * 是不是模拟的。模拟时没有任何真实资金流动，点一下即视为到账，
   * 界面上一律带「示意」标签。真实的实现必须是 false。
   */
  readonly simulated: boolean
  /** 给项目开一个虚拟账户。开不成时抛错。 */
  openAccount(request: OpenAccountRequest): Promise<AccountReceipt>
  /**
   * 记一笔到账。
   *
   * 真实实现里这一步是异步的：平台发出收款指令 → 付款方在支付机构那边完成支付
   * → 机构回调平台。到那一步时这个方法会拆成「发起」和「接回调」两半，
   * 但平台这一侧存的东西不变，还是金额 + 状态 + 外部流水号。
   */
  collect(request: CollectRequest): Promise<CollectReceipt>
}
