/**
 * 电子签服务的实测。
 *
 * 这一份守的是平台的边界（docs/PRE-SETTING.md 第 12.0 节）：
 * **签约效力在外部机构那里，平台只发指令、接结果。**
 * 所以这里要钉住的不是「签得对不对」，而是「平台存的是不是只有编号和状态」。
 */
import { describe, expect, it } from 'vitest'
import { getEsignProvider } from '../../src/providers/esign'

describe('电子签服务', () => {
  it('现阶段用的是模拟实现，并且诚实地说自己是模拟的', () => {
    const provider = getEsignProvider()
    expect(provider.name).toBe('simulated')
    // 界面上凡是用到它的地方都要带「示意」标签，靠的就是这个标志。
    expect(provider.simulated).toBe(true)
  })

  it('签完回给平台的只有一个外部编号，没有签名本身', async () => {
    const receipt = await getEsignProvider().sign({
      contractId: 'c-1',
      signerSubjectId: 's-1',
      signerName: '建邺物业',
      content: '房租每月 80,000 元'
    })
    expect(receipt.provider).toBe('simulated')
    expect(receipt.signedAt).not.toBe('')
    // 模拟出来的编号带前缀：万一混进真实环境，一眼认得出来。
    expect(receipt.externalId).toContain('simulated:')
    expect(receipt.externalId).toContain('c-1')
  })

  it('每次签都给一个不同的编号：两份合约不会共用一个凭证', async () => {
    const provider = getEsignProvider()
    const first = await provider.sign({
      contractId: 'c-1',
      signerSubjectId: 's-1',
      signerName: '甲',
      content: ''
    })
    const second = await provider.sign({
      contractId: 'c-1',
      signerSubjectId: 's-1',
      signerName: '甲',
      content: ''
    })
    expect(first.externalId).not.toBe(second.externalId)
  })
})
