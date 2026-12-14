/**
 * 双确认的那两件事：名字和说明。
 *
 * 单独放一个文件，是因为页面和组件要用它们。
 * 依赖规则 5：页面和组件只能从 service 引用类型，不能引用它导出的值——
 * 那条规则是为了逼着数据由 routes 传进来，而不是让组件自己去取。
 * 这几个是写死的文案，不是数据，所以放在这里，两边都引用得到。
 */

/**
 * 为什么是两件事，不是一个「同意」按钮：
 *
 *   这两件事会分开出问题。有人觉得生意能做、但自己这份不合理；
 *   也有人觉得自己这份划算、但整个盘子不靠谱。
 *   合成一个按钮就看不出是哪一种，发起方也就不知道该改模型还是改条款。
 */
export const CONFIRMATION_KINDS = ['work', 'benefit'] as const

/** 双确认的两件事之一。建表时的 CHECK 用的是同一套词（见迁移 0012）。 */
export type ConfirmationKindValue = (typeof CONFIRMATION_KINDS)[number]

export const CONFIRMATION_LABELS: Record<ConfirmationKindValue, string> = {
  work: '认可事',
  benefit: '认可利'
}

export const CONFIRMATION_HINTS: Record<ConfirmationKindValue, string> = {
  work: '这门生意这么做，我认。看的是经营账：规模、收支、可分配现金。',
  benefit: '我这一份，我认。看的是参与账：我承担什么角色、拿多少。'
}

export function isConfirmationKind(value: string): value is ConfirmationKindValue {
  return value === 'work' || value === 'benefit'
}
