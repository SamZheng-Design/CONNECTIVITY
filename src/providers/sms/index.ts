/**
 * 短信服务的出口。业务代码从这里取短信服务，不直接引用某个实现。
 */
import { simulatedSmsProvider } from './simulated'
import type { SmsProvider } from './types'

export type { SmsProvider } from './types'

/**
 * 取当前使用的短信服务。
 * 现阶段只有模拟实现。接入真实服务商时，在这里按配置返回对应的实现。
 */
export function getSmsProvider(): SmsProvider {
  return simulatedSmsProvider
}
