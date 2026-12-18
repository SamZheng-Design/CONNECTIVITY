/**
 * 全站导航的条目。页头和页脚都从这里取，改条目、改顺序只动这一个文件。
 *
 * 负责：每个入口的名称、网址、是否已经开放。
 * 不负责：入口长什么样（见 SiteHeader.tsx、SiteFooter.tsx）。
 *
 * 还没建成的入口也列在这里，但 available 为 false：页面上显示为“尚未开放”，不输出链接，不留死链。
 * 页面建好、能用了，就把 available 改成 true。标签说的是“能不能用”，不是“那块积木做完没有”
 * （docs/WORKFLOW.md DR-045）。自动测试会核对两件事：
 * 还没开工的积木不许有开放的入口；开放的入口必须真的能打开。
 */

import { GATE_PATHS } from '../platform/gate'

/** 页头主导航的栏目。 */
export type SiteSection = 'projects' | 'library' | 'marketplace' | 'track-record' | 'plaza' | 'about'

/** 一个入口。 */
export type NavigationEntry<Key extends string = string> = {
  key: Key
  label: string
  href: string
  /** 是否已经开放。 */
  available: boolean
  /** 由哪块积木建成。 */
  brick: string
}

/** 页头主导航，顺序与 docs/PRE-SETTING.md 第 3.2 节一致。 */
export const SITE_NAVIGATION: NavigationEntry<SiteSection>[] = [
  { key: 'projects', label: '项目', href: '/#projects', available: true, brick: 'B05' },
  { key: 'library', label: '生意库', href: '/library', available: true, brick: 'B04' },
  { key: 'marketplace', label: 'Marketplace', href: '/marketplace', available: true, brick: 'B10' },
  { key: 'track-record', label: 'Track record', href: '/track-record', available: true, brick: 'B13' },
  { key: 'plaza', label: '广场', href: '/plaza', available: true, brick: 'B14' },
  { key: 'about', label: '关于', href: '/about', available: true, brick: 'B15' }
]

/** 页头右侧的登录入口。 */
export const LOGIN_ENTRY: NavigationEntry<'login'> = {
  key: 'login',
  label: '登录',
  href: GATE_PATHS.signIn,
  available: true,
  brick: 'B02'
}

/**
 * 消息的入口。需要登录，所以不在主导航里，在页头右侧、身份菜单旁边。
 *
 * 放在页头而不是某一页里面，是因为“有事等着你做”这件事与你正在看哪一页无关：
 * 不管走到哪一页，待办都得够得着。
 */
export const MESSAGES_ENTRY: NavigationEntry<'messages'> = {
  key: 'messages',
  label: '消息',
  href: '/me/messages',
  available: true,
  brick: 'B14'
}

/** 认证的入口：个人实名、企业认证、经办人授权。需要登录，所以不在主导航里，在身份菜单和账户页上。 */
export const VERIFY_ENTRY: NavigationEntry<'verify'> = {
  key: 'verify',
  label: '认证',
  href: GATE_PATHS.verify,
  available: true,
  brick: 'B03'
}

/** 运营后台的入口。只有运营人员的身份菜单里才出现。 */
export const ADMIN_ENTRY: { label: string; href: string } = { label: '运营后台', href: '/admin' }

/** 登录之后页头右侧菜单用到的网址。账户功能的路由也从这里取，两边不会写岔。 */
export const ACCOUNT_PATHS = {
  /** 账户与身份页。 */
  account: '/me/account',
  /** 认证页。 */
  verify: VERIFY_ENTRY.href,
  /** 切换身份（提交表单）。 */
  identity: '/identity',
  /** 退出登录（提交表单）。 */
  logout: '/logout'
} as const

/** 开发期间的内部入口，放在页脚。上线前是否保留见 docs/PRE-SETTING.md 第 13 节 D15。 */
export const DEVELOPMENT_ENTRIES: { label: string; href: string }[] = [
  { label: '工程图', href: '/blueprint' },
  { label: '组件陈列', href: '/showcase' }
]

/** 入口尚未开放时，鼠标停留和读屏软件读到的说明。 */
export const UNAVAILABLE_TEXT = '尚未开放'
