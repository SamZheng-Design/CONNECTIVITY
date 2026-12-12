/**
 * 实名核验服务的接口：拿姓名和证件号码去问外部的认证服务商“对不对得上”。
 *
 * 业务代码只认这个接口，不认具体的服务商。
 * 接入真实服务时新增一个实现，并在 index.ts 里切换，业务代码不动。
 *
 * 核验的结果只是给审核的人看的一个参考：通过还是驳回，仍然由运营人员决定。
 */

/**
 * 核验的结果。
 * needs_review 服务没有给出结论，完全靠人工审核；matched 对得上；mismatched 对不上。
 */
export type IdentityCheckOutcome = 'needs_review' | 'matched' | 'mismatched'

export interface IdentityProvider {
  /** 实现的名字，写进认证申请和操作记录，便于事后知道一份申请是怎么核验的。 */
  readonly name: string
  /** 是不是模拟的。模拟时不联系任何外部服务。 */
  readonly simulated: boolean
  /**
   * 核验一个自然人。服务联系不上时抛错。
   * @param input.idNumber 18 位居民身份证号码
   */
  checkPerson(input: { legalName: string; idNumber: string }): Promise<IdentityCheckOutcome>
  /**
   * 核验一家企业。服务联系不上时抛错。
   * @param input.creditCode 18 位统一社会信用代码
   */
  checkCompany(input: {
    legalName: string
    creditCode: string
    legalRepresentative: string
  }): Promise<IdentityCheckOutcome>
}
