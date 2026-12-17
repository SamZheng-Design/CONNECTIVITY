/**
 * 运营后台的对外出口。其他功能只能从这里引用本功能。
 *
 * adminRoutes        后台首页和认证审核的网址
 * templateRoutes     模板管理的网址（B04）
 * moderationRoutes   上架审核和内容管理的网址（B15）
 * ADMIN_PATHS        本功能的网址
 * TEMPLATE_PATHS     模板管理的网址
 * MODERATION_PATHS   上架审核和内容管理的网址
 * ADMIN_SECTIONS     后台有哪几个栏目，各自开没开
 * listRemovedProjectIds  被平台下架的项目。Marketplace 拿它把那几个剔掉
 */
export { ADMIN_PATHS } from './paths'
export { adminRoutes } from './routes'
export { listRemovedProjectIds } from './moderation.repo'
export { MODERATION_PATHS } from './moderation.paths'
export { moderationRoutes } from './moderation.routes'
export { ADMIN_SECTIONS } from './sections'
export type { AdminSection } from './sections'
export { TEMPLATE_PATHS } from './templates.paths'
export { templateRoutes } from './templates.routes'
