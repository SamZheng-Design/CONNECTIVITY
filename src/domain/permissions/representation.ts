/**
 * “我现在代表谁”的判断。权限三层判断里的第二层（第一层是是否登录，第三层是在项目里的身份，积木 B05）。
 *
 * 负责：一个账户与一个主体之间是什么关系；能不能以某个主体的身份操作。
 * 不负责：代表关系怎样建立（账户功能和认证功能）。
 */

/** 代表一个企业主体时的权限范围：管理员可以管理代表关系，经办人只能以企业身份办事。 */
export const REPRESENTATION_SCOPES = ['admin', 'operator'] as const

export type RepresentationScope = (typeof REPRESENTATION_SCOPES)[number]

/** 账户与主体的关系：本人（个人主体），或者企业主体的管理员、经办人。 */
export type IdentityScope = 'owner' | RepresentationScope

/** 关系的中文名称。 */
export const IDENTITY_SCOPE_LABELS: Record<IdentityScope, string> = {
  owner: '本人',
  admin: '管理员',
  operator: '经办人'
}

/** 一段文字是不是合法的关系。用于把数据库里读出的值收窄成类型。 */
export function isIdentityScope(value: string): value is IdentityScope {
  return value === 'owner' || (REPRESENTATION_SCOPES as readonly string[]).includes(value)
}

/**
 * 这个账户能不能以某个主体的身份操作。
 * @param subjects 这个账户可以代表的全部主体
 * @param subjectId 想要代表的主体
 */
export function canActAs(subjects: readonly { id: string }[], subjectId: string): boolean {
  return subjects.some((subject) => subject.id === subjectId)
}
