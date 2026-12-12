/**
 * 谁是运营人员。运营人员可以进运营后台，审核认证申请。
 *
 * 现阶段的做法：运营人员的手机号写在配置里（wrangler.jsonc 的 STAFF_PHONES，逗号分隔）。
 * 这里只负责读这份名单并判断；名单从哪里来由调用方传入。
 */

const SEPARATOR = /[\s,，;；]+/

/**
 * 把配置里的名单拆成一个个手机号。
 * @param raw 配置的原文；没有配置时为 undefined
 */
export function parseStaffPhones(raw: string | undefined): string[] {
  if (raw === undefined) {
    return []
  }
  return raw.split(SEPARATOR).filter((phone) => phone !== '')
}

/**
 * 一个手机号是不是运营人员。没有配置名单时，谁都不是。
 * @param phone 账户的手机号
 * @param raw 配置的原文
 */
export function isStaffPhone(phone: string, raw: string | undefined): boolean {
  return parseStaffPhones(raw).includes(phone)
}
