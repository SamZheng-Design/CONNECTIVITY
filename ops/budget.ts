/**
 * 构建产物的体积预算。运维把关的一项：产物突然变大，往往意味着误打包了不该进来的东西。
 *
 * 用法：先执行 npm run build，再执行 npm run budget。npm run check 已包含这一步。
 * 预算是上限，不是目标。超出时命令失败；要调高上限，先在 docs/WORKFLOW.md 的决策记录里写明原因。
 */
import { existsSync, readdirSync, statSync } from 'node:fs'

/** 一项预算：某个产物最大可以有多少字节（未压缩）。 */
type Budget = {
  label: string
  path: string
  limitBytes: number
}

const FIXED_BUDGETS: Budget[] = [
  { label: '服务端', path: 'dist/_worker.js', limitBytes: 1_000_000 },
  { label: '样式', path: 'dist/static/app.css', limitBytes: 60_000 }
]

/** 每个交互块、每个共用代码块各自的上限。 */
const ISLANDS_DIRECTORY = 'dist/static/islands'
const ISLAND_LIMIT_BYTES = 30_000
const CHUNKS_DIRECTORY = 'dist/static/chunks'
const CHUNK_LIMIT_BYTES = 60_000

/** 列出某个目录下的全部 .js 文件（含子目录）。目录不存在时返回空列表。 */
function listScripts(directory: string): string[] {
  if (!existsSync(directory)) {
    return []
  }
  const found: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`
    if (entry.isDirectory()) {
      found.push(...listScripts(path))
    } else if (entry.name.endsWith('.js')) {
      found.push(path)
    }
  }
  return found.sort()
}

function formatKilobytes(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} KB`
}

const budgets: Budget[] = [
  ...FIXED_BUDGETS,
  ...listScripts(ISLANDS_DIRECTORY).map((path) => ({
    label: '交互块',
    path,
    limitBytes: ISLAND_LIMIT_BYTES
  })),
  ...listScripts(CHUNKS_DIRECTORY).map((path) => ({
    label: '共用代码块',
    path,
    limitBytes: CHUNK_LIMIT_BYTES
  }))
]

let failures = 0
for (const budget of budgets) {
  if (!existsSync(budget.path)) {
    console.log(`✗ ${budget.label}  ${budget.path}  不存在。先执行 npm run build`)
    failures += 1
    continue
  }
  const size = statSync(budget.path).size
  const withinBudget = size <= budget.limitBytes
  const mark = withinBudget ? '✓' : '✗'
  console.log(
    `${mark} ${budget.label}  ${budget.path}  ${formatKilobytes(size)} / 上限 ${formatKilobytes(budget.limitBytes)}`
  )
  if (!withinBudget) {
    failures += 1
  }
}

if (failures > 0) {
  console.log(`体积预算：${failures} 项不通过`)
  process.exitCode = 1
} else {
  console.log(`体积预算：${budgets.length} 项全部通过`)
}
