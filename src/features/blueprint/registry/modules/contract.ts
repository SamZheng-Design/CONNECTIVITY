/**
 * 工程图登记表：合约的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const CONTRACT_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'contracts',
    systemId: 'contract',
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
    systemId: 'contract',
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
  })
]
