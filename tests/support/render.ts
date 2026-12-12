/**
 * 组件测试用的渲染辅助：把一个组件经由真实的响应输出成文本，与线上的输出路径一致。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'

/** 可以交给 context.html 输出的东西：组件的返回值、一段文本，或它们的 Promise。 */
export type Renderable = Parameters<Context['html']>[0]

/**
 * 把组件输出成 HTML 文本。
 * @param component 组件的返回值，例如 Button({ children: '确认' })
 */
export async function render(component: Renderable): Promise<string> {
  const app = new Hono()
  app.get('/', (context) => context.html(component))
  return (await app.request('/')).text()
}

/** 数一数某段文字在页面里出现了几次。 */
export function countOccurrences(page: string, fragment: string): number {
  return page.split(fragment).length - 1
}
