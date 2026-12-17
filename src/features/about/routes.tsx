/**
 * 关于页的网址。
 *
 * GET /about  DeepConnect 是什么、怎么运转、坚持什么。所有人可看
 *
 * 不拦任何人，也不读数据库：这一页讲的是平台本身，与谁在看、库里有什么都无关。
 */
import { Hono } from 'hono'
import type { AppEnv } from '../../platform/env'
import { visitOf } from '../../platform/http'
import { AboutPage } from './pages/AboutPage'

export const aboutRoutes = new Hono<AppEnv>()

export const ABOUT_PATH = '/about'

aboutRoutes.get(ABOUT_PATH, (context) => {
  return context.html(<AboutPage visit={visitOf(context)} />)
})
