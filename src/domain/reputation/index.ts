/**
 * 积分引擎的对外出口。
 *
 * 这一层回答：一个主体过往的履约和互评，合起来是什么分数。
 * 纯计算，不碰数据库、网络和页面。
 *
 * 一条贯穿始终的规矩：**没有样本就没有分数，不是零分。**
 * 「暂无」和「0 分」在现实里差着十万八千里，页面上也不能长得一样（R10）。
 */
export {
  calculateReputation,
  isRoleCategory,
  PERFORMANCE_KIND_LABELS,
  PERFORMANCE_KINDS,
  ROLE_CATEGORIES,
  ROLE_CATEGORY_LABELS
} from './score'
export type {
  PeerRating,
  PerformanceEvent,
  PerformanceKind,
  Reputation,
  ReputationInput,
  RoleCategory,
  Score
} from './score'
