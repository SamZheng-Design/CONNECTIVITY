/**
 * 实名核验的模拟实现：不联系任何外部服务，一律回答“没有结论，请人工审核”。
 * 所以演示版本里每一份认证申请都要由运营人员在后台点通过或驳回。
 */
import type { IdentityProvider } from './types'

export const simulatedIdentityProvider: IdentityProvider = {
  name: 'simulated',
  simulated: true,
  checkPerson() {
    return Promise.resolve('needs_review')
  },
  checkCompany() {
    return Promise.resolve('needs_review')
  }
}
