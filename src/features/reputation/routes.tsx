/**
 * 声誉的网址。
 *
 * GET  /u/:subjectId            公开名片。**所有人可见，不登录也看得到**
 * GET  /track-record            平台累计和已完成的项目。所有人可见
 * POST /p/:projectId/ratings    评价共事过的人（要实名、要是这个项目的成员）
 *
 * 为什么名片和 Track record 不拦任何人：声誉的意义就在于**没共事过的人也查得到**。
 * 拦起来的话，一个人的履约记录只有已经和他打过交道的人看得见，
 * 那等于没有声誉——真正需要这份记录的，恰恰是还在犹豫要不要和他合作的人。
 *
 * 但公开的只有「做过什么、分数多少」，不含任何一个项目里的金额（R12）。
 */
import { Hono } from 'hono'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, readForm } from '../../platform/forms'
import { requireAction } from '../../platform/gate'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice } from '../../platform/notices'
import { isRoleCategory } from '../../domain/reputation'
import { getPaymentProvider } from '../../providers/payment'
import { PROJECT_PATHS } from '../projects'
import { CardPage } from './pages/CardPage'
import { TrackRecordPage } from './pages/TrackRecordPage'
import { ratingNoteSchema, parseStars } from './schema'
import { getCard, getTrackRecord, rate } from './service'

export const reputationRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303

/** 公开名片。 */
reputationRoutes.get('/u/:subjectId', async (context) => {
  // 路由匹配上了，:subjectId 就必定在，所以直接取（DR-017）。
  const { subjectId } = context.req.param() as { subjectId: string }
  const card = await getCard(context.env.DB, subjectId)
  if (card === null) {
    throw notFoundError()
  }
  return context.html(<CardPage visit={visitOf(context)} card={card} />)
})

/** Track record 那一页的网址。首页「最近分账」也链到这里，两边取同一个常量。 */
export const TRACK_RECORD_PATH = '/track-record'

/** Track record。 */
reputationRoutes.get(TRACK_RECORD_PATH, async (context) => {
  const view = await getTrackRecord(context.env.DB)
  return context.html(
    <TrackRecordPage visit={visitOf(context)} view={view} simulated={getPaymentProvider().simulated} />
  )
})

/**
 * 评价共事过的人。
 *
 * 三道门，一道比一道具体：
 *   实名（rating.give）  —— 匿名的人砸别人的声誉，代价不对等
 *   是这个项目的成员     —— 在 service 和数据库触发器里各拦一次
 *   对方承担过角色       —— 同上
 */
reputationRoutes.post(PROJECT_PATHS.rate(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const back = PROJECT_PATHS.roles(projectId)

  const blocked = requireAction(context, 'rating.give', back)
  if (blocked !== null) {
    return blocked
  }
  // requireAction 放行就说明人已经登录过了，所以 viewer 不会是 null（DR-017）。
  const viewer = viewerOf(context)
  if (viewer === null) {
    throw notFoundError()
  }

  const form = await readForm(context)
  const rated = parseField(idSchema, form('ratedSubjectId'))
  const note = parseField(ratingNoteSchema, form('note'))
  const starsText = form('stars')
  const stars = parseStars(starsText.trim() === '' ? null : Number(starsText))
  const category = form('category')

  // 这四项任何一项不对，都说明页面上的表单被绕过了——正常点击不会产生这种提交。
  // 所以不逐项解释，直接当成「没找到」：对真正的用户来说这一支走不到，
  // 对绕过表单的人来说解释得越细越方便他试。
  if (!rated.ok || !note.ok || !stars.ok || !isRoleCategory(category)) {
    throw notFoundError()
  }

  const result = await rate(
    context.env.DB,
    viewer,
    projectId,
    {
      ratedSubjectId: rated.value,
      category,
      stars: stars.value,
      note: note.value
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return context.redirect(appendNotice(back, `rate_${result.status}`), SEE_OTHER)
  }
  return context.redirect(appendNotice(back, 'rated'), SEE_OTHER)
})
