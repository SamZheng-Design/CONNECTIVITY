/**
 * 工程图登记表：声誉系统的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const TRUST_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'reputation',
    systemId: 'trust',
    name: '声誉',
    summary: '履约事实、互评、积分、公开名片，以及平台的 Track record。',
    bricks: ['B13'],
    status: 'built',
    directory: 'src/features/reputation',
    responsibilities: [
      '**几乎不记新事实**：履约记录早就散在合约（B09）、到位（B11）、分账（B12）里了。那些行当初是为了把事办成而写下的，不是为了打分而填的',
      '互评是唯一一件「专门为了评价而做」的事，也正因如此在总分里只占三分之一',
      '**只有走到分账的项目才计分**：停在半路的项目不算样本，拿它算守约率是凭空造数',
      '公开名片：做过什么、分数多少。**不含任何一个项目里的金额**（R12）',
      'Track record：只数分过钱的项目。发起了多少、签了多少都不列——那些数字好看但不说明问题',
      '评价删不掉，改主意了改星数（同 R8 的道理）'
    ],
    pages: [
      { path: '/u/:subjectId', name: '公开名片', access: '所有人' },
      { path: '/track-record', name: 'Track record', access: '所有人' }
    ],
    dataObjects: ['互评'],
    rules: ['R8', 'R10', 'R12'],
    dependsOn: ['auth', 'projects', 'settlement', 'domain-reputation', 'layouts', 'design'],
    files: [
      { path: 'src/features/reputation/index.ts', role: '对外出口' },
      { path: 'src/features/reputation/repo.ts', role: '读履约事实、读写互评' },
      { path: 'src/features/reputation/service.ts', role: '把事实喂给积分引擎，组织名片和 Track record' },
      { path: 'src/features/reputation/schema.ts', role: '互评的入参结构' },
      { path: 'src/features/reputation/notices.ts', role: '互评成功与失败时给人看的话' },
      { path: 'src/features/reputation/routes.tsx', role: '网址：公开名片、Track record、互评' },
      { path: 'src/features/reputation/pages/CardPage.tsx', role: '公开名片' },
      { path: 'src/features/reputation/pages/TrackRecordPage.tsx', role: 'Track record' },
      {
        path: 'src/features/reputation/components/ScoreBoard.tsx',
        role: '分数板：把「暂无」和「0 分」显示成两样东西'
      },
      { path: 'src/features/reputation/components/RatingForm.tsx', role: '互评表单，贴着角色评' }
    ],
    tests: ['tests/features/reputation/routes.test.ts'],
    simulated: ['现阶段的履约记录来自平台内的模拟资金流程']
  })
]
