/**
 * 工程图登记表：利益的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const INTEREST_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'roles',
    systemId: 'interest',
    name: '角色与参与账',
    summary: '每个角色贡献什么、得什么；谁承担了哪个角色、多少。',
    bricks: ['B07'],
    status: 'built',
    directory: 'src/features/roles',
    responsibilities: [
      '维护角色及其条款：贡献、责任、收益、总量、单位',
      '维护参与：哪个主体在哪个角色上承担多少',
      '参与账：各角色、各参与方的投入与所得并排展示',
      '新增角色时要求写明它与现有角色在贡献或责任上的区别'
    ],
    pages: [{ path: '/p/:projectId/roles', name: '项目页 · 角色与分配', access: '成员' }],
    dataObjects: ['角色', '参与'],
    rules: ['R1', 'R2', 'R3', 'R4', 'R12', 'R13'],
    dependsOn: ['projects', 'model', 'domain-terms'],
    files: [
      { path: 'src/features/roles/index.ts', role: '对外出口' },
      {
        path: 'src/features/roles/repo.ts',
        role: 'project_participations 一张表的读写语句；顺带读这一行参与认购了多少钱（试算借款本息时当本金）'
      },
      {
        path: 'src/features/roles/service.ts',
        role: '记下和改动「谁承担了哪个角色」；一人兼多角色分开算（R3）'
      },
      { path: 'src/features/roles/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/roles/schema.ts', role: '份数和附言填得对不对' },
      { path: 'src/features/roles/routes.tsx', role: '项目页 · 各方的网址' },
      {
        path: 'src/features/roles/pages/ProjectRolesPage.tsx',
        role: '一个角色一块：这一项多少钱，由谁分担、各自分到多少'
      },
      {
        path: 'src/features/roles/components/RoleParties.tsx',
        role: '一个角色下面的几方，带份数和金额'
      },
      { path: 'src/features/roles/components/AssignForm.tsx', role: '把一位已加入的成员指派到这个角色上' }
    ],
    tests: ['tests/features/roles/service.test.ts', 'tests/features/roles/routes.test.ts']
  }),
  defineModule({
    id: 'proposal',
    systemId: 'interest',
    name: '方案与确认',
    summary: '把谈定的条件定格成一个版本，并让每个成员逐人确认。',
    bricks: ['B08'],
    status: 'built',
    directory: 'src/features/proposal',
    responsibilities: [
      '发布方案版本：发布那一刻把两本账和各方条款整份抄成快照，之后不可修改（R5）',
      '双确认：成员分别确认“认可事”和“认可利”。这两件事会分开出问题，所以分开问',
      '确认绑定版本号，所以出新版本不需要清任何东西——新版本天然带零条确认',
      '项目资料的上传与查看（还没做）',
      '由线下沟通纪要生成方案草稿，经发起方确认后才能发布（还没做）'
    ],
    pages: [{ path: '/p/:projectId/proposal', name: '项目页 · 方案', access: '成员' }],
    dataObjects: ['方案版本', '确认记录', '资料', '支出计划'],
    rules: ['R5', 'R11', 'R12', 'R13'],
    dependsOn: ['projects', 'model', 'roles', 'domain-lifecycle', 'providers'],
    files: [
      { path: 'src/features/proposal/index.ts', role: '对外出口' },
      {
        path: 'src/features/proposal/repo.ts',
        role: 'proposal_versions、proposal_confirmations 两张表的读写语句'
      },
      {
        path: 'src/features/proposal/service.ts',
        role: '发布即抄一份快照；双确认；算确认进度'
      },
      { path: 'src/features/proposal/schema.ts', role: '改动说明和确认附言填得对不对' },
      {
        path: 'src/features/proposal/kinds.ts',
        role: '双确认那两件事的名字和说明。单放一处，页面和组件都引用得到（依赖规则 5）'
      },
      { path: 'src/features/proposal/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/proposal/routes.tsx', role: '项目页 · 方案的网址' },
      {
        path: 'src/features/proposal/pages/ProjectProposalPage.tsx',
        role: '当前这一版、确认进度、这一版的内容、历史版本'
      },
      {
        path: 'src/features/proposal/components/SnapshotView.tsx',
        role: '一个版本的内容：发布那一刻的两本账和各方条款'
      },
      {
        path: 'src/features/proposal/components/ConfirmPanel.tsx',
        role: '双确认：认可事、认可利分开问'
      }
    ],
    tests: ['tests/features/proposal/routes.test.ts'],
    simulated: ['“纪要转方案草稿”先用预置结果，模型密钥恢复后改为真实调用']
  }),
  defineModule({
    id: 'funding',
    systemId: 'interest',
    name: '募资',
    summary: '资金角色开放认购，资金方自己认领份数。认购就是自助版的指派。',
    bricks: ['B10'],
    status: 'built',
    directory: 'src/features/funding',
    responsibilities: [
      '发起方给一个资金角色挂出要约：每份多少钱、总共几份、起认几份、哪天截止',
      '资金方自己认领份数。**认购只选份数，选不了条件**——条件写在角色条款上（R1），同一角色内按份数线性换算（R2）',
      '认购一成立就写一行参与，和发起方手工指派出来的那一行完全一样。所以合约（B09）不用改一行代码',
      '总量封顶，先到先得。封顶钉在数据库触发器上，不靠「先查再写」（BE3）',
      '认购人还不是成员时，认购本身就是他加入项目的理由',
      '撤回只有本人能做。要约停了之后撤不了',
      '开要约、认购、撤回只在「募资」阶段办（DR-050）。停止认购不看阶段：还开着的要约随时可以停',
      '**认购不是付款**。钱什么时候进项目账户是 B11 的事，而且走第三方支付机构（第 12.0 节）',
      'Marketplace：只列还收得进钱的项目，按还差多少排——快募满的不缺人了，差得多的排前面',
      'Marketplace 列表所有人可见，详情和认购要实名。拦在列表这一层的话，路过的人连「有没有机会」都看不到',
      '项目对比（还没做）'
    ],
    pages: [
      {
        path: '/p/:projectId/funding',
        name: '项目页 · 募资',
        access: '看得到这个项目的人都能看条件和剩余份数；已认名单只有成员看得到'
      },
      { path: '/marketplace', name: 'Marketplace', access: '列表所有人可见，详情需实名' }
    ],
    dataObjects: ['募资要约', '认购'],
    rules: ['R1', 'R2', 'R3', 'R7', 'R12', 'R13'],
    dependsOn: ['projects', 'roles', 'model', 'verification', 'domain-lifecycle', 'domain-permissions'],
    files: [
      { path: 'src/features/funding/index.ts', role: '对外出口' },
      {
        path: 'src/features/funding/repo.ts',
        role: 'funding_offers、funding_subscriptions 两张表的读写语句，以及认购产出的那一行参与'
      },
      {
        path: 'src/features/funding/schema.ts',
        role: '入参结构：每份金额、总份数、起认份数、截止日、认购份数、附言'
      },
      {
        path: 'src/features/funding/service.ts',
        role: '开要约、停止认购、认购、撤回；把募资进度整理成页面要的内容'
      },
      { path: 'src/features/funding/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/funding/routes.tsx', role: '项目页 · 募资的网址' },
      {
        path: 'src/features/funding/marketplace.tsx',
        role: 'Marketplace 的网址：现在有哪些项目在募'
      },
      {
        path: 'src/features/funding/pages/MarketplacePage.tsx',
        role: 'Marketplace：正在募资的项目，按还差多少排'
      },
      {
        path: 'src/features/funding/pages/ProjectFundingPage.tsx',
        role: '募资进度、要约清单、开要约的表单'
      },
      {
        path: 'src/features/funding/components/OfferCard.tsx',
        role: '一份要约：条件、进度、已认名单、认购与撤回入口'
      }
    ],
    tests: ['tests/features/funding/routes.test.ts'],
    simulated: [
      '认购只记一个承诺，不发生真实资金流动。收款与账户管控由第三方支付机构承担（第 12.0 节）',
      '项目对比还没做'
    ]
  })
]
