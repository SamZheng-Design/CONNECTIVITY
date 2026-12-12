/**
 * 全局声明。
 * 构建时由 vite.config.ts 注入，测试时由 vitest.config.ts 注入。
 */

/** 本次构建的编号。用于静态资源网址的版本参数，以及健康检查的输出。 */
declare const __BUILD_ID__: string
