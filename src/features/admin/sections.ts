/**
 * 运营后台有哪几个栏目，各自开没开。
 *
 * 还没建成的栏目也列在这里，但 available 为 false：页面上显示为“尚未开放”，不输出链接。
 * 对应的积木完成后，把 available 改成 true。自动测试会核对它与积木是否完成一致。
 */
import { ADMIN_PATHS } from './paths'

/** 后台的一个栏目。 */
export type AdminSection = {
  key: 'verifications' | 'templates' | 'listings' | 'content'
  label: string
  /** 这个栏目里做什么。 */
  description: string
  href: string
  /** 是否已经开放。 */
  available: boolean
  /** 由哪块积木建成。 */
  brick: string
}

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    key: 'verifications',
    label: '认证审核',
    description: '审核个人实名和企业认证的申请：通过，或者写明原因驳回。',
    href: ADMIN_PATHS.verifications,
    available: true,
    brick: 'B03'
  },
  {
    key: 'templates',
    label: '模板管理',
    description: '维护生意库里的行业、业务、细分业务和模板版本。',
    href: `${ADMIN_PATHS.home}/templates`,
    available: false,
    brick: 'B04'
  },
  {
    key: 'listings',
    label: '上架审核',
    description: '决定项目能不能进入 Marketplace。',
    href: `${ADMIN_PATHS.home}/listings`,
    available: false,
    brick: 'B15'
  },
  {
    key: 'content',
    label: '内容管理',
    description: '维护广场的平台动态和“关于”页。',
    href: `${ADMIN_PATHS.home}/content`,
    available: false,
    brick: 'B15'
  }
]
