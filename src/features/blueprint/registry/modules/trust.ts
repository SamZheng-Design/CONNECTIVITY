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
    summary: '履约事件、互评、积分、公开名片，以及平台的 Track record。',
    bricks: ['B13'],
    status: 'planned',
    directory: 'src/features/reputation',
    responsibilities: [
      '记录履约事件：是否按期签约、出资、交付、结算，有无违约',
      '项目节点上的成员互评',
      '计算信用分、分项能力分、评级分和总分，每个分数带样本数',
      '公开名片：一个主体做过的项目、担任过的角色、各项积分',
      'Track record：平台累计数据、已完成项目、分账记录',
      '只有走过项目账户、有分账记录的项目才计分'
    ],
    pages: [
      { path: '/u/:subjectId', name: '公开名片', access: '所有人' },
      { path: '/track-record', name: 'Track record', access: '所有人' }
    ],
    dataObjects: ['履约事件', '互评', '积分'],
    dependsOn: ['auth', 'projects', 'settlement', 'domain-reputation', 'layouts', 'design'],
    simulated: ['现阶段的积分来自平台内的模拟履约记录']
  })
]
