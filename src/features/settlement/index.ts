/**
 * 结算与分账的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是「每一期按合约把钱分下去」，是整条链路的最后一环。
 *
 * **它和 B06 经营账用的是同一个引擎**（src/domain/terms）：
 * 那边喂进去的是计划的收入和成本，这里喂进去的是这一期真实的。
 * 所以分账的口径和当初签约时看到的必然一致——不是「保证一致」，
 * 而是它们本来就是同一段代码。
 *
 * 台账只追加、不修改、不删除（R8）。余额由流水推算，不单独存。
 */
export { settlementRoutes } from './routes'
export {
  computePeriod,
  getHoldings,
  getRecentSettlements,
  getSettlement,
  openPeriod,
  planPeriod,
  recordFigures,
  reopenPeriod,
  respondToPayout,
  settlePeriod,
  waiveDebt
} from './service'
export type {
  DebtView,
  EntryView,
  FundsView,
  HoldingGroup,
  HoldingLine,
  PayoutView,
  PeriodView,
  PlanLine,
  PlanView,
  RecentSettlement,
  SettlementBasis,
  SettlementView,
  SettlementWriteResult
} from './service'
