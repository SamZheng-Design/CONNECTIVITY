/**
 * 项目功能的入参结构。
 *
 * 负责：项目名称、一句话简介、背景、申请留言、终止原因、邀请说明是否合规，并整理成统一的写法。
 * 不负责：这个人有没有权限做（见 service.ts 和 src/domain/lifecycle）。
 */
import { z } from 'zod'

/** 项目名称：1 到 60 个字。 */
export const projectNameSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写项目名称。').max(60, '项目名称不要超过 60 个字。'))

/** 一句话简介：1 到 200 个字。项目卡片上显示它。 */
export const projectSummarySchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请写一句话简介。').max(200, '简介不要超过 200 个字。'))

/** 背景：可以不写，最多 2000 个字。 */
export const backgroundSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(2000, '背景不要超过 2000 个字。'))

/** 申请加入时写的一句话：可以不写，最多 200 个字。 */
export const applyNoteSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(200, '留言不要超过 200 个字。'))

/** 终止原因：必须写，10 到 200 个字。终止是不可逆的，必须说清楚为什么。 */
export const terminateReasonSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(
    z
      .string()
      .min(10, '请把终止的原因写清楚，至少 10 个字。项目终止之后不可恢复，各方都会看到这段话。')
      .max(200, '终止原因不要超过 200 个字。')
  )

/** 邀请链接的说明：可以不写，最多 60 个字，例如“给场地方”。 */
export const inviteNoteSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(60, '说明不要超过 60 个字。'))

/**
 * 邀请的角色意向：这封邀请冲着哪个角色去的。
 *
 * 可以不选——“随便拉个人进来看看”也是正当的邀请。
 * 表单里没选时提交的是空串，这里换成 null 交给下一层。
 */
export const inviteRoleSchema = z.string().transform((input) => (input.trim() === '' ? null : input.trim()))

/** 项目的公开范围。 */
export const VISIBILITIES = ['invite_only', 'public'] as const
export type Visibility = (typeof VISIBILITIES)[number]

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  invite_only: '仅邀请',
  public: '公开到首页'
}

export const VISIBILITY_HINTS: Record<Visibility, string> = {
  invite_only: '不出现在首页。只有拿到邀请链接的人进得来。',
  public: '出现在首页的项目流上，所有人都看得到摘要。'
}

export function isVisibility(value: string): value is Visibility {
  return (VISIBILITIES as readonly string[]).includes(value)
}
