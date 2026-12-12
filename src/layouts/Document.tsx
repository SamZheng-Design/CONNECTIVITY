/**
 * 整页的 HTML 外壳。
 *
 * 负责：文档类型、<head>、样式和脚本的引入。
 * 不负责：页头、页脚、导航（积木 B01 加入）。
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

export function Document(props: DocumentProps) {
  const scripts = props.scripts ?? []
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
