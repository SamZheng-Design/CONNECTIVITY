/**
 * 应用入口。
 *
 * 负责：安装请求编号、统一错误处理、写入请求的来源检查、登录状态；把各功能的网址挂到同一个应用上。
 * 不负责：任何业务逻辑。每新增一个功能，在“挂载各功能”那一段加一行。
 */
import { Hono } from 'hono'
import { adminRoutes, moderationRoutes, templateRoutes } from './features/admin'
import { authRoutes, installSession } from './features/auth'
import { blueprintRoutes } from './features/blueprint'
import { homeRoutes } from './features/home'
import { libraryRoutes } from './features/library'
import { meRoutes } from './features/me'
import { modelRoutes } from './features/model'
import { contractRoutes } from './features/contracts'
import { fundingRoutes, marketplaceRoutes } from './features/funding'
import { ledgerRoutes } from './features/ledger'
import { notificationRoutes } from './features/notifications'
import { aboutRoutes } from './features/about'
import { plazaRoutes } from './features/plaza'
import { reputationRoutes } from './features/reputation'
import { settlementRoutes } from './features/settlement'
import { projectRoutes } from './features/projects'
import { proposalRoutes } from './features/proposal'
import { rolesRoutes } from './features/roles'
import { showcaseRoutes } from './features/showcase'
import { systemRoutes } from './features/system'
import { verificationRoutes } from './features/verification'
import { ErrorPage } from './layouts/ErrorPage'
import type { AppEnv } from './platform/env'
import { installErrorHandling, installRequestId, installWriteGuard } from './platform/http'

const app = new Hono<AppEnv>()

installRequestId(app)
installErrorHandling(app, (context, error, requestId) =>
  context.html(
    <ErrorPage
      status={error.status}
      message={error.message}
      nextStep={error.nextStep}
      requestId={requestId}
    />,
    error.status
  )
)

// 下面两项的顺序不能换：先拦下来路不明的写入请求，再去认访问者是谁。
installWriteGuard(app)
installSession(app)

// 挂载各功能
app.route('/', systemRoutes)
app.route('/', homeRoutes)
app.route('/', authRoutes)
app.route('/', verificationRoutes)
app.route('/', libraryRoutes)
app.route('/', projectRoutes)
// 项目页 · 生意。排在项目之后：它是项目的子页。
app.route('/', modelRoutes)
app.route('/', rolesRoutes)
app.route('/', proposalRoutes)
app.route('/', fundingRoutes)
app.route('/', marketplaceRoutes)
app.route('/', contractRoutes)
app.route('/', ledgerRoutes)
app.route('/', settlementRoutes)
app.route('/', reputationRoutes)
app.route('/', plazaRoutes)
app.route('/', aboutRoutes)
app.route('/', notificationRoutes)
app.route('/', meRoutes)
// 模板管理、上架审核、内容管理排在后台之前：
// /admin/templates、/admin/listings、/admin/content 要先匹配，否则会被 /admin 的路由吃掉。
app.route('/', templateRoutes)
app.route('/', moderationRoutes)
app.route('/', adminRoutes)
app.route('/', blueprintRoutes)
app.route('/', showcaseRoutes)

export default app
