/**
 * 短信服务的测试。
 *
 * 现阶段只有模拟实现：不发短信，验证码由登录页直接显示。
 * 这里把“模拟的必须自己说自己是模拟的”做成硬性检查，页面靠这个标记决定要不要显示“示意”。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getSmsProvider } from '../../src/providers/sms'
import type { SmsProvider } from '../../src/providers/sms'
import { simulatedSmsProvider } from '../../src/providers/sms/simulated'
import { listFiles } from '../architecture/source-files'

describe('模拟的短信服务', () => {
  it('自己写明是模拟的，名字也叫 simulated', () => {
    expect(simulatedSmsProvider.simulated).toBe(true)
    expect(simulatedSmsProvider.name).toBe('simulated')
  })

  it('发送验证码：什么都不发，也不报错', async () => {
    await expect(simulatedSmsProvider.sendLoginCode('13800000000', '123456')).resolves.toBeUndefined()
  })

  it('不发起任何对外请求：源码里没有网络调用', () => {
    for (const file of listFiles('src/providers/sms')) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).not.toMatch(/(^|[^.\w])fetch\(/)
      expect(source, file).not.toContain('XMLHttpRequest')
    }
  })
})

describe('getSmsProvider', () => {
  it('现阶段返回的是模拟实现', () => {
    expect(getSmsProvider()).toBe(simulatedSmsProvider)
  })

  it('每次取到的是同一个', () => {
    expect(getSmsProvider()).toBe(getSmsProvider())
  })

  it('返回的东西符合接口：有名字、有是否模拟的标记、能发验证码', () => {
    const provider: SmsProvider = getSmsProvider()
    expect(provider.name.length).toBeGreaterThan(0)
    expect(typeof provider.simulated).toBe('boolean')
    expect(typeof provider.sendLoginCode).toBe('function')
  })
})
