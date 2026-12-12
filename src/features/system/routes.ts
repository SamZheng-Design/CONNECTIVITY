/**
 * 系统状态功能的网址。
 *
 * GET /api/health  健康检查，供人和监控查看
 * GET /            临时跳转到工程图。积木 B05 的首页上线后，这一条移除
 */
import { Hono } from 'hono'
import type { AppEnv } from '../../platform/env'
import { checkHealth } from './service'

export const systemRoutes = new Hono<AppEnv>()

systemRoutes.get('/api/health', async (context) => {
  const report = await checkHealth(context.env.DB)
  return context.json(report, report.status === 'ok' ? 200 : 503)
})

systemRoutes.get('/', (context) => context.redirect('/blueprint', 302))
