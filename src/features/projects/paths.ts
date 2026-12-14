/**
 * 项目功能的网址，集中在这一处。
 * 项目页用短地址 /p/:projectId，因为它是全站被分享得最多的页面。
 */

export const PROJECT_PATHS = {
  /** 发起项目。 */
  create: '/projects/new',
  /** 项目页 · 概览。 */
  project: (projectId: string): string => `/p/${projectId}`,
  /**
   * 项目页 · 生意：这门生意怎么算、各方分多少。
   *
   * 地址归在这里而不是 model 功能自己那边，因为它是项目的一个子页；
   * 这样项目页链过去不用反过来引用 model 功能，省掉一圈相互引用。
   */
  model: (projectId: string): string => `/p/${projectId}/model`,
  /** 套用一个已有的模型（提交表单）。 */
  applyTemplate: (projectId: string): string => `/p/${projectId}/model/apply`,
  /** 自己加一个量（提交表单）。 */
  addQuantity: (projectId: string): string => `/p/${projectId}/model/quantities`,
  /** 自己加一条参数（提交表单）。 */
  addParameter: (projectId: string): string => `/p/${projectId}/model/parameters`,
  /** 自己加一个角色（提交表单）。 */
  addRole: (projectId: string): string => `/p/${projectId}/model/roles`,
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
