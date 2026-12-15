/**
 * 支付与虚拟账户的模拟实现：不联系任何外部机构，点一下即视为开户、到账。
 *
 * 界面上凡是用到它的地方都要带「示意」标签——不能让人以为真的有钱动过。
 *
 * 返回的编号带 `simulated:` 前缀：万一哪天模拟数据混进了真实环境，一眼认得出来。
 */
import { newId } from '../../platform/crypto'
import type {
  AccountReceipt,
  CollectReceipt,
  CollectRequest,
  OpenAccountRequest,
  PaymentProvider
} from './types'

export const simulatedPaymentProvider: PaymentProvider = {
  name: 'simulated',
  simulated: true,
  openAccount(request: OpenAccountRequest): Promise<AccountReceipt> {
    return Promise.resolve({
      externalId: `simulated:acct:${request.projectId}`,
      provider: 'simulated',
      openedAt: new Date().toISOString()
    })
  },
  collect(request: CollectRequest): Promise<CollectReceipt> {
    return Promise.resolve({
      externalId: `simulated:pay:${request.contributionId}:${newId()}`,
      provider: 'simulated',
      paidAt: new Date().toISOString()
    })
  }
}
