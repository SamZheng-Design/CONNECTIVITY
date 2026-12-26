/**
 * 工程图登记表：清结算的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const CLEARING_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'settlement',
    systemId: 'clearing',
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
