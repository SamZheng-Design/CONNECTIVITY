/**
 * 构建配置。分两步：
 *   1. vite build --mode client  打包浏览器里运行的交互块和样式，输出到 dist/static
 *   2. vite build                打包服务端，输出 dist/_worker.js 和 dist/_routes.json
 * 第二步不会清空 dist，所以第一步的产物会保留。
 *
 * 交互块的约定：src/features/<功能>/islands/ 目录下的每个 .ts 或 .tsx 文件是一个入口，
 * 打包为 dist/static/islands/<功能>/<文件名>.js。
 * 另有一处全站共用的：src/layouts/islands/，打包为 dist/static/islands/layouts/<文件名>.js。
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import build from '@hono/vite-build/cloudflare-pages'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const FEATURES_DIRECTORY = 'src/features'
/** 全站共用的交互块所在的目录，以及它们在产物里的分组名。 */
const SHARED_ISLANDS = { group: 'layouts', directory: 'src/layouts/islands' }
const STYLESHEET_ENTRY = 'src/design/app.css'

/** 列出交互块所在的全部目录：每个功能一个，外加全站共用的一个。group 是产物里的分组名。 */
function listIslandDirectories(): { group: string; directory: string }[] {
  const directories = [SHARED_ISLANDS]
  if (existsSync(FEATURES_DIRECTORY)) {
    for (const feature of readdirSync(FEATURES_DIRECTORY, { withFileTypes: true })) {
      if (feature.isDirectory()) {
        directories.push({
          group: feature.name,
          directory: join(FEATURES_DIRECTORY, feature.name, 'islands')
        })
      }
    }
  }
  return directories.filter((candidate) => existsSync(candidate.directory))
}

/**
 * 找出所有交互块入口。返回值的键是输出文件名（不含扩展名），值是源文件路径。
 * 两个入口的输出文件名相同时报错，例如某个功能目录恰好也叫 layouts。
 */
function discoverIslandEntries(): Record<string, string> {
  const entries: Record<string, string> = {}
  for (const { group, directory } of listIslandDirectories()) {
    for (const file of readdirSync(directory, { withFileTypes: true })) {
      const extension = ['.tsx', '.ts'].find((candidate) => file.name.endsWith(candidate))
      if (!file.isFile() || extension === undefined) {
        continue
      }
      const entryName = `islands/${group}/${file.name.slice(0, -extension.length)}`
      const source = join(directory, file.name)
      if (entries[entryName] !== undefined) {
        throw new Error(`两个交互块的输出文件名相同：${entries[entryName]} 和 ${source}`)
      }
      entries[entryName] = source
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
