/**
 * 电子签服务的出口。业务代码从这里取，不直接引用某个实现。
 */
import { simulatedEsignProvider } from './simulated'
import type { EsignProvider } from './types'

export type { EsignProvider, SignReceipt, SignRequest } from './types'

/**
 * 取当前使用的电子签服务。
 * 现阶段只有模拟实现。接入易签宝一类的服务商时，在这里按配置返回对应的实现。
 */
export function getEsignProvider(): EsignProvider {
  return simulatedEsignProvider
}
