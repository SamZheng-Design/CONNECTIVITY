/**
 * 个人主页的网址。
 *
 * GET /me  个人主页：待办和项目看板。需要登录；没登录时被带去登录，登录之后回到这里。
 *
 * 看板列的是这个账户名下全部身份参与的项目，不只是当前代表的那一个身份：
 * 一个人可能用个人身份关注了一个项目，又以企业身份发起了另一个，两边都该看得到。
 */
import { Hono } from 'hono'
import { loginRedirect } from '../auth'
import { getBoard } from '../projects'
import type { AppEnv } from '../../platform/env'
import { viewerOf, visitOf } from '../../platform/http'
import { MePage } from './pages/MePage'
import { ME_PATHS } from './paths'

export const meRoutes = new Hono<AppEnv>()

meRoutes.get(ME_PATHS.home, async (context) => {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  return context.html(
    <MePage
      visit={visitOf(context)}
      actingName={viewer.acting.name}
      subjectCount={viewer.subjects.length}
      groups={await getBoard(context.env.DB, viewer)}
    />
  )
})
