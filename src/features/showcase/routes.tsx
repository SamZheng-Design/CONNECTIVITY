/**
 * 组件陈列功能的网址。
 *
 * GET /showcase          陈列页
 * GET /showcase?tab=xxx  同一页，页签样品停在指定的一项；不认识的值按第一项处理
 */
import { Hono } from 'hono'
import type { AppEnv } from '../../platform/env'
import { visitOf } from '../../platform/http'
import { ShowcasePage } from './pages/ShowcasePage'
import { getShowcase } from './service'

export const showcaseRoutes = new Hono<AppEnv>()

showcaseRoutes.get('/showcase', (context) =>
  context.html(<ShowcasePage view={getShowcase(context.req.query('tab'))} visit={visitOf(context)} />)
)
