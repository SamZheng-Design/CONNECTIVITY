/**
 * 募资的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是「资金角色开放认购，资金方自己认领份数」。
 *
 * 核心判断：**认购就是自助版的指派。** 认购一成立就写一行参与，
 * 和发起方在「各方」那一页手工指派出来的那一行完全一样。
 * 所以 B09 合约不用改一行代码——它从参与生成合约，而认购产出的就是参与。
 */
export { fundingRoutes } from './routes'
export { marketplaceRoutes } from './marketplace'
export { closeOffer, getFunding, getMarketplace, openOffer, subscribe, withdraw } from './service'
export type {
  FundingView,
  FundingWriteResult,
  MarketplaceEntry,
  OfferView,
  SubscriptionView
} from './service'
