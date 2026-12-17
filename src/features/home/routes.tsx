/**
 * 首页的网址。
 *
 * GET /  平台首页。登录与否都能看；登录之后顶部的主要动作从“登录或注册”换成“账户与身份”
 *
 * 这一页要的数据来自四个功能（项目、广场、结算、声誉），都走各自的出口（依赖规则 3）。
 * 首页自己不查库，也不自己算：它只是把别人算好的东西摆在一起。
 */
import { Hono } from 'hono'
import { getRecentSettlements } from '../settlement'
import { getPlaza, PLAZA_PATHS } from '../plaza'
import { getFeed } from '../projects'
import { TRACK_RECORD_PATH } from '../reputation'
import type { AppEnv } from '../../platform/env'
import { viewerOf, visitOf } from '../../platform/http'
import { HomePage } from './pages/HomePage'
import { getHome, HOME_PLAZA_LIMIT, HOME_SETTLEMENT_LIMIT, toHomePosts } from './service'

export const homeRoutes = new Hono<AppEnv>()

homeRoutes.get('/', async (context) => {
  const [feed, plaza, settlements] = await Promise.all([
    getFeed(context.env.DB),
    // 首页上谁都没登录也要看得到广场，所以不传身份：这里不需要「哪条是我发的」。
    getPlaza(context.env.DB, []),
    getRecentSettlements(context.env.DB, HOME_SETTLEMENT_LIMIT)
  ])

  return context.html(
    <HomePage
      view={getHome(viewerOf(context))}
      visit={visitOf(context)}
      cards={feed.cards}
      posts={toHomePosts(plaza.posts, HOME_PLAZA_LIMIT)}
      settlements={settlements}
      paths={{ plaza: PLAZA_PATHS.plaza, trackRecord: TRACK_RECORD_PATH }}
    />
  )
})
