/**
 * 工程图登记表：规则引擎的模块。
 * 这些模块是纯计算：不碰数据库、网络和页面，服务端与浏览器共用。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const ENGINE_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'domain-model',
    systemId: 'engines',
    name: '经营账计算',
    summary: '由参数算出收入、成本、利润、现金和回收指标。',
    bricks: ['B06'],
    status: 'built',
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
    status: 'built',
    directory: 'src/domain/terms',
    responsibilities: [
      '引用一份确定的经营账版本，自己不算生意（R4）',
      '三种收益形式：固定金额、按基数分成、分剩下的',
      '成本段先结（房东、教练、艺人），分配段再分（投资人、发起方）',
      '角色内按份数线性换算到每个参与，分摊之和严格等于总额（R2、R7）',
      '角色可以先于人存在：条款先定好，人后到',
      '一个主体兼多个角色，分开计算、分账单上分行（R3）',
      '三类投资权益的算法（DR-052、DR-053）：成本 → 债权 → 收入分成 → 股东。收入分成当期结当期、不结转亏损；股东先补亏再分红；债权按每个人自己的本金算。每一期的结算用它；试算、方案快照、合约文本、募资页用的也是这一段（previewPeriod），不另写一套（DR-061）。借款的本息：结算照实际到位的本金算，试算照认购的金额算（DR-062）'
    ],
    rules: ['R1', 'R2', 'R3', 'R4', 'R7', 'R13'],
    dependsOn: ['domain-model'],
    files: [
      { path: 'src/domain/terms/index.ts', role: '对外出口' },
      {
        path: 'src/domain/terms/participation.ts',
        role: '参与账引擎：由一份经营账算出各角色、各参与方所得'
      },
      {
        path: 'src/domain/terms/waterfall.ts',
        role: '钱不够时照付款顺位付到没有为止，同一顺位按应得的比例分；只作各方商量的参考'
      },
      {
        path: 'src/domain/terms/capital.ts',
        role: '三类投资权益：债权的还款计划；一期里收入分成和股东各拿多少、够不够付；清算时先补欠款、再还本金、剩下的按持股分'
      },
      {
        path: 'src/domain/terms/rights.ts',
        role: '一个角色的一份带着哪几种权益（可以合并持有）；由此算出三类里各自谁持有多少'
      },
      {
        path: 'src/domain/terms/period.ts',
        role: '切换之后一期的分账单：成本段照旧，分配段只按三类权益拿钱，每个股东一行待确认的数。结算每一期用它'
      }
    ],
    tests: [
      'tests/domain/terms.test.ts',
      'tests/domain/capital.test.ts',
      'tests/domain/rights.test.ts',
      'tests/domain/period.test.ts'
    ],
    simulated: []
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
      '把阶段对到平台的项目状态上：共创、方案就绪、投资参与确认、投入落地、经营、完成（DR-066）',
      '给出某个阶段、某种身份在行动面板上该看到的动作'
    ],
    rules: ['R5'],
    files: [
      { path: 'src/domain/lifecycle/index.ts', role: '对外出口' },
      { path: 'src/domain/lifecycle/stages.ts', role: '九个阶段、允许的流转、每个阶段的叫法与主数字口径' },
      { path: 'src/domain/lifecycle/actions.ts', role: '五种身份、十个动作，以及此刻该做的那一件事' },
      {
        path: 'src/domain/lifecycle/gates.ts',
        role: '进入每个阶段要满足的条件，以及募资、合约、到位、结算各自在哪个阶段才能办'
      },
      {
        path: 'src/domain/lifecycle/states.ts',
        role: '平台状态机上的六个项目状态，以及主线八个阶段各自落在哪个状态上'
      }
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
    summary: '由履约事实和互评算出各项积分。没有样本就没有分数，不是零分。',
    bricks: ['B13'],
    status: 'built',
    directory: 'src/domain/reputation',
    responsibilities: [
      '信用分：只看守约。**经营不及预期不扣分**——生意没做好是风险，不是失信',
      '分项能力分：按角色类别分开算。出钱靠谱不代表出力靠谱，合成一个数会把区别抹掉',
      '评级分：来自成员互评',
      '总分按履约 2、互评 1 合成。打分能刷，履约记录刷不了，所以履约重一倍',
      '**没有样本时整个分数是 null，不是 0**：「暂无」和「0 分」在现实里差着十万八千里（R10）'
    ],
    rules: ['R10'],
    files: [
      { path: 'src/domain/reputation/index.ts', role: '对外出口' },
      { path: 'src/domain/reputation/score.ts', role: '积分引擎：由履约事实和互评算出各项分数' }
    ],
    tests: ['tests/domain/reputation.test.ts'],
    simulated: []
  })
]
