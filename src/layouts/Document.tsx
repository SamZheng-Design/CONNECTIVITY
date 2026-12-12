/**
 * 整页的 HTML 外壳。
 *
 * 负责：文档类型、<head>、样式和脚本的引入；每个页面都带上调试开关（见 islands/debug.ts）。
 * 不负责：页头、页脚、导航（见 SiteShell.tsx）。
 */
import { html } from 'hono/html'
import type { Child } from 'hono/jsx'
import { staticAssetUrl } from './assets'

type DocumentProps = {
  /** 浏览器标签页上的标题。 */
  title: string
  /** 本页需要加载的交互块，写相对 /static/ 的路径。 */
  scripts?: string[]
  children?: Child
}

const SITE_NAME = 'DeepConnect'

/** 调试开关的交互块。每个页面都加载，所以任何页面都能用 ?debug=1。 */
export const DEBUG_SCRIPT = 'islands/layouts/debug.js'

export function Document(props: DocumentProps) {
  const scripts = [...(props.scripts ?? []), DEBUG_SCRIPT]
  return html`<!doctype html>${(
      <html lang="zh-CN">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>{`${props.title} · ${SITE_NAME}`}</title>
          <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
          <link rel="stylesheet" href={staticAssetUrl('app.css')} />
        </head>
        <body class="min-h-screen bg-canvas text-ink">
          {props.children}
          {scripts.map((path) => (
            <script type="module" src={staticAssetUrl(path)}></script>
          ))}
        </body>
      </html>
    )}`
}
