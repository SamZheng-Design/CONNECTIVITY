/**
 * 声誉的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块回答：一个主体过往做过什么、守没守约、别人怎么评价他。
 *
 * **它几乎不记新的事实。** 履约记录早就散落在前面几块积木里了：
 * 合约签没签（B09）、该到位的到没到（B11）、分账认没认（B12）。
 * 这些行当初是为了把事办成而写下的，不是为了打分而填的——
 * 为打分填的东西会被优化，办事留下的痕迹不会。声誉能站得住，全靠这一点。
 *
 * 唯一的新表是互评，也正因为它是「专门为了评价而做的事」，
 * 在总分里只占三分之一（履约占三分之二）。
 */
export { RatingForm } from './components/RatingForm'
export { ScoreBoard } from './components/ScoreBoard'
export { reputationRoutes, TRACK_RECORD_PATH } from './routes'
export { getCard, getRateable, getReputation, getTrackRecord, rate } from './service'
export type {
  CardView,
  RateableView,
  RatingView,
  RatingWriteResult,
  TrackLine,
  TrackProject,
  TrackRecordView,
  TrackTotals
} from './service'
export { REPUTATION_FAILURES, REPUTATION_NOTICES, resolveReputationNotice } from './notices'
