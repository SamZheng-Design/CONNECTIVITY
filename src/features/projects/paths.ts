/**
 * 项目功能的网址，集中在这一处。
 * 项目页用短地址 /p/:projectId，因为它是全站被分享得最多的页面。
 */

export const PROJECT_PATHS = {
  /** 发起项目。 */
  create: '/projects/new',
  /** 项目页 · 概览。 */
  project: (projectId: string): string => `/p/${projectId}`,
  /**
   * 项目页 · 生意：这门生意怎么算、各方分多少。
   *
   * 地址归在这里而不是 model 功能自己那边，因为它是项目的一个子页；
   * 这样项目页链过去不用反过来引用 model 功能，省掉一圈相互引用。
   */
  model: (projectId: string): string => `/p/${projectId}/model`,
  /** 套用一个已有的模型（提交表单）。 */
  applyTemplate: (projectId: string): string => `/p/${projectId}/model/apply`,
  /** 自己加一个量（提交表单）。 */
  addQuantity: (projectId: string): string => `/p/${projectId}/model/quantities`,
  /** 自己加一条参数（提交表单）。 */
  addParameter: (projectId: string): string => `/p/${projectId}/model/parameters`,
  /** 自己加一个角色（提交表单）。 */
  addRole: (projectId: string): string => `/p/${projectId}/model/roles`,
  /** 改一个量现在的取值（提交表单）。基准值不动。 */
  setQuantity: (projectId: string): string => `/p/${projectId}/model/quantities/set`,
  /** 删一个量（提交表单）。还有参数跟着它变时删不掉。 */
  removeQuantity: (projectId: string): string => `/p/${projectId}/model/quantities/remove`,
  /** 改一条参数的金额（提交表单）。 */
  setParameter: (projectId: string): string => `/p/${projectId}/model/parameters/set`,
  /** 删一条参数（提交表单）。 */
  removeParameter: (projectId: string): string => `/p/${projectId}/model/parameters/remove`,
  /** 改一个角色拿多少（提交表单）。 */
  setRole: (projectId: string): string => `/p/${projectId}/model/roles/set`,
  /** 删一个角色（提交表单）。已经有人承担的删不掉。 */
  removeRole: (projectId: string): string => `/p/${projectId}/model/roles/remove`,
  /** 改一个角色的一份带着什么投资权益：是不是借款、带几份收入分成、带几股。 */
  setRoleRights: (projectId: string): string => `/p/${projectId}/model/roles/rights`,
  /** 定下（或者取消）项目的债权条款。 */
  setDebtTerms: (projectId: string): string => `/p/${projectId}/model/capital/debt`,
  /** 定下（或者取消）项目的收入分成条款。 */
  setShareTerms: (projectId: string): string => `/p/${projectId}/model/capital/share`,
  /**
   * 项目页 · 各方：每个角色这一项总共多少钱，由谁分担、各自分到多少。
   *
   * 和「生意」分成两页：那一页说条款（挂在角色上，没有人名，R1），
   * 这一页说人（谁承担了哪个角色，R2 R3）。
   */
  roles: (projectId: string): string => `/p/${projectId}/roles`,
  /**
   * 项目页 · 方案：把谈定的条件定格成一个版本，各成员逐人确认。
   *
   * 和「生意」「各方」的分工：那两页是**活的**，发起方随时改；
   * 这一页是**冻住的**——发布那一刻抄一份快照，之后不可修改（R5）。
   */
  proposal: (projectId: string): string => `/p/${projectId}/proposal`,
  /** 发布一个方案版本（提交表单）。 */
  publishProposal: (projectId: string): string => `/p/${projectId}/proposal/versions`,
  /** 确认一件事（提交表单）。 */
  confirmProposal: (projectId: string): string => `/p/${projectId}/proposal/confirmations`,
  /**
   * 项目页 · 募资：资金角色开放认购，资金方自己认领份数。
   *
   * 和「各方」的分工：那一页是发起方把人指派到角色上；
   * 这一页是发起方挂出要约、资金方自己认领。**认购就是自助版的指派**，
   * 认完照样写一行参与，所以 R1 R2 R3 原封不动。
   */
  funding: (projectId: string): string => `/p/${projectId}/funding`,
  /** 开一份募资要约（提交表单）。 */
  openOffer: (projectId: string): string => `/p/${projectId}/funding/offers`,
  /** 停止认购（提交表单）。 */
  closeOffer: (projectId: string): string => `/p/${projectId}/funding/close`,
  /** 认一笔（提交表单）。 */
  subscribe: (projectId: string): string => `/p/${projectId}/funding/subscribe`,
  /** 撤回自己的那一笔（提交表单）。 */
  withdraw: (projectId: string): string => `/p/${projectId}/funding/withdraw`,
  /**
   * 项目页 · 合约：按方案版本生成的合约，各方逐张签署。
   *
   * 签字是分水岭：之前发起方一个人说了算，之后一个人说了不算。
   */
  contracts: (projectId: string): string => `/p/${projectId}/contracts`,
  /** 按当前方案生成合约（提交表单）。 */
  generateContracts: (projectId: string): string => `/p/${projectId}/contracts/generate`,
  /** 签一份合约（提交表单）。 */
  signContract: (projectId: string): string => `/p/${projectId}/contracts/sign`,
  /**
   * 项目页 · 到位：合约签完之后，钱和东西真正进场。
   *
   * 和「募资」的分工：那一页是「我认下这几份」的承诺，这一页是真的出。
   * 平台两边都不碰钱——账户和划转都在第三方支付机构（第 12.0 节）。
   */
  ledger: (projectId: string): string => `/p/${projectId}/ledger`,
  /** 开立项目账户（提交表单）。 */
  openAccount: (projectId: string): string => `/p/${projectId}/ledger/account`,
  /** 按已签的合约列出应到位的清单（提交表单）。 */
  listContributions: (projectId: string): string => `/p/${projectId}/ledger/list`,
  /** 说「我交了」（提交表单）。 */
  deliverContribution: (projectId: string): string => `/p/${projectId}/ledger/deliver`,
  /** 核验一项到位（提交表单）。 */
  verifyContribution: (projectId: string): string => `/p/${projectId}/ledger/verify`,
  /** 打回一项到位（提交表单）。 */
  returnContribution: (projectId: string): string => `/p/${projectId}/ledger/return`,
  /**
   * 项目页 · 结算：每一期按合约把钱分下去。
   *
   * 和「到位」的分工：那一页是钱**进来**（出资、交付），
   * 这一页是钱**出去**（每一期把收入分给各方）。
   */
  settlement: (projectId: string): string => `/p/${projectId}/settlement`,
  /** 开一期结算（提交表单）。 */
  openPeriod: (projectId: string): string => `/p/${projectId}/settlement/periods`,
  /** 录这一期的实际经营数据（提交表单）。 */
  recordFigures: (projectId: string): string => `/p/${projectId}/settlement/figures`,
  /** 按合约核算这一期（提交表单）。 */
  computePeriod: (projectId: string): string => `/p/${projectId}/settlement/compute`,
  /** 对自己那一行分账表态（提交表单）。 */
  respondPayout: (projectId: string): string => `/p/${projectId}/settlement/respond`,
  /** 退回重算（提交表单）。 */
  reopenPeriod: (projectId: string): string => `/p/${projectId}/settlement/reopen`,
  /** 执行分配（提交表单）。 */
  settlePeriod: (projectId: string): string => `/p/${projectId}/settlement/settle`,
  /** 钱不够付时，录一份各方谈定的实付方案（提交表单）。 */
  planPeriod: (projectId: string): string => `/p/${projectId}/settlement/plan`,
  /** 提出一次分红或者清算（提交表单）。 */
  proposeResolution: (projectId: string): string => `/p/${projectId}/settlement/resolutions`,
  /** 股东对分红或清算里自己那一行表态（提交表单）。 */
  respondResolution: (projectId: string): string => `/p/${projectId}/settlement/resolutions/respond`,
  /** 发起方撤回还没执行的分红或清算（提交表单）。 */
  withdrawResolution: (projectId: string): string => `/p/${projectId}/settlement/resolutions/withdraw`,
  /** 全体股东确认之后，执行分红或清算（提交表单）。 */
  executeResolution: (projectId: string): string => `/p/${projectId}/settlement/resolutions/execute`,
  /** 放弃别人欠自己的一笔款（提交表单）。 */
  waiveDebt: (projectId: string): string => `/p/${projectId}/settlement/debts/waive`,
  /** 把一方指派到一个角色上（提交表单）。 */
  addParticipation: (projectId: string): string => `/p/${projectId}/roles/participations`,
  /** 改一方承担的份数（提交表单）。 */
  setParticipationUnits: (projectId: string): string => `/p/${projectId}/roles/units`,
  /** 把一方从一个角色上去掉（提交表单）。 */
  removeParticipation: (projectId: string): string => `/p/${projectId}/roles/remove`,
  /** 发布项目（提交表单）。 */
  publish: (projectId: string): string => `/p/${projectId}/publish`,
  /** 申请加入（提交表单）。 */
  apply: (projectId: string): string => `/p/${projectId}/apply`,
  /** 关注（提交表单）。 */
  follow: (projectId: string): string => `/p/${projectId}/follow`,
  /** 审批一份申请（提交表单）。 */
  review: (projectId: string): string => `/p/${projectId}/applications`,
  /** 推进到下一阶段（提交表单）。 */
  advance: (projectId: string): string => `/p/${projectId}/advance`,
  /** 终止项目（提交表单）。 */
  terminate: (projectId: string): string => `/p/${projectId}/terminate`,
  /** 评价共事过的人（提交表单）。评价落在「各方」那一页，因为那里才看得到谁担了什么角色。 */
  rate: (projectId: string): string => `/p/${projectId}/ratings`,
  /** 发出一个邀请链接（提交表单）。 */
  invite: (projectId: string): string => `/p/${projectId}/invites`,
  /** 邀请入口：别人拿着邀请码进来的地方。 */
  join: (projectId: string, code: string): string => `/p/${projectId}/join/${code}`
} as const
