/**
 * 工程图登记表：项目层的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const PROJECT_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'projects',
    systemId: 'project',
    name: '项目骨架',
    summary: '项目本身、成员关系，以及项目页的整体框架。',
    bricks: ['B05'],
    status: 'built',
    directory: 'src/features/projects',
    responsibilities: [
      '项目的创建、公开范围、所处阶段',
      '推进阶段：条件没满足就推不动，并说出还差什么（DR-050）。条件本身在 src/domain/lifecycle/gates.ts；这里负责把方案、参与、募资、合约、到位、结算六处的现状数出来',
      '成员：发起方、成员、申请中、关注；邀请链接与加入申请',
      '项目页框架：阶段条、页签、右侧行动面板、讨论与动态。页签全站只有一份，八个页面共用，按商业、利益、合约、清结算四个模块分组（DR-065）',
      '项目卡片：供首页、Marketplace、个人看板共用',
      '非成员访问未公开的项目时，一律按“页面不存在”处理'
    ],
    pages: [
      { path: '/p/:projectId', name: '项目页 · 概览', access: '公开项目所有人看摘要，成员看全部' },
      { path: '/p/:projectId/join/:inviteCode', name: '邀请入口', access: '所有人' }
    ],
    dataObjects: ['项目', '成员', '邀请', '讨论', '动态'],
    rules: ['R12', 'R13'],
    dependsOn: ['auth', 'library', 'domain-lifecycle', 'domain-permissions', 'layouts', 'design'],
    files: [
      { path: 'src/features/projects/index.ts', role: '对外出口' },
      { path: 'src/features/projects/paths.ts', role: '本功能的网址，集中在一处' },
      {
        path: 'src/features/projects/schema.ts',
        role: '入参结构：名称、摘要、背景、申请附言、终止原因、公开范围'
      },
      { path: 'src/features/projects/repo.ts', role: '四张表的读写语句' },
      {
        path: 'src/features/projects/service.ts',
        role: '业务流程：建、发布、申请、审批、邀请、加入、推进、终止；把页面要的内容整理成视图'
      },
      { path: 'src/features/projects/notices.ts', role: '每个动作成功与失败时给人看的话' },
      {
        path: 'src/features/projects/routes.tsx',
        role: '网址：项目页、发起项目、邀请入口，以及各个写入动作'
      },
      {
        path: 'src/features/projects/components/ProjectCard.tsx',
        role: '项目卡片，首页、生意库、个人看板共用'
      },
      {
        path: 'src/features/projects/components/StageBar.tsx',
        role: '阶段条：八步主线、项目状态一行、终止提示'
      },
      { path: 'src/features/projects/components/MemberList.tsx', role: '成员名单：谁在项目里、是什么身份' },
      { path: 'src/features/projects/components/ActionPanel.tsx', role: '行动面板：此刻该做的那一件事' },
      {
        path: 'src/features/projects/components/ProjectTabs.tsx',
        role: '项目页签：八个页面共用，按商业、利益、合约、清结算分组，只列出这个人打得开的'
      },
      { path: 'src/features/projects/pages/ProjectPage.tsx', role: '项目页 · 概览' },
      { path: 'src/features/projects/pages/NewProjectPage.tsx', role: '发起项目：挑模板、填名称摘要背景' },
      { path: 'src/features/projects/pages/JoinPage.tsx', role: '邀请入口：凭邀请码加入' }
    ],
    tests: ['tests/features/projects/service.test.ts', 'tests/features/projects/routes.test.ts'],
    simulated: []
  }),
  defineModule({
    id: 'model',
    systemId: 'project',
    name: '经营账',
    summary: '这门生意本身赚不赚钱。全体成员看同一份，可以各自试算。',
    bricks: ['B06'],
    status: 'built',
    directory: 'src/features/model',
    responsibilities: [
      '项目自己的量、参数、角色：apply 一个模板是把那一版抄一份进来，抄完两边各走各的',
      '量由数据定义：网球的项目建网球的量，演唱会的项目建演唱会的量',
      '每条参数标明来源，以及与抄来那一版的差异（沿用／已修改／新增）',
      '先算经营账、再算参与账，参与账引用一个确定的经营账版本（R4）',
      '试算：改一个量，跟着它变的收入和成本一起动',
      '记下三类投资权益：角色的一份带什么（借款、几份收入分成、几股），项目的债权条款和收入分成条款各一组；这一页的试算和每一期的结算照的是同一段算法；权益没填齐时分配段不硬算，说清差什么',
      '由上传的资料生成参数草稿，经发起方确认后生效（还没做）'
    ],
    pages: [{ path: '/p/:projectId/model', name: '项目页 · 生意', access: '成员' }],
    dataObjects: ['经营账草稿'],
    rules: ['R4', 'R9', 'R10', 'R11'],
    dependsOn: ['projects', 'library', 'domain-model', 'domain-terms'],
    files: [
      { path: 'src/features/model/index.ts', role: '对外出口' },
      { path: 'src/features/model/repo.ts', role: '量、参数、角色、投资权益条款四张表的读写语句' },
      {
        path: 'src/features/model/service.ts',
        role: 'apply 即复制；维护量与参数；把两本账算好交给页面'
      },
      { path: 'src/features/model/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/model/routes.tsx', role: '项目页 · 生意的网址' },
      { path: 'src/features/model/schema.ts', role: '自己从零搭时填的那几样东西合不合规' },
      {
        path: 'src/features/model/components/BuildForms.tsx',
        role: '自己从零搭的三张表单：先量、再参数、最后角色'
      },
      {
        path: 'src/features/model/pages/ProjectModelPage.tsx',
        role: '空项目给两个口子；填过之后两本账分开摆'
      },
      { path: 'src/features/model/components/QuantityPanel.tsx', role: '规模：这个项目用什么描述自己' },
      { path: 'src/features/model/components/ParameterList.tsx', role: '经营账的参数，带出处和待补' },
      { path: 'src/features/model/components/RoleList.tsx', role: '角色与条款，按结算的两段分开' },
      {
        path: 'src/features/model/components/CapitalPanel.tsx',
        role: '三类投资权益：两组条款、每个角色的一份带什么、结构还差什么'
      }
    ],
    tests: ['tests/features/model/service.test.ts', 'tests/features/model/routes.test.ts'],
    simulated: ['“资料转参数”先用预置结果，模型密钥恢复后改为真实调用']
  }),
  defineModule({
    id: 'roles',
    systemId: 'project',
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
    systemId: 'project',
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
    systemId: 'project',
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
  }),
  defineModule({
    id: 'contracts',
    systemId: 'project',
    name: '合约',
    summary: '把方案落成合约：一行参与一份，逐份签署。签约本身外接机构。',
    bricks: ['B09'],
    status: 'built',
    directory: 'src/features/contracts',
    responsibilities: [
      '按方案版本为每一行参与生成一份合约。一个主体兼两个角色就是两份，分开签（R3）',
      '经济条款从方案快照里抄，不读项目当前的数（R6）——合约上写的必须是签字那一刻双方看到的那一份',
      '出新方案版本时作废「待签」的合约；**已签的不动**，这是治理的分水岭',
      '方案一换版，照旧方案出的待签合约当场就签不了，不等发起方重新生成（DR-050）；照旧方案签下的留着可查，但不算进签署进度',
      '生成和签署只在「签约」阶段办（DR-050）',
      '签字只有当事方本人能做。发起方权限再大也不能替别人签',
      '签约本身送去电子签机构，平台只存条款内容、签署状态和对方给的编号',
      '用一句话提出修改（还没做）',
      '签署前核对合约与角色条款是否一致（还没做）'
    ],
    pages: [{ path: '/p/:projectId/contracts', name: '项目页 · 合约', access: '成员' }],
    dataObjects: ['合约', '合约修改', '签署记录'],
    rules: ['R3', 'R6', 'R11', 'R12', 'R13'],
    dependsOn: ['projects', 'proposal', 'roles', 'providers', 'domain-lifecycle'],
    files: [
      { path: 'src/features/contracts/index.ts', role: '对外出口' },
      {
        path: 'src/features/contracts/repo.ts',
        role: 'contracts、contract_signatures 两张表的读写语句'
      },
      {
        path: 'src/features/contracts/draft.ts',
        role: '把方案里的一行写成合约正文。纯计算，单独可测'
      },
      {
        path: 'src/features/contracts/service.ts',
        role: '按方案生成合约；送去电子签并记下结果；签过的不再可动'
      },
      { path: 'src/features/contracts/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/contracts/routes.tsx', role: '项目页 · 合约的网址' },
      {
        path: 'src/features/contracts/pages/ProjectContractsPage.tsx',
        role: '签署进度、合约清单、生成入口、作废的那些'
      },
      {
        path: 'src/features/contracts/components/ContractCard.tsx',
        role: '一份合约：正文、状态，以及当事方本人的签署入口'
      }
    ],
    tests: ['tests/features/contracts/draft.test.ts', 'tests/features/contracts/routes.test.ts'],
    simulated: [
      '电子签不接真实服务，点一下即视为签署，界面上带「示意」。真实签约由易签宝一类的机构承担，平台只发指令、接结果（第 12.0 节）',
      '“一句话改合约”和“签前核对”先用预置结果，模型密钥恢复后改为真实调用'
    ]
  }),
  defineModule({
    id: 'ledger',
    systemId: 'project',
    name: '到位与项目账户',
    summary: '虚拟 SPV，以及「谁该出什么、到没到」的那份清单。平台不碰钱。',
    bricks: ['B11'],
    status: 'built',
    directory: 'src/features/ledger',
    responsibilities: [
      '签约完成后设立虚拟 SPV：账户开在第三方支付机构，平台只存对方给的编号（第 12.0 节）',
      '按已签的合约列出应到位的清单。一行参与一项，和合约同一个粒度（R3）',
      '出钱的金额**只能来自认购**，不让手填——手填的话会和已经签死的合约对不上（R10）',
      '出钱的打到项目账户，出场地、时间、手艺的交付之后标一下。两者完成方式不同，分开记',
      '说「我交了」只有本人做得了；核验和打回是发起方的事（R13 的分界）',
      '**核验过的到位改不动了**——这是治理规矩在钱这一侧的落点',
      '现金出资核验的那一刻往台账追加一笔「出资到位」，和核验同一批提交；同一项出资最多记一次（DR-050）',
      '「已到位多少」由台账上这些流水加总推算，不单独存储（R8）。非现金贡献不走项目账户，不记流水',
      '开账户、列清单、交付、核验只在「到位」阶段办（DR-050）',
      '支出计划（还没做）'
    ],
    pages: [{ path: '/p/:projectId/ledger', name: '项目页 · 到位', access: '成员' }],
    dataObjects: ['虚拟 SPV', '项目账户', '应到位'],
    rules: ['R3', 'R7', 'R8', 'R10', 'R12', 'R13'],
    dependsOn: ['projects', 'contracts', 'roles', 'model', 'providers', 'domain-lifecycle'],
    files: [
      { path: 'src/features/ledger/index.ts', role: '对外出口' },
      {
        path: 'src/features/ledger/repo.ts',
        role: 'project_accounts、contributions 两张表的读写语句；往 ledger_entries 追加「出资到位」（照角色记成投资款或借款）并汇总它'
      },
      { path: 'src/features/ledger/schema.ts', role: '入参结构：交付说明' },
      {
        path: 'src/features/ledger/service.ts',
        role: '开户、按合约列清单、交付、核验（同时记台账）、打回；已到位金额由台账流水推算'
      },
      { path: 'src/features/ledger/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/ledger/routes.tsx', role: '项目页 · 到位的网址' },
      {
        path: 'src/features/ledger/pages/ProjectLedgerPage.tsx',
        role: '账户、到位进度、应到位清单、列清单的入口'
      },
      {
        path: 'src/features/ledger/components/ContributionCard.tsx',
        role: '一项应到位：该出什么、到没到、以及对应那个人的操作入口'
      }
    ],
    tests: ['tests/features/ledger/routes.test.ts'],
    simulated: [
      '不发生真实资金流动。虚拟账户和划转由持牌支付机构承担，平台只发指令、接结果（第 12.0 节）',
      '支出计划和经营收款那一本台账还没做'
    ]
  }),
  defineModule({
    id: 'settlement',
    systemId: 'project',
    name: '结算与分账',
    summary: '每一期录实际经营数据，按合约算出各方应得，各方确认后执行分配。',
    bricks: ['B12'],
    status: 'built',
    directory: 'src/features/settlement',
    responsibilities: [
      '结算期三个状态：录数据 → 各方确认 → 已分配。对应 PRE-SETTING 第 4.2 节的五步，合并的只是人连着做的事',
      '**和 B06 经营账用同一个引擎**：那边喂计划的收入成本，这里喂这一期真实的。所以分账口径和签约时必然一致',
      '分账单一行参与一行（R3）。一人两角就是两行，分开算、分开确认、分开付',
      '每一行都写明「凭什么」，例如「营业收入的 5%」——只给数字，人没法核对',
      '认不认只有当事方本人说了算；有一行提异议，整一期都分不了（R7：分账是个整体）',
      '核算之后经营数据冻住；退回重算会把之前的确认一并作废（同 R5 的道理）',
      '台账只追加、不修改、不删除（R8）。余额由流水推算，不单独存',
      '项目账户分两本显示：投入款（出资到位的合计）和经营收款结余。分配只从经营收款里出，不动投入款（DR-050）',
      '执行分配前查钱够不够：不够就整期不付并说出差多少，不替各方决定谁少拿。成本里付给项目外的那一部分记一笔「经营支出」',
      '分账单每一行有付款顺位。钱不够时核算当场提醒分账单上的每一方和发起方，并给出「照顺序付的话付得到多少」作参考（DR-051）',
      '各方商量出办法后，发起方录成实付方案：每一行实付多少、没付的记欠款还是本人不要了、要不要动用投入款。方案一录之前的确认全部作废，每一方重新确认后照方案付',
      '约好以后补的记成欠款：以后各期有利润时先补、补完才分；只有本人能放弃；有没了结的欠款项目不能结束',
      '有人提异议时，提醒分账单上的其他各方和发起方',
      '开期、录数、核算、表态、退回、分配只在「运营」阶段办（DR-050）',
      '收入、利润、可分配现金分开显示（R9）',
      '分红：留在项目里归股东的钱（留存）不自动分。发起方提出一个数，每个股东本人确认，全部同意后发起方执行，按持股分；有一人不同意这一次作废，发起方也可以撤回（DR-057、DR-058、DR-063）',
      '清算：发起方提出、全体股东确认后执行。账上的钱先补欠款，再还借款的本金，剩下的按持股分给股东；钱不够还本金时出借人按没收回的本金比例分，股东是 0。分完项目自动进入「结束」（DR-063）',
      '分红和清算是同一套流程、同两张表，同一时间只能有一次在等确认；等确认期间不能开新的一期，有一期没分完也不能提',
      '项目账上还有钱时不能直接推进到「结束」，要先清算',
      '支出计划（还没做）'
    ],
    pages: [{ path: '/p/:projectId/settlement', name: '项目页 · 结算', access: '成员' }],
    dataObjects: ['结算期', '分账明细', '欠款', '台账流水', '股东决议（分红、清算）', '决议明细'],
    rules: ['R2', 'R3', 'R7', 'R8', 'R9', 'R12', 'R13'],
    dependsOn: ['projects', 'ledger', 'roles', 'model', 'providers', 'domain-terms'],
    files: [
      { path: 'src/features/settlement/index.ts', role: '对外出口' },
      {
        path: 'src/features/settlement/repo.ts',
        role: 'settlement_periods、payout_lines、payout_debts、ledger_entries 四张表的读写语句；每笔流水带着钱的性质'
      },
      {
        path: 'src/features/settlement/schema.ts',
        role: '入参结构：期次名称、实际收入、实际成本、数据来源、异议理由、实付方案的说明'
      },
      {
        path: 'src/features/settlement/service.ts',
        role: '开期、录数、按合约核算、确认与异议、退回重算、录实付方案、执行分配并记台账、欠款的补付与放弃'
      },
      {
        path: 'src/features/settlement/resolutions.repo.ts',
        role: 'equity_resolutions、equity_resolution_lines 两张表的读写语句：一次分红或清算，和它名下每个人的那一行'
      },
      {
        path: 'src/features/settlement/resolutions.service.ts',
        role: '分红和清算：算留存、提出、股东确认或不同意、撤回、执行并记台账；清算完把项目推进到结束'
      },
      { path: 'src/features/settlement/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/settlement/routes.tsx', role: '项目页 · 结算的网址' },
      {
        path: 'src/features/settlement/pages/ProjectSettlementPage.tsx',
        role: '账户余额、当前这一期（含钱不够时的警示和实付方案）、已结算的期、欠款、台账'
      },
      {
        path: 'src/features/settlement/components/PayoutTable.tsx',
        role: '一期的分账单：谁该拿多少、凭什么、第几顺位付、认没认'
      },
      {
        path: 'src/features/settlement/components/ResolutionPanel.tsx',
        role: '分红和清算那一栏：留存多少、正在等确认的那一次、提出的表单、以前的记录'
      }
    ],
    tests: ['tests/features/settlement/routes.test.ts'],
    simulated: [
      '经营数据由人工录入，不接真实经营系统',
      '不发生真实资金流动。付款由持牌支付机构承担，平台只发指令、接流水号（第 12.0 节）'
    ]
  })
]
