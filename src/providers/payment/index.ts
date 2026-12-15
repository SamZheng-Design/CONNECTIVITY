/**
 * 支付与虚拟账户服务的出口。业务代码从这里取，不直接引用某个实现。
 */
import { simulatedPaymentProvider } from './simulated'
import type { PaymentProvider } from './types'

export type {
  AccountReceipt,
  CollectReceipt,
  CollectRequest,
  OpenAccountRequest,
  PaymentProvider
} from './types'

/**
 * 取当前使用的支付服务。
 * 现阶段只有模拟实现。接入持牌支付机构时，在这里按配置返回对应的实现。
 */
export function getPaymentProvider(): PaymentProvider {
  return simulatedPaymentProvider
}
