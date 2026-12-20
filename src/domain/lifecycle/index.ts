/**
 * 项目生命周期的对外出口：阶段流转，以及各阶段各身份的可做动作。
 * 这是纯计算，不碰数据库、网络和页面；服务端和浏览器里的交互块共用同一份。
 */
export {
  allowedActions,
  canDo,
  isInsider,
  isProjectRole,
  isVisible,
  primaryActionOf,
  PROJECT_ACTION_LABELS,
  PROJECT_ACTIONS,
  PROJECT_ROLE_LABELS,
  PROJECT_ROLES
} from './actions'
export type { ProjectAction, ProjectRole } from './actions'
export { entryBlockers, STAGE_WORKS, stageAllows, stageRefusal } from './gates'
export type { StageFacts, StageWork } from './gates'
export {
  canMoveTo,
  isActive,
  isFinal,
  isProjectStage,
  isPublishable,
  MAIN_LINE,
  nextStagesOf,
  PROJECT_STAGES,
  STAGE_LABELS,
  STAGE_METRIC_LABELS,
  STAGE_SUMMARIES,
  stepOf
} from './stages'
export type { ProjectStage } from './stages'
