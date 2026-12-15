/**
 * 电子签的模拟实现：不联系任何外部服务，点一下即视为签署。
 *
 * 界面上凡是用到它的地方都要带「示意」标签——不能让人把它当成真实发生的签约。
 *
 * 它返回的 externalId 是本地编的，带 `simulated:` 前缀：
 * 万一哪天模拟数据混进了真实环境，一眼就认得出来。
 */
import { newId } from '../../platform/crypto'
import type { EsignProvider, SignReceipt, SignRequest } from './types'

export const simulatedEsignProvider: EsignProvider = {
  name: 'simulated',
  simulated: true,
  sign(request: SignRequest): Promise<SignReceipt> {
    return Promise.resolve({
      externalId: `simulated:${request.contractId}:${newId()}`,
      provider: 'simulated',
      signedAt: new Date().toISOString()
    })
  }
}
