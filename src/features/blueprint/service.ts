/**
 * 工程图功能的业务流程。
 *
 * 负责：把登记表整理成各页面需要的数据；编号不存在时抛出“没有找到”。
 * 不负责：页面长什么样（见 pages/），登记的内容（见 registry/）。
 */
import { notFoundError } from '../../platform/errors'
import { REGISTRY } from './registry'
import type {
  BrickDefinition,
  BuildStatus,
  FlowDefinition,
  ModuleDefinition,
  Registry,
  RuleDefinition,
  SystemDefinition
} from './registry'

/** 各建设状态下的模块数量。 */
export type StatusCounts = Record<BuildStatus, number>

/** 一个系统和它下面的模块。 */
export type SystemView = {
  system: SystemDefinition
  /** 系统在工程图上的序号，从 1 开始。 */
  number: number
  modules: ModuleDefinition[]
  counts: StatusCounts
}

/** 流程里的一步，模块编号已换成模块本身。 */
export type FlowStepView = {
  number: number
  name: string
  description: string
  modules: ModuleDefinition[]
}

export type FlowView = {
  flow: FlowDefinition
  steps: FlowStepView[]
}

/** 当前位置：按积木清单的顺序，做到了哪里。 */
export type PositionView = {
  /** 上一步：最近完成的一块。一块都没完成时为 null。 */
  previous: BrickDefinition | null
  /** 这一步：正在做或马上要做的一块。全部完成时为 null。 */
  current: BrickDefinition | null
  /** 下一步：这一步之后的一块。没有时为 null。 */
  next: BrickDefinition | null
}

/** 总览页需要的数据。 */
export type OverviewView = {
  position: PositionView
  systems: SystemView[]
  flows: FlowView[]
  moduleCount: number
  counts: StatusCounts
  bricksBuilt: number
  bricksTotal: number
}

/** 模块参与的一条流程，以及它出现在第几步。 */
export type ModuleFlowView = {
  flow: FlowDefinition
  stepNumbers: number[]
}

/** 模块页需要的数据。 */
export type ModuleView = {
  module: ModuleDefinition
  system: SystemView
  bricks: BrickDefinition[]
  rules: RuleDefinition[]
  dependsOn: ModuleDefinition[]
  dependedOnBy: ModuleDefinition[]
  flows: ModuleFlowView[]
}

/** 一条规则，以及必须遵守它的模块。 */
export type RuleView = {
  rule: RuleDefinition
  modules: ModuleDefinition[]
}

/** 一块积木，以及它涉及的模块。 */
export type BrickView = {
  brick: BrickDefinition
  modules: ModuleDefinition[]
}

function countByStatus(modules: ModuleDefinition[]): StatusCounts {
  const counts: StatusCounts = { built: 0, building: 0, planned: 0 }
  for (const module of modules) {
    counts[module.status] += 1
  }
  return counts
}

function findModules(moduleIds: string[]): ModuleDefinition[] {
  return moduleIds
    .map((moduleId) => REGISTRY.modules.find((module) => module.id === moduleId))
    .filter((module): module is ModuleDefinition => module !== undefined)
}

function toSystemView(system: SystemDefinition, index: number): SystemView {
  const modules = REGISTRY.modules.filter((module) => module.systemId === system.id)
  return { system, number: index + 1, modules, counts: countByStatus(modules) }
}

function toFlowView(flow: FlowDefinition): FlowView {
  return {
    flow,
    steps: flow.steps.map((step, index) => ({
      number: index + 1,
      name: step.name,
      description: step.description,
      modules: findModules(step.moduleIds)
    }))
  }
}

/** 全部系统及其模块，按工程图上的顺序。 */
export function listSystems(): SystemView[] {
  return REGISTRY.systems.map(toSystemView)
}

/** 全部流程。 */
export function listFlows(): FlowView[] {
  return REGISTRY.flows.map(toFlowView)
}

/**
 * 在一份积木清单里找出当前位置。
 * 积木按清单顺序完成，所以“这一步”就是第一块还没完成的积木。
 * @param bricks 按先后排列的积木清单
 */
export function locatePosition(bricks: BrickDefinition[]): PositionView {
  const index = bricks.findIndex((brick) => brick.status !== 'built')
  if (index === -1) {
    return { previous: bricks.at(-1) ?? null, current: null, next: null }
  }
  return {
    previous: index === 0 ? null : (bricks[index - 1] ?? null),
    current: bricks[index] ?? null,
    next: bricks[index + 1] ?? null
  }
}

/** 本项目的当前位置。 */
export function getPosition(): PositionView {
  return locatePosition(REGISTRY.bricks)
}

/** 总览页的数据。 */
export function getOverview(): OverviewView {
  return {
    position: getPosition(),
    systems: listSystems(),
    flows: listFlows(),
    moduleCount: REGISTRY.modules.length,
    counts: countByStatus(REGISTRY.modules),
    bricksBuilt: REGISTRY.bricks.filter((brick) => brick.status === 'built').length,
    bricksTotal: REGISTRY.bricks.length
  }
}

/**
 * 一个系统的数据。
 * @throws 系统编号不存在时抛出“没有找到”
 */
export function getSystem(systemId: string): SystemView {
  const systemView = listSystems().find((candidate) => candidate.system.id === systemId)
  if (systemView === undefined) {
    throw notFoundError()
  }
  return systemView
}

/**
 * 一个模块的数据，包括它依赖谁、被谁依赖、参与哪些流程。
 * @throws 模块编号不存在时抛出“没有找到”
 */
export function getModule(moduleId: string): ModuleView {
  const module = REGISTRY.modules.find((candidate) => candidate.id === moduleId)
  if (module === undefined) {
    throw notFoundError()
  }
  const flows: ModuleFlowView[] = []
  for (const flow of REGISTRY.flows) {
    const stepNumbers: number[] = []
    flow.steps.forEach((step, index) => {
      if (step.moduleIds.includes(module.id)) {
        stepNumbers.push(index + 1)
      }
    })
    if (stepNumbers.length > 0) {
      flows.push({ flow, stepNumbers })
    }
  }
  return {
    module,
    system: getSystem(module.systemId),
    bricks: REGISTRY.bricks.filter((brick) => module.bricks.includes(brick.id)),
    rules: REGISTRY.rules.filter((rule) => module.rules.includes(rule.id)),
    dependsOn: findModules(module.dependsOn),
    dependedOnBy: REGISTRY.modules.filter((candidate) => candidate.dependsOn.includes(module.id)),
    flows
  }
}

/**
 * 一条流程的数据。
 * @throws 流程编号不存在时抛出“没有找到”
 */
export function getFlow(flowId: string): FlowView {
  const flow = REGISTRY.flows.find((candidate) => candidate.id === flowId)
  if (flow === undefined) {
    throw notFoundError()
  }
  return toFlowView(flow)
}

/** 全部核心规则，以及各自约束的模块。 */
export function listRules(): RuleView[] {
  return REGISTRY.rules.map((rule) => ({
    rule,
    modules: REGISTRY.modules.filter((module) => module.rules.includes(rule.id))
  }))
}

/** 全部积木，以及各自涉及的模块。 */
export function listBricks(): BrickView[] {
  return REGISTRY.bricks.map((brick) => ({
    brick,
    modules: REGISTRY.modules.filter((module) => module.bricks.includes(brick.id))
  }))
}

/** 完整的登记表，供接口原样输出。 */
export function getRegistry(): Registry {
  return REGISTRY
}
