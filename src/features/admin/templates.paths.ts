/**
 * 模板管理的网址，集中在这一处。它是运营后台的一个栏目，所以都挂在 /admin 下面。
 * 栏目入口的网址在 sections.ts 里登记，两边取的是同一个常量。
 */
import { ADMIN_ENTRY } from '../../layouts/navigation'

const TEMPLATES = `${ADMIN_ENTRY.href}/templates`

export const TEMPLATE_PATHS = {
  /** 模板管理首页：版本列表和目录树。 */
  home: TEMPLATES,
  /** 新建行业（提交表单）。 */
  createSector: `${TEMPLATES}/sectors`,
  /** 新建业务（提交表单）。 */
  createBusinessUnit: `${TEMPLATES}/business-units`,
  /** 新建店型（提交表单）。 */
  createSbu: `${TEMPLATES}/sbus`,
  /** 新建模板草稿（提交表单）。 */
  createDraft: `${TEMPLATES}/drafts`,
  /** 一个模板版本的详情。 */
  version: (versionId: string): string => `${TEMPLATES}/${versionId}`,
  /** 往草稿里加一条参数（提交表单）。 */
  /** 往草稿里加一个规模项（提交表单）。 */
  addQuantity: (versionId: string): string => `${TEMPLATES}/${versionId}/quantities`,
  /** 从草稿里删一个规模项（提交表单）。 */
  removeQuantity: (versionId: string): string => `${TEMPLATES}/${versionId}/quantities/remove`,
  addParameter: (versionId: string): string => `${TEMPLATES}/${versionId}/parameters`,
  /** 从草稿里删一条参数（提交表单）。 */
  removeParameter: (versionId: string): string => `${TEMPLATES}/${versionId}/parameters/remove`,
  /** 往草稿里加一个角色（提交表单）。 */
  addRole: (versionId: string): string => `${TEMPLATES}/${versionId}/roles`,
  /** 从草稿里删一个角色（提交表单）。 */
  removeRole: (versionId: string): string => `${TEMPLATES}/${versionId}/roles/remove`,
  /** 定下（或者取消）草稿的债权条款（提交表单）。 */
  setDebtTerms: (versionId: string): string => `${TEMPLATES}/${versionId}/capital/debt`,
  /** 定下（或者取消）草稿的收入分成条款（提交表单）。 */
  setShareTerms: (versionId: string): string => `${TEMPLATES}/${versionId}/capital/share`,
  /** 发布草稿（提交表单）。 */
  publish: (versionId: string): string => `${TEMPLATES}/${versionId}/publish`,
  /** 停用已发布的版本（提交表单）。 */
  retire: (versionId: string): string => `${TEMPLATES}/${versionId}/retire`,
  /** 丢弃草稿（提交表单）。 */
  discard: (versionId: string): string => `${TEMPLATES}/${versionId}/discard`
} as const
