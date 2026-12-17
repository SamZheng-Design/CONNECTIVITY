/**
 * 上架审核与内容管理的网址，集中在这一处。两个都是运营后台的栏目，所以挂在 /admin 下面。
 * 栏目入口的网址在 sections.ts 里登记，两边取的是同一个常量。
 */
import { ADMIN_ENTRY } from '../../layouts/navigation'

const LISTINGS = `${ADMIN_ENTRY.href}/listings`
const CONTENT = `${ADMIN_ENTRY.href}/content`

export const MODERATION_PATHS = {
  /** 上架审核：开着要约的公开项目，哪些在架上、哪些被拿下来了。 */
  listings: LISTINGS,
  /** 下架一个项目或把它放回去（提交表单）。 */
  decideListing: (projectId: string): string => `${LISTINGS}/${projectId}`,
  /** 内容管理：广场上的全部帖子。 */
  content: CONTENT,
  /** 下架一条帖子或把它放回去（提交表单）。 */
  decidePost: (postId: string): string => `${CONTENT}/${postId}`
} as const
