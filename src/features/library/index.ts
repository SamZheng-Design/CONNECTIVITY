/**
 * 生意库的对外出口。其他功能只能从这里引用本功能。
 *
 * libraryRoutes   生意库四个页面的网址
 * LIBRARY_PATHS   本功能的网址
 *
 * 下面几样供运营后台使用。维护生意库的业务流程在本功能里，后台只做页面和网址：
 * getTemplateAdmin、getTemplateDetail、getTree   模板管理首页、一个版本的详情、三层目录的全貌
 * createSector、createBusinessUnit、createSbu    建三层目录
 * createDraft、addQuantity、removeQuantity、addParameter、removeParameter、addRole、removeRole
 *                                                建草稿、改草稿的内容
 * publishDraft、retireVersion、discardDraft      发布、停用、丢弃草稿
 * 各种入参结构与取值的名称                        模板状态、参数来源、角色类别、收益形式
 * RoleDefault                                    模板给一个角色的默认数怎么显示。前台和后台共用这一份
 */
export {
  addParameter,
  addQuantity,
  addRole,
  createBusinessUnit,
  createDraft,
  createSbu,
  createSector,
  discardDraft,
  getTemplateAdmin,
  getTemplateDetail,
  getTree,
  publishDraft,
  removeParameter,
  removeQuantity,
  removeRole,
  retireVersion,
  TEMPLATE_LIST_LIMIT,
  templateStatusOf
} from './admin.service'
export type { LibraryWriteResult, SectorNode, TemplateAdminView, TemplateDetail } from './admin.service'
export {
  DEFAULT_PRIORITY,
  isParameterKind,
  isParameterSource,
  isRoleBase,
  isRoleCategory,
  isRoleReward,
  isRoleStage,
  isSettlementMode,
  isTemplateStatus,
  ROLE_CATEGORY_HINTS,
  ROLE_STAGE_HINTS,
  ROLE_STAGE_LABELS,
  ROLE_STAGES,
  SETTLEMENT_MODE_LABELS,
  SETTLEMENT_MODES,
  PARAMETER_KIND_LABELS,
  PARAMETER_KINDS,
  PARAMETER_SOURCE_LABELS,
  PARAMETER_SOURCES,
  ROLE_BASE_LABELS,
  ROLE_BASES,
  ROLE_CATEGORIES,
  ROLE_CATEGORY_LABELS,
  ROLE_REWARD_LABELS,
  ROLE_REWARDS,
  TEMPLATE_STATUS_LABELS,
  TEMPLATE_STATUS_SHAPES,
  TEMPLATE_STATUSES
} from './labels'
export type {
  ParameterKind,
  ParameterSource,
  RoleBase,
  RoleCategory,
  RoleReward,
  RoleStage,
  SettlementMode,
  TemplateStatus
} from './labels'
export { RoleDefault } from './components/RoleDefault'
export { LIBRARY_PATHS } from './paths'
export { listTemplateVersionsByStatus } from './repo'
export type { TemplateVersionWithPathRow } from './repo'
export { libraryRoutes } from './routes'
export {
  basisSchema,
  moneyYuanSchema,
  nameSchema,
  noteSchema,
  percentSchema,
  periodSchema,
  positionSchema,
  quantityKeySchema,
  quantityLabelSchema,
  quantityValueSchema,
  slugSchema,
  summarySchema,
  termSchema,
  unitSchema,
  valueTextSchema,
  weightSchema
} from './schema'
export { getBusinessUnit, getLibraryHome, getSbu, getSector } from './service'
export type {
  BusinessUnitView,
  DirectoryEntry,
  LibraryHomeView,
  ParameterView,
  QuantityView,
  RoleView,
  SbuView,
  SectorView,
  TemplateVersionView
} from './service'
