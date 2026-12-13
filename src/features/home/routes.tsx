/**
 * 首页的网址。
 *
 * GET /  平台首页。登录与否都能看；登录之后顶部的主要动作从“登录或注册”换成“账户与身份”
 */
import { Hono } from 'hono'
import { getFeed } from '../projects'
import type { AppEnv } from '../../platform/env'
import { viewerOf, visitOf } from '../../platform/http'
import { HomePage } from './pages/HomePage'
import { getHome } from './service'

export const homeRoutes = new Hono<AppEnv>()

homeRoutes.get('/', async (context) => {
  const feed = await getFeed(context.env.DB)
  return context.html(
    <HomePage view={getHome(viewerOf(context))} visit={visitOf(context)} cards={feed.cards} />
  )
})
