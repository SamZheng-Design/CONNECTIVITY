import { describe, expect, it } from 'vitest'
import { REGISTRY } from '../../../src/features/blueprint/registry'
import {
  getFlow,
  getModule,
  getOverview,
  getRegistry,
  getSystem,
  listBricks,
  listFlows,
  listRules,
  listSystems
} from '../../../src/features/blueprint/service'
import { AppError } from '../../../src/platform/errors'

/** 断言一个函数抛出的是“没有找到”。 */
function expectNotFound(action: () => unknown): void {
  let thrown: unknown
  try {
    action()
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBeInstanceOf(AppError)
  expect((thrown as AppError).code).toBe('not_found')
}

describe('总览', () => {
  const overview = getOverview()

  it('三种状态的模块数加起来等于模块总数', () => {
    const { built, building, planned } = overview.counts
    expect(built + building + planned).toBe(overview.moduleCount)
    expect(overview.moduleCount).toBe(REGISTRY.modules.length)
  })

  it('各系统下的模块加起来不重不漏', () => {
    const listed = overview.systems.flatMap((systemView) => systemView.modules.map((module) => module.id))
    expect([...listed].sort()).toEqual(REGISTRY.modules.map((module) => module.id).sort())
  })

  it('积木的完成数不超过总数，且与登记表一致', () => {
    expect(overview.bricksTotal).toBe(REGISTRY.bricks.length)
    expect(overview.bricksBuilt).toBe(REGISTRY.bricks.filter((brick) => brick.status === 'built').length)
    expect(overview.bricksBuilt).toBeLessThanOrEqual(overview.bricksTotal)
  })
})

describe('系统', () => {
  it('序号从 1 开始连续排列，顺序与登记表一致', () => {
    const systems = listSystems()
    expect(systems.map((systemView) => systemView.number)).toEqual(systems.map((_, index) => index + 1))
    expect(systems.map((systemView) => systemView.system.id)).toEqual(
      REGISTRY.systems.map((system) => system.id)
    )
  })

  it('每个系统的状态统计只统计它自己的模块', () => {
    for (const systemView of listSystems()) {
      const { built, building, planned } = systemView.counts
      expect(built + building + planned).toBe(systemView.modules.length)
      expect(systemView.modules.every((module) => module.systemId === systemView.system.id)).toBe(true)
    }
  })

  it('按编号取一个系统；编号不存在时报“没有找到”', () => {
    expect(getSystem('engineering').system.name).toBe('工程支撑')
    expectNotFound(() => getSystem('no-such-system'))
  })
})

describe('模块', () => {
  it('编号不存在时报“没有找到”', () => {
    expectNotFound(() => getModule('no-such-module'))
  })

  it('带出所属系统、积木和规则', () => {
    const view = getModule('platform')
    expect(view.system.system.id).toBe('foundation')
    expect(view.bricks.map((brick) => brick.id)).toEqual(view.module.bricks)
    expect(view.rules.map((rule) => rule.id)).toEqual(view.module.rules)
  })

  it('“它依赖”和“依赖它的”互为镜像', () => {
    for (const module of REGISTRY.modules) {
      const view = getModule(module.id)
      for (const dependency of view.dependsOn) {
        const reverse = getModule(dependency.id).dependedOnBy.map((candidate) => candidate.id)
        expect(reverse).toContain(module.id)
      }
      for (const dependent of view.dependedOnBy) {
        expect(dependent.dependsOn).toContain(module.id)
      }
    }
  })

  it('“参与的流程”列出的步数，正是流程里提到这个模块的那几步', () => {
    for (const module of REGISTRY.modules) {
      for (const moduleFlow of getModule(module.id).flows) {
        const expected = moduleFlow.flow.steps
          .map((step, index) => (step.moduleIds.includes(module.id) ? index + 1 : 0))
          .filter((stepNumber) => stepNumber > 0)
        expect(moduleFlow.stepNumbers).toEqual(expected)
        expect(moduleFlow.stepNumbers.length).toBeGreaterThan(0)
      }
    }
  })
})

describe('流程', () => {
  it('步骤从 1 开始编号，每一步的模块都换成了模块本身，一个不少', () => {
    for (const flowView of listFlows()) {
      expect(flowView.steps.map((step) => step.number)).toEqual(
        flowView.flow.steps.map((_, index) => index + 1)
      )
      flowView.steps.forEach((step, index) => {
        expect(step.modules.map((module) => module.id)).toEqual(flowView.flow.steps[index]?.moduleIds)
      })
    }
  })

  it('按编号取一条流程；编号不存在时报“没有找到”', () => {
    expect(getFlow('rule-chain').flow.name).toBe('规则链')
    expectNotFound(() => getFlow('no-such-flow'))
  })
})

describe('规则与积木', () => {
  it('每条规则下列出的，正是登记了这条规则的模块', () => {
    for (const ruleView of listRules()) {
      expect(ruleView.modules.every((module) => module.rules.includes(ruleView.rule.id))).toBe(true)
    }
    expect(listRules().map((ruleView) => ruleView.rule.id)).toEqual(REGISTRY.rules.map((rule) => rule.id))
  })

  it('每条核心规则至少有一个模块负责执行', () => {
    const orphans = listRules()
      .filter((ruleView) => ruleView.modules.length === 0)
      .map((ruleView) => ruleView.rule.id)
    expect(orphans).toEqual([])
  })

  it('每块积木至少涉及一个模块', () => {
    const empty = listBricks()
      .filter((brickView) => brickView.modules.length === 0)
      .map((brickView) => brickView.brick.id)
    expect(empty).toEqual([])
  })
})

describe('完整登记表', () => {
  it('原样返回六张表', () => {
    expect(Object.keys(getRegistry()).sort()).toEqual([
      'bricks',
      'flows',
      'gates',
      'modules',
      'rules',
      'systems'
    ])
  })
})
