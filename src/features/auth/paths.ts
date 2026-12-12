/**
 * 账户功能的网址，集中在这一处。路由、页面、表单都从这里取，不各写各的。
 * 页头也要用到的三个（账户页、切换身份、退出）定义在 src/layouts/navigation.ts，这里原样引用。
 */
import { ACCOUNT_PATHS, LOGIN_ENTRY } from '../../layouts/navigation'

export const AUTH_PATHS = {
  /** 登录第一步：填手机号。 */
  login: LOGIN_ENTRY.href,
  /** 登录第二步：填验证码。 */
  loginCode: `${LOGIN_ENTRY.href}/code`,
  /** 退出登录（提交表单）。 */
  logout: ACCOUNT_PATHS.logout,
  /** 切换身份（提交表单）。 */
  identity: ACCOUNT_PATHS.identity,
  /** 账户与身份页。 */
  account: ACCOUNT_PATHS.account,
  /** 认证页。由认证功能负责；账户页上只放一个去那里的入口。 */
  verify: ACCOUNT_PATHS.verify,
  /** 添加企业（提交表单）。 */
  companies: `${ACCOUNT_PATHS.account}/companies`,
  /** 改个人身份的称呼（提交表单）。 */
  personName: `${ACCOUNT_PATHS.account}/name`
} as const
