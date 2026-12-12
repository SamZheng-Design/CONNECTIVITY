/**
 * 实名核验服务的测试。现阶段只有模拟实现：不联系任何外部服务，一律回答“没有结论，请人工审核”。
 */
import { describe, expect, it } from 'vitest'
import { getIdentityProvider } from '../../src/providers/identity'
import { simulatedIdentityProvider } from '../../src/providers/identity/simulated'

describe('实名核验 · 模拟实现', () => {
  it('写明自己是模拟的', () => {
    expect(simulatedIdentityProvider.name).toBe('simulated')
    expect(simulatedIdentityProvider.simulated).toBe(true)
  })

  it('个人和企业都不给结论，交给人工审核，不管填的是什么', async () => {
    expect(
      await simulatedIdentityProvider.checkPerson({ legalName: '张三', idNumber: '11010519491231002X' })
    ).toBe('needs_review')
    expect(await simulatedIdentityProvider.checkPerson({ legalName: '', idNumber: '' })).toBe('needs_review')
    expect(
      await simulatedIdentityProvider.checkCompany({
        legalName: '样品有限公司',
        creditCode: '91350100M000100Y43',
        legalRepresentative: '李四'
      })
    ).toBe('needs_review')
  })

  it('现在取到的就是模拟实现', () => {
    expect(getIdentityProvider()).toBe(simulatedIdentityProvider)
  })
})
