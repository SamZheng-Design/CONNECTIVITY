/**
 * 工程图组件的测试：只测那些在真实登记表下暂时走不到的显示分支。
 * 其余显示由 routes.test.ts 通过真实页面覆盖。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { describe, expect, it } from 'vitest'
import { PositionStrip } from '../../../src/features/blueprint/components/PositionStrip'
import type { BrickDefinition } from '../../../src/features/blueprint/registry'

const BRICK: BrickDefinition = {
  id: 'X1',
  name: '示例积木',
  scope: '范围',
  outcome: '做完能看到的东西',
  status: 'planned'
}

/** 把组件经由真实的响应输出成文本。 */
async function render(component: Parameters<Context['html']>[0]): Promise<string> {
  const app = new Hono()
  app.get('/', (context) => context.html(component))
  return (await app.request('/')).text()
}

describe('PositionStrip', () => {
  it('三格都有积木时，各写出编号、名称和做完能看到什么', async () => {
    const page = await render(PositionStrip({ position: { previous: BRICK, current: BRICK, next: BRICK } }))
    expect(page.split('>X1<').length - 1).toBe(3)
    expect(page.split('做完能看到的东西').length - 1).toBe(3)
  })

  it('一块都没完成：“上一步”写明还没有完成的积木', async () => {
    const page = await render(PositionStrip({ position: { previous: null, current: BRICK, next: BRICK } }))
    expect(page).toContain('还没有完成的积木。')
    expect(page).not.toContain('全部积木都已完成。')
  })

  it('全部完成：“这一步”和“下一步”各有说法，不留空白', async () => {
    const page = await render(PositionStrip({ position: { previous: BRICK, current: null, next: null } }))
    expect(page).toContain('全部积木都已完成。')
    expect(page).toContain('这是最后一块。')
  })

  it('只有“这一步”那一格用实线墨色边框', async () => {
    const page = await render(PositionStrip({ position: { previous: BRICK, current: BRICK, next: BRICK } }))
    expect(page.split('border-ink bg-surface').length - 1).toBe(1)
  })
})
