/**
 * 运营后台的网址，集中在这一处。后台首页的网址取自全站导航（身份菜单里的入口用的是同一个）。
 */
import { ADMIN_ENTRY } from '../../layouts/navigation'

const VERIFICATIONS = `${ADMIN_ENTRY.href}/verifications`

export const ADMIN_PATHS = {
  /** 后台首页。 */
  home: ADMIN_ENTRY.href,
  /** 认证审核：申请的列表。 */
  verifications: VERIFICATIONS,
  /** 一份认证申请的详情。 */
  verification: (requestId: string): string => `${VERIFICATIONS}/${requestId}`,
  /** 通过一份申请（提交表单）。 */
  approve: (requestId: string): string => `${VERIFICATIONS}/${requestId}/approve`,
  /** 驳回一份申请（提交表单）。 */
  reject: (requestId: string): string => `${VERIFICATIONS}/${requestId}/reject`
} as const
