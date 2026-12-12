import { describe, expect, it } from 'vitest'
import { blueprintRoutes } from '../../../src/features/blueprint'
import { REGISTRY } from '../../../src/features/blueprint/registry'
import type { Registry } from '../../../src/features/blueprint/registry'
import app from '../../../src/index'
import type { ErrorBody } from '../../../src/platform/errors'

/** 取一个页面，断言它是 200 的 HTML，返回全文。 */
async function getPage(path: string): Promise<string> {
  const response = await blueprintRoutes.request(path)
  expect(response.status, path).toBe(200)
  expect(response.headers.get('content-type'), path).toContain('text/html')
  return response.text()
}

/** 数一数某段文字在页面里出现了几次。 */
function count(page: string, fragment: string): number {
  return page.split(fragment).length - 1
}

describe('GET /blueprint 总览', () => {
  it('每个系统一行、每个模块一格，并加载流程高亮的交互块', async () => {
    const page = await getPage('/blueprint')
    expect(count(page, 'data-block="blueprint/SystemRow"')).toBe(REGISTRY.systems.length)
    expect(count(page, 'data-module-id="')).toBe(REGISTRY.modules.length)
    for (const module of REGISTRY.modules) {
      expect(page).toContain(`data-module-id="${module.id}"`)
    }
    expect(page).toContain('/static/islands/blueprint/flow-highlight.js?v=test')
  })

  it('每条流程一个按钮和一块步骤区，初始都不选中、不展开', async () => {
    const page = await getPage('/blueprint')
    for (const flow of REGISTRY.flows) {
      expect(page).toContain(`data-flow-button="${flow.id}" aria-pressed="false"`)
      expect(page).toMatch(new RegExp(`data-flow-panel="${flow.id}" hidden`))
    }
    const stepCount = REGISTRY.flows.reduce((total, flow) => total + flow.steps.length, 0)
    expect(count(page, 'data-step-number="')).toBe(stepCount)
  })
})

describe('GET /blueprint/systems/:systemId 系统', () => {
  it('每个系统都有页面，列出它自己的全部模块', async () => {
    for (const system of REGISTRY.systems) {
      const page = await getPage(`/blueprint/systems/${system.id}`)
      const modules = REGISTRY.modules.filter((module) => module.systemId === system.id)
      expect(page).toContain(`<title>${system.name} · DeepConnect</title>`)
      expect(count(page, 'data-module-id="'), system.id).toBe(modules.length)
    }
  })

  it('第一个系统没有“上一个”，最后一个系统没有“下一个”', async () => {
    const first = REGISTRY.systems[0]
    const last = REGISTRY.systems[REGISTRY.systems.length - 1]
    expect(await getPage(`/blueprint/systems/${first?.id}`)).not.toContain('←')
    expect(await getPage(`/blueprint/systems/${last?.id}`)).not.toContain('→')
  })

  it('系统编号不存在：返回 404 的错误页', async () => {
    const response = await app.request('/blueprint/systems/no-such-system')
    expect(response.status).toBe(404)
    expect(await response.text()).toContain('data-block="layouts/ErrorPage"')
  })
})

describe('GET /blueprint/modules/:moduleId 模块', () => {
  it('每个模块都有页面，写明名称、代码位置和登记的每个文件', async () => {
    for (const module of REGISTRY.modules) {
      const page = await getPage(`/blueprint/modules/${module.id}`)
      expect(page).toContain(`<title>${module.name} · DeepConnect</title>`)
      expect(page).toContain(module.directory === '.' ? '仓库根目录' : module.directory)
      for (const file of module.files) {
        expect(page, `${module.id} ${file.path}`).toContain(file.path)
      }
      for (const testPath of module.tests) {
        expect(page, `${module.id} ${testPath}`).toContain(testPath)
      }
    }
  })

  it('待建的模块明说还没有文件，不留空白', async () => {
    const planned = REGISTRY.modules.find((module) => module.status === 'planned')
    expect(planned).toBeDefined()
    expect(await getPage(`/blueprint/modules/${planned?.id}`)).toContain('尚未开始，还没有文件。')
  })

  it('模块编号不存在：返回 404 的错误页', async () => {
    const response = await app.request('/blueprint/modules/no-such-module')
    expect(response.status).toBe(404)
    expect(await response.text()).toContain('data-block="layouts/ErrorPage"')
  })
})

