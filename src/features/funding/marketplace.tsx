/**
 * Marketplace 的网址。
 *
 * GET /marketplace  正在募资的项目，按还差多少排
 *
 * 为什么和项目页 · 募资分在两个文件：那一页回答「这个项目募得怎么样」，
 * 这一页回答「现在有哪些项目在募」。两个问题、两种访问者——
 * 一个是项目里的人，一个是还没进来的人。
 *
 * **列表所有人可见，详情需实名**（PRE-SETTING 第 3.3 节）。
 * 所以这一页不拦任何人，只在没实名时给一句说明：
 * 真正的门槛在项目页和认购那一步，不在这里。拦在这里的话，
 * 路过的人连「这个平台上有没有机会」都看不到，募资就没有意义了。
 */
import { Hono } from 'hono'
import { canPerform } from '../../domain/permissions/actions'
import type { AppEnv } from '../../platform/env'
import { viewerOf, visitOf } from '../../platform/http'
import { listRemovedProjectIds } from '../admin'
import { getFeed } from '../projects'
import { MarketplacePage } from './pages/MarketplacePage'
import { getMarketplace } from './service'

export const marketplaceRoutes = new Hono<AppEnv>()

marketplaceRoutes.get('/marketplace', async (context) => {
  const [entries, feed, removed] = await Promise.all([
    getMarketplace(context.env.DB),
    getFeed(context.env.DB),
    listRemovedProjectIds(context.env.DB)
  ])

  // 项目卡片归 projects 功能出（依赖规则 3），这里按募资的顺序把它们挑出来。
  // 挑不到的那些是非公开项目：它们的募资不该出现在对外的页面上（R12）。
  //
  // 被平台下架的也在这里剔掉。**剔的只是这个橱窗**：
  // 项目本身照常运行，成员进得去，合约、台账、分账都不受影响。
  // 下架是「不再由平台主动推给陌生人」，不是把项目关停——
  // 平台没有关停别人生意的权力（见 admin/moderation.service.ts 开头）。
  const byId = new Map(feed.cards.map((card) => [card.id, card]))
  const visible = entries.flatMap((entry) => {
    const card = byId.get(entry.projectId)
    return card === undefined || removed.includes(entry.projectId) ? [] : [{ entry, card }]
  })

  const viewer = viewerOf(context)
  return context.html(
    <MarketplacePage
      visit={visitOf(context)}
      cards={visible.map((item) => item.card)}
      entries={visible.map((item) => item.entry)}
      canViewDetail={viewer !== null && canPerform(viewer.acting.level, 'marketplace.view_detail')}
    />
  )
})
