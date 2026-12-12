/**
 * 时间的存储格式。
 *
 * 负责：把时间写成数据库里统一的文字；做加减。
 * 不负责：给人看的时间格式（见 src/design/format/datetime.ts）。
 *
 * 数据库里的时间一律是 UTC，形如 2026-12-12T13:30:00.000Z。
 * 这种写法的先后顺序与文字的字典顺序一致，所以 SQL 里可以直接比较大小。
 */

/** 把时间写成存储格式。 */
export function toIso(date: Date): string {
  return date.toISOString()
}

/**
 * 在一个时间上加若干秒。
 * @param seconds 可以是负数
 */
export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000)
}
