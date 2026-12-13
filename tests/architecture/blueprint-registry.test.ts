/**
 * 工程图登记表与代码、文档的一致性检查。
 * 登记表写错、漏登记、状态过期，都会在这里失败。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { REGISTRY } from '../../src/features/blueprint/registry'
import type { BuildStatus, ModuleDefinition } from '../../src/features/blueprint/registry'
import { listFiles } from './source-files'

const { systems, modules, flows, rules, bricks, gates } = REGISTRY

function duplicates(values: string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) !== index)
}

/** 按模块所属积木的完成情况，推算模块应有的状态。 */
function expectedStatus(module: ModuleDefinition): BuildStatus {
  const statusOf = (brickId: string) => bricks.find((brick) => brick.id === brickId)?.status
  const builtCount = module.bricks.filter((brickId) => statusOf(brickId) === 'built').length
  // 一块积木往往横跨好几个模块，但一轮只动得了其中一两个。
  // 所以“在建”看两件事：它所属的积木正在做，并且这个模块自己已经有代码了。
  // 只看积木的话，同一块积木牵涉的其他模块明明还没动工，也会被要求标成在建。
  const brickInProgress = module.bricks.some((brickId) => statusOf(brickId) === 'building')
  const started = module.files.length > 0
  if (builtCount === 0) {
    return brickInProgress && started ? 'building' : 'planned'
  }
  return builtCount === module.bricks.length ? 'built' : 'building'
}

describe('登记表内部自洽', () => {
  it('编号没有重复', () => {
    expect(duplicates(systems.map((system) => system.id))).toEqual([])
    expect(duplicates(modules.map((module) => module.id))).toEqual([])
    expect(duplicates(flows.map((flow) => flow.id))).toEqual([])
    expect(duplicates(rules.map((rule) => rule.id))).toEqual([])
    expect(duplicates(bricks.map((brick) => brick.id))).toEqual([])
    expect(duplicates(gates.map((gate) => gate.id))).toEqual([])
  })

  it('模块引用的系统、积木、规则、依赖都存在', () => {
    const problems: string[] = []
    for (const module of modules) {
      if (!systems.some((system) => system.id === module.systemId)) {
        problems.push(`${module.id}: 系统 ${module.systemId} 不存在`)
      }
      if (module.bricks.length === 0) {
        problems.push(`${module.id}: 没有登记积木`)
      }
      for (const brickId of module.bricks) {
        if (!bricks.some((brick) => brick.id === brickId)) {
          problems.push(`${module.id}: 积木 ${brickId} 不存在`)
        }
      }
      for (const ruleId of module.rules) {
        if (!rules.some((rule) => rule.id === ruleId)) {
          problems.push(`${module.id}: 规则 ${ruleId} 不存在`)
        }
      }
      for (const dependencyId of module.dependsOn) {
        if (dependencyId === module.id || !modules.some((candidate) => candidate.id === dependencyId)) {
          problems.push(`${module.id}: 依赖 ${dependencyId} 不存在或指向自己`)
        }
      }
    }
    expect(problems).toEqual([])
  })

  it('每个系统至少有一个模块，流程的每一步都指向存在的模块', () => {
    const problems: string[] = []
    for (const system of systems) {
      if (!modules.some((module) => module.systemId === system.id)) {
        problems.push(`系统 ${system.id} 下没有模块`)
      }
    }
    for (const flow of flows) {
      for (const step of flow.steps) {
        if (step.moduleIds.length === 0) {
          problems.push(`${flow.id} / ${step.name}: 没有登记模块`)
        }
        for (const moduleId of step.moduleIds) {
          if (!modules.some((module) => module.id === moduleId)) {
            problems.push(`${flow.id} / ${step.name}: 模块 ${moduleId} 不存在`)
          }
        }
      }
    }
    expect(problems).toEqual([])
  })

  it('积木按清单顺序完成：已完成的排在最前面，同一时间最多只有一块在进行', () => {
    const firstUnfinished = bricks.findIndex((brick) => brick.status !== 'built')
    const afterFirstUnfinished = firstUnfinished === -1 ? [] : bricks.slice(firstUnfinished)
    expect(afterFirstUnfinished.filter((brick) => brick.status === 'built').map((brick) => brick.id)).toEqual(
      []
    )
    expect(bricks.filter((brick) => brick.status === 'building').length).toBeLessThanOrEqual(1)
    expect(afterFirstUnfinished.slice(1).filter((brick) => brick.status === 'building')).toEqual([])
  })

  it('模块的状态与它所属积木的完成情况一致', () => {
    const problems = modules
      .filter((module) => module.status !== expectedStatus(module))
      .map((module) => `${module.id}: 登记为 ${module.status}，按积木应为 ${expectedStatus(module)}`)
    expect(problems).toEqual([])
  })
})

