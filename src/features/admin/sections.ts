/**
 * 运营后台有哪几个栏目，各自开没开。
 *
 * 还没建成的栏目也列在这里，但 available 为 false：页面上显示为“尚未开放”，不输出链接。
 * 栏目建好、能用了，就把 available 改成 true。和全站导航是同一条规矩（docs/WORKFLOW.md DR-045）：
 * 还没开工的积木不许有开放的栏目；没开放的栏目打开必须是“页面不存在”。
 */
import { MODERATION_PATHS } from './moderation.paths'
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
    available: true,
    brick: 'B04'
  },
  {
    key: 'listings',
    label: '上架审核',
    // 「决定能不能进」是错的说法：项目开了要约就自动在 Marketplace 上，不等人批。
    // 平台只有把东西拿下来的手，见 moderation.service.ts 开头。
    description: '把明显不该挂在 Marketplace 橱窗里的项目拿下来，拿错了再放回去。',
    href: MODERATION_PATHS.listings,
    available: true,
    brick: 'B15'
  },
  {
    key: 'content',
    label: '内容管理',
    description: '把明显不该挂在广场上的帖子拿下来。发帖本身不需要审核。',
    href: MODERATION_PATHS.content,
    available: true,
    brick: 'B15'
  }
]
