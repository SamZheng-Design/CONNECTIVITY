/**
 * 广场的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块回答：**项目还不存在的时候，人怎么碰上。**
 *
 * 项目页只对项目里的人开放（R12），Marketplace 只列在募资的项目。
 * 可是大量的碰头发生在更早——「我有个空场地」「我想找人一起干」，
 * 这时候连项目都还没有。
 *
 * 广场和项目之间只有一条线：**帖子关联角色**（PRE-SETTING 第 3.4 节 J8）。
 * 一个帖子不只是「我有个场地」，而是「我这个场地可以去承担那个项目的房东角色」。
 */
export { PostCard } from './components/PostCard'
export { PLAZA_FAILURES, PLAZA_NOTICES, resolvePlazaNotice } from './notices'
export { PLAZA_PATHS, plazaRoutes } from './routes'
export { closePost, getPlaza, getPost, getPostsForRole, post } from './service'
export type { PlazaView, PlazaWriteResult, PostView } from './service'
