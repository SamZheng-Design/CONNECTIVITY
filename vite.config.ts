/**
 * 构建配置。分两步：
 *   1. vite build --mode client  打包浏览器里运行的交互块和样式，输出到 dist/static
 *   2. vite build                打包服务端，输出 dist/_worker.js 和 dist/_routes.json
 * 第二步不会清空 dist，所以第一步的产物会保留。
 *
 * 交互块的约定：src/features/<功能>/islands/ 目录下的每个 .ts 或 .tsx 文件是一个入口，
 * 打包为 dist/static/islands/<功能>/<文件名>.js。
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import build from '@hono/vite-build/cloudflare-pages'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const FEATURES_DIRECTORY = 'src/features'
const STYLESHEET_ENTRY = 'src/design/app.css'

/** 找出所有交互块入口。返回值的键是输出文件名（不含扩展名），值是源文件路径。 */
function discoverIslandEntries(): Record<string, string> {
  const entries: Record<string, string> = {}
  if (!existsSync(FEATURES_DIRECTORY)) {
    return entries
  }
  for (const feature of readdirSync(FEATURES_DIRECTORY, { withFileTypes: true })) {
    if (!feature.isDirectory()) {
      continue
    }
    const islandsDirectory = join(FEATURES_DIRECTORY, feature.name, 'islands')
    if (!existsSync(islandsDirectory)) {
      continue
    }
    for (const file of readdirSync(islandsDirectory, { withFileTypes: true })) {
      const extension = ['.tsx', '.ts'].find((candidate) => file.name.endsWith(candidate))
      if (!file.isFile() || extension === undefined) {
        continue
      }
      const islandName = file.name.slice(0, -extension.length)
      entries[`islands/${feature.name}/${islandName}`] = join(islandsDirectory, file.name)
    }
  }
  return entries
}

export default defineConfig(({ mode }) => {
  if (mode === 'client') {
    return {
      plugins: [tailwindcss()],
      build: {
        outDir: 'dist/static',
        emptyOutDir: false,
        copyPublicDir: false,
        rollupOptions: {
          input: { ...discoverIslandEntries(), app: STYLESHEET_ENTRY },
          output: {
            entryFileNames: '[name].js',
            chunkFileNames: 'chunks/[name]-[hash].js',
            assetFileNames: '[name][extname]'
          }
        }
      }
    }
  }
  return {
    plugins: [build()],
    define: {
      __BUILD_ID__: JSON.stringify(Date.now().toString(36))
    }
  }
})
