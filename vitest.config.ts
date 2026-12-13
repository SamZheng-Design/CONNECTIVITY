/**
 * 自动测试配置。
 * 测试文件放在 tests/ 下，目录结构与 src/ 对应。
 *
 * 覆盖率：统计 src 下的全部代码，低于门槛时测试失败。
 * 交互块不计入：它们只在浏览器里运行，由浏览器走查（npm run walk）覆盖，这里统计不到。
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
    hookTimeout: 60000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/islands/**'],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage',
      thresholds: {
        statements: 95,
        // 分支暂定 88：见 docs/WORKFLOW.md 第 5 节 DR-017。
        // 差的那几个分支是 `x.ok ? x.value : ''` 这类兜底，真实数据下走不到。
        // 清理掉这些写法之后调回 90，在那之前不许再往下调。
        branches: 88,
        functions: 95,
        lines: 95
      }
    }
  }
})
