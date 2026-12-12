/**
 * 认证级别，以及“够不够”的判断。对应 docs/PRE-SETTING.md 第 3.3 节的级别表。
 *
 * 负责：四个级别的先后顺序、中文名称、比较。
 * 不负责：某个动作需要哪个级别（由各功能在自己的入口处声明）；级别怎样提升（认证功能，积木 B03）。
 */

/** 主体可以达到的级别，从低到高。 */
export const SUBJECT_LEVELS = ['registered', 'verified', 'onboarded'] as const

/** 主体的认证级别：已注册、已实名、已开户。 */
export type SubjectLevel = (typeof SUBJECT_LEVELS)[number]

/** 访问者的级别。没登录的是访客，登录后取他当前代表的主体的级别。 */
export type AccessLevel = 'visitor' | SubjectLevel

const ORDER: Record<AccessLevel, number> = {
  visitor: 0,
  registered: 1,
  verified: 2,
  onboarded: 3
}

/** 级别的中文名称，全站统一用这一份。 */
export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  visitor: '访客',
  registered: '已注册',
  verified: '已实名',
  onboarded: '已开户'
}

/**
 * 实际级别是否达到了要求的级别。
 * @param actual 访问者现在的级别
 * @param required 这个动作要求的最低级别
 */
export function meetsLevel(actual: AccessLevel, required: AccessLevel): boolean {
  return ORDER[actual] >= ORDER[required]
}

/** 一段文字是不是合法的主体级别。用于把数据库里读出的值收窄成类型。 */
export function isSubjectLevel(value: string): value is SubjectLevel {
  return (SUBJECT_LEVELS as readonly string[]).includes(value)
}
