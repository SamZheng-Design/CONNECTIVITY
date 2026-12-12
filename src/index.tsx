/**
 * 应用入口。
 *
 * 负责：安装请求编号和统一错误处理；把各功能的网址挂到同一个应用上。
 * 不负责：任何业务逻辑。每新增一个功能，在“挂载各功能”那一段加一行。
 */
import { Hono } from 'hono'
import { blueprintRoutes } from './features/blueprint'
import { showcaseRoutes } from './features/showcase'
import { systemRoutes } from './features/system'
import { ErrorPage } from './layouts/ErrorPage'
import type { AppEnv } from './platform/env'
import { installErrorHandling, installRequestId } from './platform/http'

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

// 挂载各功能
app.route('/', systemRoutes)
app.route('/', blueprintRoutes)
app.route('/', showcaseRoutes)

export default app
