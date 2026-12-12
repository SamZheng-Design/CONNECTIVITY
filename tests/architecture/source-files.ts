/**
 * 读取仓库里源码文件的辅助函数，供模块边界检查和工程图一致性检查使用。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 一个源码文件：相对仓库根目录的路径（用 / 分隔）和全文。 */
export type SourceFile = {
  path: string
  content: string
}

/**
 * 列出某个目录下的全部文件（含子目录），返回相对仓库根目录的路径，按字母排序。
 * @param directory 相对仓库根目录的目录，例如 'src'
 */
export function listFiles(directory: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`
    if (entry.isDirectory()) {
      found.push(...listFiles(path))
    } else {
      found.push(path)
    }
  }
  return found.sort()
}

/** 读取某个目录下的全部 .ts 和 .tsx 文件。 */
export function readSourceFiles(directory: string): SourceFile[] {
  return listFiles(directory)
    .filter((path) => path.endsWith('.ts') || path.endsWith('.tsx'))
    .map((path) => ({ path, content: readFileSync(join(process.cwd(), path), 'utf8') }))
}
