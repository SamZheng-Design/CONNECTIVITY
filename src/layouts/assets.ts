/**
 * 静态资源的网址。
 *
 * 负责：给样式和脚本的网址加上构建编号，使每次发布后浏览器都取到新文件。
 * 不负责：资源本身的构建（见 vite.config.ts）。
 */
import { BUILD_ID } from '../platform/build'

/**
 * @param path 相对 /static/ 的路径，例如 'app.css' 或 'islands/blueprint/navigation.js'
 * @returns 带构建编号的完整路径
 */
export function staticAssetUrl(path: string): string {
  return `/static/${path}?v=${BUILD_ID}`
}
