/**
 * 账户功能的对外出口。其他功能只能从这里引用本功能。
 *
 * authRoutes       登录、退出、切换身份、账户页的网址
 * installSession   在每个请求开始时认出访问者。由应用入口安装一次
 * loginRedirect    需要登录的页面发现访问者没登录时，返回它：带去登录，登录之后回到原处
 * AUTH_PATHS       本功能的网址
 */
export { AUTH_PATHS } from './paths'
export { authRoutes } from './routes'
export { installSession, loginRedirect } from './session'
