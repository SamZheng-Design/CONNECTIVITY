/**
 * 工程图登记表：运营后台的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const OPERATIONS_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'admin',
    systemId: 'operations',
    name: '运营后台',
    summary: 'DeepConnect 运营人员的工作台。',
    bricks: ['B03', 'B04', 'B15'],
    status: 'planned',
    directory: 'src/features/admin',
    responsibilities: [
      '认证审核：通过或驳回个人实名、企业认证（B03 加入）',
      '模板管理：维护 Sector、BU、SBU 和模板版本（B04 加入）',
      '上架审核：决定项目能否进入 Marketplace（B15 加入）',
      '内容管理：广场动态、关于页（B15 加入）'
    ],
    pages: [
      { path: '/admin', name: '后台首页', access: '运营人员' },
      { path: '/admin/verifications', name: '认证审核', access: '运营人员' },
      { path: '/admin/templates', name: '模板管理', access: '运营人员' },
      { path: '/admin/listings', name: '上架审核', access: '运营人员' },
      { path: '/admin/content', name: '内容管理', access: '运营人员' }
    ],
    dependsOn: [
      'auth',
      'verification',
      'library',
      'funding',
      'plaza',
      'domain-permissions',
      'layouts',
      'design'
    ]
  }),
  defineModule({
    id: 'seed',
    systemId: 'operations',
    name: '样板数据',
    summary: '一个真实口径的样板项目的全部数据。基座阶段不存在，全部积木完成后才接入。',
    bricks: ['B16'],
    status: 'planned',
    directory: 'seed',
    responsibilities: [
      '样板项目的模板、角色条款、成员、方案、合约、各期经营数据',
      '一条命令把本地数据重置回样板状态',
      '样板数据只通过各功能已有的入口写入，不绕过规则直接改表'
    ],
    dependsOn: ['library', 'projects', 'model', 'roles', 'proposal', 'contracts', 'ledger', 'settlement'],
    simulated: ['样板项目的经营数据是示意数据，不是真实经营结果']
  })
]
