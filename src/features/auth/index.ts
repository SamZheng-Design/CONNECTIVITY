/**
 * 账户功能的对外出口。其他功能只能从这里引用本功能。
 *
 * authRoutes       登录、退出、切换身份、账户页的网址
 * installSession   在每个请求开始时认出访问者。由应用入口安装一次
 * loginRedirect    需要登录的页面发现访问者没登录时，返回它：带去登录，登录之后回到原处
 * AUTH_PATHS       本功能的网址
 * phoneSchema、maskPhone   手机号的入参结构和打码
 *
 * 下面几样供认证功能使用。主体和代表关系两张表归本功能读写，所以认证功能要动它们时从这里取：
 * markSubjectVerifiedStatement   把一个主体升为“已实名”的语句，放进认证审核那一批里
 * markSubjectOnboardedStatement  把一个主体从“已实名”升为“已开户”的语句
 * listRepresentatives、authorizeOperator、revokeOperator   企业的代表名单，授权和撤销经办人
 */
export { AUTH_PATHS } from './paths'
export { authRoutes } from './routes'
export { maskPhone, phoneSchema } from './schema'
export { installSession, loginRedirect } from './session'
export { markSubjectOnboardedStatement, markSubjectVerifiedStatement } from './subjects.repo'
export {
  authorizeOperator,
  listRepresentatives,
  MAX_OPERATORS_PER_COMPANY,
  revokeOperator
} from './subjects.service'
export type { AuthorizeOperatorResult, Representative, RevokeOperatorResult } from './subjects.service'
