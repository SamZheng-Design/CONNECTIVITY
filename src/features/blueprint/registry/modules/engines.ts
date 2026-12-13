/**
 * 工程图登记表：规则引擎的模块。
 * 这些模块是纯计算：不碰数据库、网络和页面，服务端与浏览器共用。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const ENGINE_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'domain-money',
    systemId: 'engines',
    name: '金额与分摊',
    summary: '金额的表示，以及把一笔钱分给多方的算法。',
    bricks: ['B06'],
    status: 'planned',
    directory: 'src/domain/money',
    responsibilities: [
      '金额统一用整数“分”表示',
      '按权重分摊，保证各方之和严格等于总额',
      '金额的格式化与解析'
    ],
    rules: ['R7']
  }),
  defineModule({
    id: 'domain-model',
    systemId: 'engines',
    name: '经营账计算',
    summary: '由参数算出收入、成本、利润、现金和回收指标。',
    bricks: ['B06'],
    status: 'building',
    directory: 'src/domain/model',
    responsibilities: [
      '两段结算：成本段（房东、教练、员工）先结，分配段（投资人、发起方）从可分配收入里分',
      '收入、可分配收入、各方所得三个数分开算（R9）',
      '按比例分钱时各方之和严格等于总额（R7）',
      '按规模缩放：改了场地数、面积、教练人数，跟着它变的收入和成本一起变',
      '标着“待补”的参数单独列出来，不当作零（R10）'
    ],
    rules: ['R3', 'R7', 'R9', 'R10'],
    dependsOn: [],
    files: [
      { path: 'src/domain/model/index.ts', role: '对外出口' },
      { path: 'src/domain/model/account.ts', role: '经营账引擎：一套参数进去，一份账出来' },
      { path: 'src/domain/model/split.ts', role: '按比例分钱。全平台只有这一处做除法' },
      {
        path: 'src/domain/model/quantities.ts',
        role: '量：规模由数据定义，不写在代码里。换一门生意只换数据'
      },
      { path: 'src/domain/model/flows.ts', role: '参数在账上是收入、成本、规模还是备注；与模板的关系' }
    ],
    tests: ['tests/domain/model.test.ts'],
    simulated: []
  }),
  defineModule({
    id: 'domain-terms',
    systemId: 'engines',
    name: '角色条款与参与账',
    summary: '角色条款的结构，以及由经营账算出各角色、各参与方所得的算法。',
    // 内核在 B06 拆两本账时就落地了：不先有参与账，经营账就甩不掉「谁出钱」这件事（R4）。
    // B07 再补项目自己的角色表和界面。
    bricks: ['B06', 'B07'],
    status: 'building',
    directory: 'src/domain/terms',
    responsibilities: [
      '引用一份确定的经营账版本，自己不算生意（R4）',
      '三种收益形式：固定金额、按基数分成、分剩下的',
      '成本段先结（房东、教练、艺人），分配段再分（投资人、发起方）',
      '角色内按份数线性换算到每个参与，分摊之和严格等于总额（R2、R7）',
      '角色可以先于人存在：条款先定好，人后到',
      '一个主体兼多个角色，分开计算、分账单上分行（R3）'
    ],
    rules: ['R1', 'R2', 'R3', 'R4', 'R7', 'R13'],
    dependsOn: ['domain-model'],
    files: [
      { path: 'src/domain/terms/index.ts', role: '对外出口' },
      {
        path: 'src/domain/terms/participation.ts',
        role: '参与账引擎：由一份经营账算出各角色、各参与方所得'
      }
    ],
    tests: ['tests/domain/terms.test.ts'],
    simulated: []
  }),
  defineModule({
    id: 'domain-settlement',
    systemId: 'engines',
    name: '结算计算',
    summary: '由一期的实际经营数据算出可分配现金和每个参与的应得。',
    bricks: ['B12'],
    status: 'planned',
    directory: 'src/domain/settlement',
    responsibilities: [
      '由收入算到利润，再算到可分配现金',
      '按合约条款算出每个参与本期的应得',
      '应得与已付的差异计算'
    ],
    rules: ['R2', 'R3', 'R7', 'R9'],
    dependsOn: ['domain-money', 'domain-terms']
  }),
  defineModule({
    id: 'domain-lifecycle',
    systemId: 'engines',
    name: '阶段流转',
    summary: '项目有哪些阶段、怎样流转，以及每个阶段各身份现在该做的那一件事。',
    bricks: ['B05'],
    status: 'built',
    directory: 'src/domain/lifecycle',
    responsibilities: [
      '定义阶段和允许的流转，包括回退和终止',
      '判定进入下一阶段的条件是否满足',
      '给出某个阶段、某种身份在行动面板上该看到的动作'
    ],
    rules: ['R5'],
    files: [
      { path: 'src/domain/lifecycle/index.ts', role: '对外出口' },
      { path: 'src/domain/lifecycle/stages.ts', role: '九个阶段、允许的流转、每个阶段的叫法与主数字口径' },
      { path: 'src/domain/lifecycle/actions.ts', role: '五种身份、十个动作，以及此刻该做的那一件事' }
    ],
    tests: ['tests/domain/lifecycle.test.ts']
  }),
  defineModule({
    id: 'domain-permissions',
    systemId: 'engines',
    name: '权限判定',
    summary: '谁能看什么、谁能做什么，全站只有这一处判定。',
    bricks: ['B02', 'B03', 'B05'],
    status: 'built',
    directory: 'src/domain/permissions',
    responsibilities: [
      '按三层判断：账户是否登录、当前代表哪个主体、该主体在项目里是什么身份',
      '认证级别与动作的对应关系',
      '项目内成员全透明、项目外只见摘要'
    ],
    rules: ['R12'],
    files: [
      { path: 'src/domain/permissions/levels.ts', role: '认证级别：四级的先后、名称、够不够的判断' },
      {
        path: 'src/domain/permissions/representation.ts',
        role: '账户与主体的关系；能不能以某个主体的身份操作'
      },
      { path: 'src/domain/permissions/actions.ts', role: '哪个动作需要哪个认证级别，全站只有这一份' },
      { path: 'src/domain/permissions/access.ts', role: '门槛的判定：能做，还是先登录、先认证、先开户' }
    ],
    tests: ['tests/domain/permissions.test.ts', 'tests/domain/access.test.ts']
  }),
  defineModule({
    id: 'domain-reputation',
    systemId: 'engines',
    name: '积分计算',
    summary: '由履约事件和互评算出各项积分。',
    bricks: ['B13'],
    status: 'planned',
    directory: 'src/domain/reputation',
    responsibilities: [
      '信用分：只看是否守约，经营不及预期不扣分',
      '分项能力分：按角色类别看结果',
      '评级分：来自成员互评',
      '总分的合成，以及每个分数的样本数'
    ]
  })
]
