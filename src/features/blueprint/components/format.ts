/**
 * 工程图里通用的文字格式。
 */

/** 把序号写成两位数：1 写成 01。 */
export function formatOrdinal(value: number): string {
  return String(value).padStart(2, '0')
}

/** 登记表里用 "." 表示仓库根目录，显示时换成看得懂的说法。 */
export function formatDirectory(directory: string): string {
  return directory === '.' ? '仓库根目录' : directory
}
