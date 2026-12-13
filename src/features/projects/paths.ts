/**
 * 项目功能的网址，集中在这一处。
 * 项目页用短地址 /p/:projectId，因为它是全站被分享得最多的页面。
 */

export const PROJECT_PATHS = {
  /** 发起项目。 */
  create: '/projects/new',
  /** 项目页 · 概览。 */
  project: (projectId: string): string => `/p/${projectId}`,
  /** 发布项目（提交表单）。 */
  publish: (projectId: string): string => `/p/${projectId}/publish`,
  /** 申请加入（提交表单）。 */
  apply: (projectId: string): string => `/p/${projectId}/apply`,
  /** 关注（提交表单）。 */
  follow: (projectId: string): string => `/p/${projectId}/follow`,
  /** 审批一份申请（提交表单）。 */
  review: (projectId: string): string => `/p/${projectId}/applications`,
  /** 推进到下一阶段（提交表单）。 */
  advance: (projectId: string): string => `/p/${projectId}/advance`,
  /** 终止项目（提交表单）。 */
  terminate: (projectId: string): string => `/p/${projectId}/terminate`,
  /** 发出一个邀请链接（提交表单）。 */
  invite: (projectId: string): string => `/p/${projectId}/invites`,
  /** 邀请入口：别人拿着邀请码进来的地方。 */
  join: (projectId: string, code: string): string => `/p/${projectId}/join/${code}`
} as const
