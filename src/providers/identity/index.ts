/**
 * 实名核验服务的出口。业务代码从这里取，不直接引用某个实现。
 */
import { simulatedIdentityProvider } from './simulated'
import type { IdentityProvider } from './types'

export type { IdentityCheckOutcome, IdentityProvider } from './types'

/**
 * 取当前使用的实名核验服务。
 * 现阶段只有模拟实现。接入真实服务商时，在这里按配置返回对应的实现。
 */
export function getIdentityProvider(): IdentityProvider {
  return simulatedIdentityProvider
}
