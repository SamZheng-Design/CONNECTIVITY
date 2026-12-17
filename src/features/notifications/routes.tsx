/**
 * 消息的网址。
 *
 * GET  /me/messages        消息页：有什么事等着你做。要登录
 * POST /me/messages/read   全部标为已读
 *
 * 这一页只放待办，不放广播——理由写在 service.ts 开头。
 */
import { Hono } from 'hono'
import { loginRedirect } from '../auth'
import type { AppEnv } from '../../platform/env'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { MESSAGES_ENTRY } from '../../layouts/navigation'
import { InboxPage } from './pages/InboxPage'
import { getInbox, readAllStatements } from './service'

export const notificationRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303

export const INBOX_PATHS = {
  /** 消息页。页头上的入口也指这里，所以网址定义在 navigation.ts，两边不会写岔。 */
  inbox: MESSAGES_ENTRY.href,
  readAll: `${MESSAGES_ENTRY.href}/read`
} as const

notificationRoutes.get(INBOX_PATHS.inbox, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  return context.html(
    <InboxPage
      visit={visitOf(context)}
      view={await getInbox(context.env.DB, viewer.accountId)}
      paths={{ readAll: INBOX_PATHS.readAll }}
    />
  )
})

notificationRoutes.post(INBOX_PATHS.readAll, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  const at = operationOf(context).now.toISOString()
  await context.env.DB.batch(readAllStatements(context.env.DB, viewer.accountId, at))
  return context.redirect(INBOX_PATHS.inbox, SEE_OTHER)
})
