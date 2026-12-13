/**
 * 生意库的网址。都是只读的页面，所有人都能看，不用登录。
 *
 * GET /library                        生意库首页：全部行业
 * GET /library/sbu/:sbuId             店型页：模型摘要、默认角色、版本记录
 * GET /library/:sectorSlug            行业页：这个行业下的业务
 * GET /library/:sectorSlug/:buSlug    业务页：这类生意下的店型
 *
 * 后两条带网址片段，所以必须排在 /library/sbu/:sbuId 后面，否则 sbu 会被当成一个行业。
 * 找不到的一律返回“页面不存在”，不透露是哪一层不存在。
 */
import { Hono } from 'hono'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { visitOf } from '../../platform/http'
import { BusinessUnitPage } from './pages/BusinessUnitPage'
import { LibraryHomePage } from './pages/LibraryHomePage'
import { SbuPage } from './pages/SbuPage'
import { SectorPage } from './pages/SectorPage'
import { LIBRARY_PATHS } from './paths'
import { getBusinessUnit, getLibraryHome, getSbu, getSector } from './service'

export const libraryRoutes = new Hono<AppEnv>()

libraryRoutes.get(LIBRARY_PATHS.home, async (context) =>
  context.html(<LibraryHomePage visit={visitOf(context)} view={await getLibraryHome(context.env.DB)} />)
)

libraryRoutes.get(LIBRARY_PATHS.sbu(':sbuId'), async (context) => {
  const view = await getSbu(context.env.DB, context.req.param('sbuId') ?? '')
  if (view === null) {
    throw notFoundError()
  }
  return context.html(<SbuPage visit={visitOf(context)} view={view} />)
})

libraryRoutes.get(LIBRARY_PATHS.sector(':sectorSlug'), async (context) => {
  const view = await getSector(context.env.DB, context.req.param('sectorSlug') ?? '')
  if (view === null) {
    throw notFoundError()
  }
  return context.html(<SectorPage visit={visitOf(context)} view={view} />)
})

libraryRoutes.get(LIBRARY_PATHS.businessUnit(':sectorSlug', ':buSlug'), async (context) => {
  const view = await getBusinessUnit(
    context.env.DB,
    context.req.param('sectorSlug') ?? '',
    context.req.param('buSlug') ?? ''
  )
  if (view === null) {
    throw notFoundError()
  }
  return context.html(<BusinessUnitPage visit={visitOf(context)} view={view} />)
})
