/**
 * 经营账引擎的对外出口。
 *
 * 这一层只做计算：一套参数进去，一份账出来。不碰数据库、不碰界面。
 * 谁能看、谁能改，由 src/domain/permissions 和各功能的 service 管。
 */
export { calculateAccount, UNIT_SCALE } from './account'
export type {
  Account,
  AccountInput,
  AccountLine,
  AccountParameter,
  AccountRole,
  Driver,
  Scale
} from './account'
export {
  isParameterFlow,
  isParameterOrigin,
  PARAMETER_FLOW_HINTS,
  PARAMETER_FLOW_LABELS,
  PARAMETER_FLOWS,
  PARAMETER_ORIGIN_LABELS,
  PARAMETER_ORIGINS
} from './flows'
export type { ParameterFlow, ParameterOrigin } from './flows'
export { perMilleOf, splitByWeights } from './split'
