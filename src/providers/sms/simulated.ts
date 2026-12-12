/**
 * 短信服务的模拟实现：不发短信。验证码由登录页直接显示出来，并用“示意”标出。
 */
import type { SmsProvider } from './types'

export const simulatedSmsProvider: SmsProvider = {
  name: 'simulated',
  simulated: true,
  sendLoginCode(): Promise<void> {
    return Promise.resolve()
  }
}
