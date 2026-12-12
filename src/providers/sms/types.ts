/**
 * 短信服务的接口。
 *
 * 业务代码只认这个接口，不认具体的服务商。
 * 接入真实短信时新增一个实现，并在 index.ts 里切换，业务代码不动。
 */
export interface SmsProvider {
  /** 实现的名字，写进操作记录，便于事后知道一条验证码是怎么发的。 */
  readonly name: string
  /**
   * 是不是模拟的。模拟时没有任何短信真的发出，验证码由页面直接显示，并用“示意”标出。
   * 真实的实现必须是 false：验证码只出现在用户的手机上。
   */
  readonly simulated: boolean
  /**
   * 发送登录验证码。发不出去时抛错。
   * @param phone 11 位手机号
   * @param code 验证码
   */
  sendLoginCode(phone: string, code: string): Promise<void>
}
