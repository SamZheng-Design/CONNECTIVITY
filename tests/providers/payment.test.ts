/**
 * 支付与虚拟账户服务的测试。
 *
 * 守两件事：
 *   一、模拟实现必须把自己标成 simulated，界面才知道要带「示意」标签。
 *   二、它返回的编号带 `simulated:` 前缀——万一混进真实环境，一眼认得出来。
 */
import { describe, expect, it } from 'vitest'
import { getPaymentProvider } from '../../src/providers/payment'
import { simulatedPaymentProvider } from '../../src/providers/payment/simulated'

describe('支付与虚拟账户', () => {
  it('现在用的是模拟实现，并且它老实承认自己是模拟的', () => {
    const provider = getPaymentProvider()
    expect(provider.name).toBe('simulated')
    expect(provider.simulated).toBe(true)
  })

  it('开户回来的编号带 simulated 前缀，并带着项目编号', async () => {
    const receipt = await simulatedPaymentProvider.openAccount({
      projectId: 'p-1',
      projectName: '某个项目'
    })
    expect(receipt.externalId).toContain('simulated:acct:')
    expect(receipt.externalId).toContain('p-1')
    expect(receipt.provider).toBe('simulated')
    expect(Number.isNaN(Date.parse(receipt.openedAt))).toBe(false)
  })

  it('到账回来的流水号带 simulated 前缀，并带着那一笔的编号', async () => {
    const receipt = await simulatedPaymentProvider.collect({
      contributionId: 'c-1',
      accountExternalId: 'simulated:acct:p-1',
      payerSubjectId: 's-1',
      payerName: '出钱的人',
      amountCents: 123_456
    })
    expect(receipt.externalId).toContain('simulated:pay:')
    expect(receipt.externalId).toContain('c-1')
    expect(receipt.provider).toBe('simulated')
    expect(Number.isNaN(Date.parse(receipt.paidAt))).toBe(false)
  })

  it('同一笔收两次，流水号不一样——每一次都是独立的一笔', async () => {
    const request = {
      contributionId: 'c-1',
      accountExternalId: 'simulated:acct:p-1',
      payerSubjectId: 's-1',
      payerName: '出钱的人',
      amountCents: 1
    }
    const first = await simulatedPaymentProvider.collect(request)
    const second = await simulatedPaymentProvider.collect(request)
    expect(first.externalId).not.toBe(second.externalId)
  })
})
