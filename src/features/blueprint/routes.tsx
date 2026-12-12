/**
 * 工程图功能的网址。
 *
 * GET /blueprint                     总览
 * GET /blueprint/systems/:systemId   系统
 * GET /blueprint/modules/:moduleId   模块
 * GET /blueprint/flows               流程列表
 * GET /blueprint/flows/:flowId       流程
 * GET /blueprint/rules               核心规则
 * GET /blueprint/bricks              积木进度
 * GET /api/blueprint                 完整登记表（数据）
 */
import { Hono } from 'hono'
import type { AppEnv } from '../../platform/env'
import { BricksPage } from './pages/BricksPage'
import { FlowListPage } from './pages/FlowListPage'
import { FlowPage } from './pages/FlowPage'
import { ModulePage } from './pages/ModulePage'
import { OverviewPage } from './pages/OverviewPage'
import { RulesPage } from './pages/RulesPage'
import { SystemPage } from './pages/SystemPage'
import {
  getFlow,
  getModule,
  getOverview,
  getPosition,
  getRegistry,
  getSystem,
  listBricks,
  listFlows,
  listRules,
  listSystems
} from './service'

export const blueprintRoutes = new Hono<AppEnv>()

blueprintRoutes.get('/blueprint', (context) => context.html(<OverviewPage view={getOverview()} />))

blueprintRoutes.get('/blueprint/systems/:systemId', (context) => {
  const view = getSystem(context.req.param('systemId'))
  const systems = listSystems()
  const position = systems.findIndex((candidate) => candidate.system.id === view.system.id)
  return context.html(
    <SystemPage view={view} previous={systems[position - 1]} next={systems[position + 1]} />
  )
})

blueprintRoutes.get('/blueprint/modules/:moduleId', (context) =>
  context.html(<ModulePage view={getModule(context.req.param('moduleId'))} />)
)

blueprintRoutes.get('/blueprint/flows', (context) => context.html(<FlowListPage flows={listFlows()} />))

blueprintRoutes.get('/blueprint/flows/:flowId', (context) =>
  context.html(<FlowPage view={getFlow(context.req.param('flowId'))} />)
)

blueprintRoutes.get('/blueprint/rules', (context) => context.html(<RulesPage rules={listRules()} />))

blueprintRoutes.get('/blueprint/bricks', (context) =>
  context.html(<BricksPage bricks={listBricks()} gates={getRegistry().gates} position={getPosition()} />)
)

blueprintRoutes.get('/api/blueprint', (context) => context.json(getRegistry()))