describe('登记表与代码一致', () => {
  it('已有代码的模块：登记的位置、文件、测试都真实存在', () => {
    const problems: string[] = []
    for (const module of modules.filter((candidate) => candidate.status !== 'planned')) {
      for (const path of [module.directory, ...module.files.map((file) => file.path), ...module.tests]) {
        if (!existsSync(path)) {
          problems.push(`${module.id}: ${path} 不存在`)
        }
      }
      if (module.files.length === 0) {
        problems.push(`${module.id}: 状态是 ${module.status}，却没有登记文件`)
      }
    }
    expect(problems).toEqual([])
  })

  it('待建的模块：代码位置还不存在，也没有登记文件', () => {
    const problems: string[] = []
    for (const module of modules.filter((candidate) => candidate.status === 'planned')) {
      if (existsSync(module.directory)) {
        problems.push(`${module.id}: ${module.directory} 已存在，状态却是待建`)
      }
      if (module.files.length > 0 || module.tests.length > 0) {
        problems.push(`${module.id}: 待建模块不应登记文件或测试`)
      }
    }
    expect(problems).toEqual([])
  })

  it('src、tests、ops、.github 下的每个文件都登记在且只登记在一个模块里', () => {
    const registered = modules.flatMap((module) => [
      ...module.files.map((file) => file.path),
      ...module.tests
    ])
    const actual = [
      ...listFiles('src'),
      ...listFiles('tests'),
      ...listFiles('ops'),
      ...(existsSync('.github') ? listFiles('.github') : [])
    ]
    expect(duplicates(registered)).toEqual([])
    expect(actual.filter((path) => !registered.includes(path))).toEqual([])
  })

  it('src/features 下的每个目录都对应一个模块', () => {
    const featureDirectories = readdirSync('src/features', { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `src/features/${entry.name}`)
    const moduleDirectories = modules.map((module) => module.directory)
    expect(featureDirectories.filter((directory) => !moduleDirectories.includes(directory))).toEqual([])
  })
})

describe('登记表与文档一致', () => {
  const preSetting = readFileSync('docs/PRE-SETTING.md', 'utf8')
  const workflow = readFileSync('docs/WORKFLOW.md', 'utf8')

  /** 取出文档里某一节的全文：从该节标题到下一个同级标题之前。 */
  function section(document: string, heading: string): string {
    const start = document.indexOf(`\n${heading}`)
    if (start === -1) {
      throw new Error(`文档里找不到这一节：${heading}`)
    }
    const next = document.indexOf('\n## ', start + 1)
    return document.slice(start, next === -1 ? undefined : next)
  }

  /** 取出一节里以某种编号开头的表格行，返回每行各列的文字。 */
  function tableRows(text: string, idPattern: string): string[][] {
    return [...text.matchAll(new RegExp(`^\\| (${idPattern}) \\|(.+)\\|$`, 'gm'))].map((match) => [
      match[1] ?? '',
      ...(match[2] ?? '').split('|').map((cell) => cell.trim())
    ])
  }

  /** 比较文字时忽略两处写法差异：句末的句号，以及直引号和弯引号。 */
  function normalize(text: string): string {
    return text.replace(/[“”"]/g, '"').replace(/。$/, '')
  }

  const statusInDocument: Record<BuildStatus, string> = {
    built: '已完成',
    building: '进行中',
    planned: '未开始'
  }

  it('核心规则的编号和文字与 PRE-SETTING 第 5 节逐字一致', () => {
    const documented = tableRows(section(preSetting, '## 5. 核心规则'), 'R\\d+').map(
      (row) => `${row[0]} ${normalize(row[1] ?? '')}`
    )
    expect(documented).toEqual(rules.map((rule) => `${rule.id} ${normalize(rule.text)}`))
  })

  it('积木的编号、名称、状态与 PRE-SETTING 第 11 节一致', () => {
    const documented = tableRows(section(preSetting, '## 11. 积木清单'), 'B\\d{2}').map(
      (row) => `${row[0]} ${row[1]} ${row[4]}`
    )
    expect(documented).toEqual(
      bricks.map((brick) => `${brick.id} ${brick.name} ${statusInDocument[brick.status]}`)
    )
  })

  it('工序的编号和名称与 WORKFLOW 第 2 节一致', () => {
    const documented = tableRows(section(workflow, '## 2. 六道工序'), 'G\\d').map(
      (row) => `${row[0]} ${row[1]}`
    )
    expect(documented).toEqual(gates.map((gate) => `${gate.id} ${gate.name}`))
  })

  it('每块状态不是“未开始”的积木，在 WORKFLOW 第 6 节都有一份积木记录', () => {
    const records = section(workflow, '## 6. 积木记录')
    const missing = bricks
      .filter((brick) => brick.status !== 'planned' && !records.includes(`\n### ${brick.id} ${brick.name}`))
      .map((brick) => brick.id)
    expect(missing).toEqual([])
  })
})
