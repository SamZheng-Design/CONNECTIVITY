/**
 * “这件事他现在能不能做”的判定。权限三层判断里的第一、二层落到级别上之后，全站只用这一个函数。
 * 对应 docs/PRE-SETTING.md 第 3.3 节：级别不够时不是简单地拒绝，而是告诉调用方该带他去办哪一步。
 *
 * 负责：比较访问者现在的级别和动作要求的级别，给出下一步。
 * 不负责：把人带到哪个网址（见 src/platform/gate.ts）。
 */
import { meetsLevel } from './levels'
import type { AccessLevel } from './levels'

/**
 * 判定的结果。
 * allowed 可以做；sign_in 先登录；verify 先办实名或企业认证；onboard 先完成电子签和支付开户。
 */
export type AccessDecision = 'allowed' | 'sign_in' | 'verify' | 'onboard'

/**
 * 访问者能不能做一件要求某个级别的事；不能的话，下一步该办什么。
 * 级别是一级一级升的：已注册的人要做“已开户”才能做的事，下一步是先实名，不是直接开户。
 *
 * @param actual 访问者现在的级别。没登录是 visitor，登录后取当前身份的级别
 * @param required 这件事要求的最低级别
 */
export function decideAccess(actual: AccessLevel, required: AccessLevel): AccessDecision {
  if (meetsLevel(actual, required)) {
    return 'allowed'
  }
  if (actual === 'visitor') {
    return 'sign_in'
  }
  return actual === 'registered' ? 'verify' : 'onboard'
}
