/**
 * 参与账引擎的对外出口。
 *
 * 这一层回答：各方出什么、负什么责、得什么。
 * 它引用一份已经算好的经营账（src/domain/model），自己不算生意（核心规则 R4）。
 */
export {
  calculateParticipation,
  isRewardKind,
  isSettlementStage,
  REWARD_KIND_LABELS,
  REWARD_KINDS,
  SETTLEMENT_STAGE_LABELS,
  SETTLEMENT_STAGES,
  totalForSubject
} from './participation'
export type {
  AccountBasis,
  Participation,
  Participation_Account,
  ParticipationInput,
  RewardKind,
  RoleTerms,
  SettlementStage,
  ShareLine
} from './participation'
export { payInOrder } from './waterfall'
export type { DueLine } from './waterfall'
export {
  debtSchedule,
  declareDividend,
  isRepaymentMethod,
  liquidate,
  REPAYMENT_METHOD_LABELS,
  REPAYMENT_METHODS,
  settleCapitalPeriod
} from './capital'
export type {
  CapitalPeriodInput,
  CapitalPeriodResult,
  ClassLine,
  DebtTerms,
  DividendInput,
  DividendResult,
  Holding,
  Installment,
  LiquidationInput,
  LiquidationResult,
  RepaymentMethod,
  ShareClass
} from './capital'
export { capitalHoldings, debtDue, rightsBlockers, rightsLabel, seatLabel } from './rights'
export type {
  CapitalClasses,
  CapitalHoldings,
  DebtDueLine,
  Lender,
  RightsParticipation,
  RoleRights
} from './rights'
export { computeCapitalPeriod, periodBlockers, previewPeriod, splitDebtPayment } from './period'
export type {
  PeriodClaim,
  PeriodInput,
  PeriodLine,
  PeriodParticipation,
  PeriodPreview,
  PeriodResult,
  PeriodRole,
  PreviewLine,
  PreviewParticipation
} from './period'
