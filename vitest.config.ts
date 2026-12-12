/**
 * 自动测试配置。
 * 测试文件放在 tests/ 下，目录结构与 src/ 对应。
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: {
    __BUILD_ID__: JSON.stringify('test')
  },
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'hono/jsx' }
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 60000
  }
})
