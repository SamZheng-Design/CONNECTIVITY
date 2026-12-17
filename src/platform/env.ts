/**
 * 运行环境的类型定义。
 *
 * 负责：声明 Cloudflare 提供的绑定（数据库等），以及每次请求携带的变量。
 * 不负责：任何业务逻辑。
 */
import type { Viewer } from './viewer'

/** Cloudflare 注入的资源。新增数据库、文件存储等绑定时在这里登记。 */
export type Bindings = {
  /** Cloudflare D1 数据库。 */
  DB: D1Database
}

/** 每次请求期间可读写的变量。 */
export type RequestVariables = {
  /** 本次请求的编号。出现在响应头、错误信息和日志里，用于定位问题。 */
  requestId: string
  /** 当前登录的访问者。没登录时是 null。由账户功能在每个请求开始时填上。 */
  viewer: Viewer | null
  /**
   * 还要办、而且没读过的通知有几条。没登录时是 0。
   *
   * 和 viewer 一样在每个请求开始时填一次：消息入口在页头上，每一页都要用。
   * 没登录的请求不查库。
   */
  unreadCount: number
}

/** 传给 Hono 的环境类型，全站统一使用。 */
export type AppEnv = {
  Bindings: Bindings
  Variables: RequestVariables
}
