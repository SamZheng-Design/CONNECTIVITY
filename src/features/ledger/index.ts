/**
 * 到位与项目账户的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是「合约签完之后，钱和东西真正进场」。
 *
 * **平台不碰钱**（docs/PRE-SETTING.md 第 12.0 节）：
 * 账户开在第三方支付机构，资金划转由他们执行，这里存的是
 * 「该是多少、到没到」和对方给的编号，不是付款凭证本身。
 *
 * 余额不单独存：已核验的那几笔加总就是账户上的钱。
 * 同一笔钱存两处，一定会有对不上的那天。
 */
export { ledgerRoutes } from './routes'
export {
  getLedger,
  listContributionsFor,
  markDelivered,
  openAccount,
  returnContribution,
  verifyContribution
} from './service'
export type { ContributionSource, ContributionView, LedgerView, LedgerWriteResult } from './service'
