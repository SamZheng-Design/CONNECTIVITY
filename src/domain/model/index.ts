/**
 * 经营账引擎的对外出口。
 *
 * 这一层只回答一件事：这门生意本身赚不赚钱。
 * 它不认识「谁出钱」——各方分多少是参与账的事（src/domain/terms），核心规则 R4。
 *
 * 规模用「量」描述，量由数据定义、不写在代码里，所以同一套引擎既算得了
 * 按月经营的生意，也算得了一次性结清的生意。
 */
export { calculateAccount } from './account'
export type { Account, AccountInput, AccountParameter, AccountPeriod } from './account'
export {
  isParameterFlow,
  isParameterOrigin,
  isParameterSource,
  PARAMETER_FLOW_HINTS,
  PARAMETER_FLOW_LABELS,
  PARAMETER_FLOWS,
  PARAMETER_ORIGIN_LABELS,
  PARAMETER_ORIGINS,
  PARAMETER_SOURCE_LABELS,
  PARAMETER_SOURCES
} from './flows'
export type { ParameterFlow, ParameterOrigin, ParameterSource } from './flows'
export { scaleFactor, valueOf } from './quantities'
export type { Quantities, Quantity } from './quantities'
export { perMilleOf, splitByWeights } from './split'
