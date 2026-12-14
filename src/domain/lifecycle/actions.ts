/**
 * 在一个项目里，谁在这个阶段能做哪些事。权限三层判断里的第三层（docs/PRE-SETTING.md 第 2.4 节 BE1）。
 *
 * 负责：项目内身份的清单、“他能不能做这件事”的判断、行动面板上该显示哪一件事。
 * 不负责：认证级别够不够（第一、二层，见 src/domain/permissions）；数据库（见 src/features/projects/repo.ts）。
 *
 * 这个文件不引用除同目录之外的任何东西：纯计算，可以单独测。
 */
import { isFinal } from './stages'
import type { ProjectStage } from './stages'

/**
 * 一个主体在一个项目里的身份。
 *   initiator 发起方：建项目的那一方，有且只有一个
 *   member    成员：已经进来的参与方
 *   applicant 申请中：提了申请，等发起方审批
 *   follower  关注：只看，不参与
 *   outsider  项目外的人（含没登录的访客）
 */
export const PROJECT_ROLES = ['initiator', 'member', 'applicant', 'follower', 'outsider'] as const
export type ProjectRole = (typeof PROJECT_ROLES)[number]

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  initiator: '发起方',
  member: '成员',
  applicant: '申请中',
  follower: '关注',
  outsider: '项目外'
}

/** 项目里可以做的事。B05 只实现其中的骨架部分，其余由后面的积木接上。 */
export const PROJECT_ACTIONS = [
  'view_summary',
  'view_detail',
  'follow',
  'apply',
  'discuss',
  'edit_model',
  'publish_proposal',
  'confirm_proposal',
  'publish',
  'invite',
  'review_application',
  'advance',
  'terminate'
] as const
export type ProjectAction = (typeof PROJECT_ACTIONS)[number]

export const PROJECT_ACTION_LABELS: Record<ProjectAction, string> = {
  view_summary: '看摘要',
  view_detail: '看全部内容',
  follow: '关注',
  apply: '申请加入',
  discuss: '讨论',
  edit_model: '改这门生意怎么算',
  publish_proposal: '把谈定的结果定格成一版方案',
  confirm_proposal: '确认这一版方案',
  publish: '发布项目',
  invite: '邀请',
  review_application: '审批申请',
  advance: '推进到下一阶段',
  terminate: '终止项目'
}

/** 算不算项目里的人：发起方和成员。申请中和关注的人还不是。 */
export function isInsider(role: ProjectRole): boolean {
  return role === 'initiator' || role === 'member'
}

/**
 * 一个人在这个项目、这个阶段，能做哪些事。
 *
 * 几条硬规矩：
 *   草稿只有发起方看得见，别人一律当作没有这个项目（BE2，由 service 落实成“页面不存在”）。
 *   终止和结束之后谁都不能再做事，只能看（第 4.3 节）。
 *   R12：项目内成员之间全透明；项目外的人只看得到摘要。
 *
 * @param role 这个人在项目里的身份
 * @param stage 项目现在在哪个阶段
 * @param isPublic 项目是不是公开的。仅邀请的项目，项目外的人看不到
 */
export function allowedActions(role: ProjectRole, stage: ProjectStage, isPublic: boolean): ProjectAction[] {
  // 草稿期只有发起方进得来。
  if (stage === 'draft') {
    return role === 'initiator'
      ? ['view_summary', 'view_detail', 'edit_model', 'publish', 'invite', 'terminate']
      : []
  }

  const actions: ProjectAction[] = []

  // 看：成员看全部，其余看摘要；仅邀请的项目，项目外的人连摘要也看不到。
  if (isInsider(role)) {
    actions.push('view_summary', 'view_detail')
  } else if (isPublic) {
    actions.push('view_summary')
  } else if (role === 'applicant' || role === 'follower') {
    // 被邀请进来关注或申请过的人，即便项目不公开也看得到摘要。
    actions.push('view_summary')
  } else {
    return []
  }

  // 结束和终止之后，只剩下看。
  if (isFinal(stage)) {
    return actions
  }

  // 还没进来的人：可以关注、可以申请。
  if (role === 'outsider' || role === 'follower') {
    actions.push('apply')
  }
  if (role === 'outsider') {
    actions.push('follow')
  }

  // 项目里的人可以讨论，也可以对当前那一版方案逐人确认。
  //
  // 确认谁都能做（只要是项目里的人），发布只有发起方能做：
  // 这正是 R13 的分界——条款线下谈定、由发起方录入，但认不认要各方自己点头。
  if (isInsider(role)) {
    actions.push('discuss', 'confirm_proposal')
  }

  // 发起方的权限：改模型、邀请、审批、推进、终止。
  //
  // 为什么只有发起方改得了：条款是线下谈定的，线上只是把谈定的结果录进来（R13）。
  // 别人看得到、拉得动自己那份试算，但改不了这个项目本身的数——
  // 否则一份方案会有好几个版本同时在跑，谁也说不清签的是哪一版。
  if (role === 'initiator') {
    actions.push('edit_model', 'publish_proposal', 'invite', 'review_application', 'advance', 'terminate')
  }

  return actions
}

/** 他能不能做这件事。 */
export function canDo(
  role: ProjectRole,
  stage: ProjectStage,
  isPublic: boolean,
  action: ProjectAction
): boolean {
  return allowedActions(role, stage, isPublic).includes(action)
}

/**
 * 这个项目现在对他是不是存在。
 * 草稿只对发起方存在；仅邀请的项目只对沾边的人存在。
 * 不存在时一律按“页面不存在”处理，不透露项目的存在（BE2）。
 */
export function isVisible(role: ProjectRole, stage: ProjectStage, isPublic: boolean): boolean {
  return allowedActions(role, stage, isPublic).length > 0
}

/** 行动面板上写的那一件事：这个阶段、这个身份，现在最该做什么。没有就为 null。 */
export function primaryActionOf(
  role: ProjectRole,
  stage: ProjectStage,
  isPublic: boolean
): { action: ProjectAction; text: string } | null {
  const allowed = allowedActions(role, stage, isPublic)
  if (allowed.includes('publish')) {
    return { action: 'publish', text: '把项目发布出去，让别人看得到、进得来。' }
  }
  if (allowed.includes('advance') && stage === 'forming') {
    return { action: 'advance', text: '线下谈定之后，把结果录成方案版本发布出去。' }
  }
  if (allowed.includes('advance')) {
    return { action: 'advance', text: '这一阶段的事办完了就推进到下一步。' }
  }
  if (allowed.includes('apply')) {
    return { action: 'apply', text: '申请加入这个项目，发起方会收到你的申请。' }
  }
  if (allowed.includes('discuss')) {
    return { action: 'discuss', text: '有想法就在讨论区说；改方案要由发起方出新版本。' }
  }
  return null
}

/** 一段文字是不是合法的项目内身份。 */
export function isProjectRole(value: string): value is ProjectRole {
  return (PROJECT_ROLES as readonly string[]).includes(value)
}
