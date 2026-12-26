/**
 * 工程图登记表的汇总。
 *
 * 负责：把分散在各文件里的登记合并成六张表，供 service 使用。
 * 不负责：整理成页面需要的形状（见 ../service.ts）。
 */
import { BRICKS } from './bricks'
import { FLOWS } from './flows'
import { BUSINESS_MODULES } from './modules/business'
import { CLEARING_MODULES } from './modules/clearing'
import { CONTRACT_MODULES } from './modules/contract'
import { ENGINEERING_MODULES } from './modules/engineering'
import { ENGINE_MODULES } from './modules/engines'
import { FOUNDATION_MODULES } from './modules/foundation'
import { IDENTITY_MODULES } from './modules/identity'
import { INTEREST_MODULES } from './modules/interest'
import { GATES } from './process'
import { RULES } from './rules'
import { SYSTEMS } from './systems'
import type { ModuleDefinition } from './types'

/** 全部模块，顺序与系统的顺序一致。 */
const MODULES: ModuleDefinition[] = [
  ...IDENTITY_MODULES,
  ...BUSINESS_MODULES,
  ...INTEREST_MODULES,
  ...CONTRACT_MODULES,
  ...CLEARING_MODULES,
  ...FOUNDATION_MODULES,
  ...ENGINE_MODULES,
  ...ENGINEERING_MODULES
]

/** 工程图的全部登记内容。 */
export const REGISTRY = {
  systems: SYSTEMS,
  modules: MODULES,
  flows: FLOWS,
  rules: RULES,
  bricks: BRICKS,
  gates: GATES
}

export type Registry = typeof REGISTRY

export type { GateDefinition } from './process'
export type {
  BrickDefinition,
  BuildStatus,
  FileDefinition,
  FlowDefinition,
  FlowStep,
  ModuleDefinition,
  PageDefinition,
  RuleDefinition,
  SystemDefinition
} from './types'
