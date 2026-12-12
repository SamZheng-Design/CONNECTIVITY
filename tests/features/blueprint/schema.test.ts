import { describe, expect, it } from 'vitest'
import { FLOW_HASH_KEY, formatModuleIds, parseModuleIds } from '../../../src/features/blueprint/schema'

describe('模块编号在页面属性里的写法', () => {
  it('写出去再读回来，内容和顺序不变', () => {
    const moduleIds = ['ledger', 'domain-money', 'settlement']
    expect(parseModuleIds(formatModuleIds(moduleIds))).toEqual(moduleIds)
  })

  it('空列表写成空字符串；空字符串和缺失的属性都读成空列表', () => {
    expect(formatModuleIds([])).toBe('')
    expect(parseModuleIds('')).toEqual([])
    expect(parseModuleIds(undefined)).toEqual([])
  })

  it('只有一个编号时不带分隔符', () => {
    expect(formatModuleIds(['entry'])).toBe('entry')
    expect(parseModuleIds('entry')).toEqual(['entry'])
  })
})

describe('记住所选流程的键', () => {
  it('是一个可以直接放进网址的词', () => {
    expect(FLOW_HASH_KEY).toMatch(/^[a-z]+$/)
  })
})
