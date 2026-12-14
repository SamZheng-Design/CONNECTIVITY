/**
 * 方案与确认的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是「把谈定的条件定格成一个版本」。和前两页的分工：
 *   model  这门生意怎么算。活的，发起方随时改。
 *   roles  这一项由谁来分。活的。
 *   这里   发布那一刻的快照。冻住的，一经发布不可修改（R5）。
 *
 * 合约（B09）要靠 getCurrentVersion 取经济条款（R6）。
 */
export { proposalRoutes } from './routes'
export { CONFIRMATION_HINTS, CONFIRMATION_KINDS, CONFIRMATION_LABELS, isConfirmationKind } from './kinds'
export { buildSnapshot, confirm, getCurrentVersion, getProposal, getVersion, publishVersion } from './service'
export type {
  ConfirmerView,
  ProposalSnapshot,
  ProposalView,
  ProposalVersionView,
  ProposalWriteResult
} from './service'