describe('GET /blueprint/flows 与 /blueprint/flows/:flowId 流程', () => {
  it('列表页列出每条流程', async () => {
    const page = await getPage('/blueprint/flows')
    for (const flow of REGISTRY.flows) {
      expect(page).toContain(`href="/blueprint/flows/${flow.id}"`)
    }
  })

  it('每条流程都有页面，写出每一步，并能回到总览高亮它', async () => {
    for (const flow of REGISTRY.flows) {
      const page = await getPage(`/blueprint/flows/${flow.id}`)
      for (const step of flow.steps) {
        expect(page, `${flow.id} ${step.name}`).toContain(step.name)
      }
      expect(page).toContain(`href="/blueprint#flow=${flow.id}"`)
    }
  })

  it('流程编号不存在：返回 404 的错误页', async () => {
    const response = await app.request('/blueprint/flows/no-such-flow')
    expect(response.status).toBe(404)
    expect(await response.text()).toContain('data-block="layouts/ErrorPage"')
  })
})

describe('GET /blueprint/rules 与 /blueprint/bricks', () => {
  it('规则页列出全部核心规则的编号', async () => {
    const page = await getPage('/blueprint/rules')
    for (const rule of REGISTRY.rules) {
      expect(page).toContain(`>${rule.id}<`)
    }
  })

  it('积木页列出全部积木和六道工序', async () => {
    const page = await getPage('/blueprint/bricks')
    for (const brick of REGISTRY.bricks) {
      expect(page).toContain(`>${brick.id}<`)
    }
    for (const gate of REGISTRY.gates) {
      expect(page).toContain(`>${gate.id}<`)
      expect(page).toContain(gate.name)
    }
  })
})

describe('GET /api/blueprint 登记表数据', () => {
  it('返回完整的登记表', async () => {
    const response = await blueprintRoutes.request('/api/blueprint')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    const body = (await response.json()) as Registry
    expect(body).toEqual(JSON.parse(JSON.stringify(REGISTRY)))
  })

  it('它下面不存在的地址：返回统一结构的 404', async () => {
    const response = await app.request('/api/blueprint/no-such-thing')
    expect(response.status).toBe(404)
    expect(((await response.json()) as ErrorBody).error.code).toBe('not_found')
  })
})

describe('代码位置的显示', () => {
  it('登记为仓库根目录的模块，页面上写“仓库根目录”，而不是一个点', async () => {
    const rootModule = REGISTRY.modules.find((module) => module.directory === '.')
    expect(rootModule).toBeDefined()
    const page = await getPage(`/blueprint/modules/${rootModule?.id}`)
    expect(page).toContain('仓库根目录')
    expect(page).not.toContain('>.</dd>')
  })
})

describe('当前位置的显示', () => {
  it('总览页和积木页都标出上一步、这一步、下一步', async () => {
    const firstUnfinished = REGISTRY.bricks.findIndex((brick) => brick.status !== 'built')
    const current = REGISTRY.bricks[firstUnfinished]
    const previous = REGISTRY.bricks[firstUnfinished - 1]
    expect(current).toBeDefined()
    expect(previous).toBeDefined()
    for (const path of ['/blueprint', '/blueprint/bricks']) {
      const page = await getPage(path)
      expect(count(page, 'data-block="blueprint/PositionStrip"'), path).toBe(1)
      const strip = page.slice(page.indexOf('data-block="blueprint/PositionStrip"'))
      const currentSlot = strip.slice(
        strip.indexOf('data-position-slot="这一步"'),
        strip.indexOf('data-position-slot="下一步"')
      )
      const previousSlot = strip.slice(0, strip.indexOf('data-position-slot="这一步"'))
      expect(currentSlot, path).toContain(`>${current?.id}<`)
      expect(currentSlot, path).toContain(current?.name)
      expect(previousSlot, path).toContain(`>${previous?.id}<`)
    }
  })
})
