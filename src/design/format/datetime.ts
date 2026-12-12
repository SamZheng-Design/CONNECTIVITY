/**
 * 时间的文字格式。全站显示时间都经过这里。
 *
 * 数据库里的时间是 UTC；给人看的一律是北京时间，写成 2026-12-12 21:30。
 * 北京时间全年比 UTC 早 8 小时，没有夏令时，所以直接加 8 小时，不依赖运行环境的时区设置。
 */

const BEIJING_OFFSET_MILLISECONDS = 8 * 60 * 60 * 1000

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * 把存储格式的时间写成北京时间。
 * @param iso 存储格式的时间，例如 2026-12-12T13:30:00.000Z
 * @returns 例如 2026-12-12 21:30
 * @throws RangeError 传入的不是合法的时间时。宁可报错，也不显示一个可能不对的时间
 */
export function formatDateTime(iso: string): string {
  const timestamp = Date.parse(iso)
  if (Number.isNaN(timestamp)) {
    throw new RangeError(`不是合法的时间：${iso}`)
  }
  const beijing = new Date(timestamp + BEIJING_OFFSET_MILLISECONDS)
  const date = `${beijing.getUTCFullYear()}-${twoDigits(beijing.getUTCMonth() + 1)}-${twoDigits(beijing.getUTCDate())}`
  return `${date} ${twoDigits(beijing.getUTCHours())}:${twoDigits(beijing.getUTCMinutes())}`
}
