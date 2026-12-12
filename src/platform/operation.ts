/**
 * 一次写入操作的环境：是哪个请求、发生在什么时刻。
 *
 * 各功能的 service 在写入数据和操作记录时都要用到这两样。
 * 把“现在几点”作为入参传进去，而不是在 service 里自己取，是为了让自动测试能指定时间。
 */
export type Operation = {
  /** 本次请求的编号。 */
  requestId: string
  /** 这次操作发生的时刻。 */
  now: Date
}
