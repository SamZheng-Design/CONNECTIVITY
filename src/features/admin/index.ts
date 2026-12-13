/**
 * 运营后台的对外出口。其他功能只能从这里引用本功能。
 *
 * adminRoutes      后台首页和认证审核的网址
 * templateRoutes   模板管理的网址（B04）
 * ADMIN_PATHS      本功能的网址
 * TEMPLATE_PATHS   模板管理的网址
 * ADMIN_SECTIONS   后台有哪几个栏目，各自开没开
 */
export { ADMIN_PATHS } from './paths'
export { adminRoutes } from './routes'
export { ADMIN_SECTIONS } from './sections'
export type { AdminSection } from './sections'
export { TEMPLATE_PATHS } from './templates.paths'
export { templateRoutes } from './templates.routes'
