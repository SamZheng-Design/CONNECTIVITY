/**
 * 工程图登记表：流程。
 * 每个流程说明一件事怎样依次经过各个模块。
 */
import type { FlowDefinition } from './types'

export const FLOWS: FlowDefinition[] = [
  {
    id: 'project-lifecycle',
    name: '项目生命周期',
    summary:
      '一个项目从创建到结束经过的阶段。阶段怎样流转、每个阶段各身份能做什么，统一由“阶段流转”引擎判定。',
    steps: [
      {
        name: '草稿',
        description: '发起方选模板、改模型、填背景、设角色。项目不公开。',
        moduleIds: ['projects', 'library', 'model', 'roles', 'domain-lifecycle']
      },
      {
        name: '组局',
        description: '发起方发布项目并邀请成员。成员看资料、试算、讨论；发起方把线下谈定的结果录成方案。',
        moduleIds: ['projects', 'plaza', 'model', 'roles']
      },
      {
        name: '确认',
        description: '发起方发布方案版本。每个成员分别确认“认可事”和“认可利”。出新版本则确认清零。',
        moduleIds: ['proposal']
      },
      {
        name: '募资（可跳过）',
        description: '资金角色开放认购，按角色总量封顶。认购人只选金额，条件就是角色条款。',
        moduleIds: ['funding', 'verification']
      },
      {
        name: '签约',
        description: '系统按方案版本为每个参与生成一张合约，各方查看、修改、签署。',
        moduleIds: ['contracts']
      },
      {
        name: '到位',
        description: '现金贡献进入项目账户；非现金贡献由贡献方标记交付、发起方核验。',
        moduleIds: ['ledger']
      },
      {
        name: '运营',
        description: '每个结算期：汇集经营数据、核对、按合约核算、各方确认、执行分配并核对到账。',
        moduleIds: ['settlement', 'ledger', 'me']
      },
      {
        name: '结束或终止',
        description: '合作期满完成最后一期结算后结束；中途无法继续时按规则终止，记录保留可查。',
        moduleIds: ['reputation', 'domain-lifecycle']
      }
    ]
  },
  {
    id: 'rule-chain',
    name: '规则链',
    summary: '同一份条件怎样从模板一路传到分账。上游任何一环改动，下游都需要重新确认。',
    steps: [
      {
        name: '模板版本',
        description: 'SBU 的建议商业模型和默认角色，由 DeepConnect 维护，带版本号。',
        moduleIds: ['library', 'admin']
      },
      {
        name: '经营账',
        description: '项目继承模板参数并修改，算出这门生意本身赚不赚钱。',
        moduleIds: ['model', 'domain-model']
      },
      {
        name: '角色条款与参与账',
        description: '每个角色贡献什么、得什么。参与账建立在经营账之上。',
        moduleIds: ['roles', 'domain-terms']
      },
      {
        name: '方案版本',
        description: '经营账参数、全部角色条款、实施安排的一次不可修改的快照。',
        moduleIds: ['proposal']
      },
      {
        name: '合约',
        description: '一个参与一张合约，经济条款取自方案版本。',
        moduleIds: ['contracts']
      },
      {
        name: '分账单',
        description: '每个结算期按合约算出每个参与的应得金额。',
        moduleIds: ['settlement', 'domain-settlement']
      },
      {
        name: '台账',
        description: '分配的执行记入项目账户，只追加、不修改。',
        moduleIds: ['ledger', 'domain-model']
      },
      {
        name: '积分',
        description: '履约事实和结算结果沉淀为各主体的积分。',
        moduleIds: ['reputation', 'domain-reputation']
      }
    ]
  },
  {
    id: 'money-path',
    name: '资金路径',
    summary: '钱在一个项目里怎样进、怎样出。现阶段全部是平台内部台账的模拟，没有真实资金流动。',
    steps: [
      {
        name: '出资',
        description: '各出资方的投入款进入项目的投入款账户。',
        moduleIds: ['ledger', 'providers']
      },
      {
        name: '按计划支出',
        description: '项目支出严格按方案里的支出计划执行。',
        moduleIds: ['ledger', 'proposal']
      },
      {
        name: '经营收入回账',
        description: '经营收入统一回到项目的经营收款账户。',
        moduleIds: ['ledger']
      },
      {
        name: '核算',
        description: '每期由收入算到利润，再算到可分配现金，三个数分开。',
        moduleIds: ['settlement', 'domain-settlement']
      },
      {
        name: '按合约分配',
        description: '可分配现金按合约约定的顺序和比例分到每个参与，各方之和等于总额。',
        moduleIds: ['settlement', 'ledger', 'domain-model']
      },
      {
        name: '到账与查看',
        description: '各方在“我的权益”里看到每个项目每个角色的应得与已得。',
        moduleIds: ['me', 'notifications']
      }
    ]
  },
  {
    id: 'participant-path',
    name: '参与者路径',
    summary: '一个人对一个项目的身份怎样逐级上升。每升一级由一个动作触发，认证门槛出现在那个动作上。',
    steps: [
      {
        name: '访客',
        description: '不登录，浏览首页项目流、生意库和项目摘要。',
        moduleIds: ['home', 'library', 'projects']
      },
      {
        name: '注册',
        description: '手机号加验证码。完成后回到原来那一页、原来那个动作。',
        moduleIds: ['auth']
      },
      {
        name: '成为成员',
        description: '通过邀请链接或申请加入项目，之后能看全部信息、试算、讨论。',
        moduleIds: ['projects', 'domain-permissions']
      },
      {
        name: '实名认证',
        description: '做确认、发起、认购这些动作之前需要实名。',
        moduleIds: ['verification', 'admin']
      },
      {
        name: '确认方',
        description: '对方案版本做双确认，或在募资阶段认购。',
        moduleIds: ['proposal', 'funding']
      },
      {
        name: '签约方',
        description: '完成电子签开户后签署自己的合约。',
        moduleIds: ['contracts', 'verification']
      },
      {
        name: '履约方与收款方',
        description: '按合约出资或交付，每期核对分账单并收款。',
        moduleIds: ['ledger', 'settlement']
      }
    ]
  },
  {
    id: 'request-path',
    name: '一次请求怎样穿过代码',
    summary:
      '给技术同事看的路径：浏览器发来一个请求，依次经过哪些层。每一层只做一件事，所以出了问题能直接定位到层。',
    steps: [
      {
        name: '应用入口',
        description: '把各功能的网址挂到同一个应用上，不含业务逻辑。',
        moduleIds: ['entry']
      },
      {
        name: '请求编号与错误处理',
        description: '给请求分配编号；之后任何一层抛出的错误都在这里收拢成统一的页面或数据。',
        moduleIds: ['platform']
      },
      {
        name: '功能的 routes',
        description: '解析请求、校验入参，调用本功能的 service，决定返回页面还是数据。',
        moduleIds: ['system', 'home', 'auth', 'blueprint', 'showcase']
      },
      {
        name: '功能的 service',
        description: '业务流程：检查权限，调用规则引擎计算，调用 repo 读写数据库，调用外部服务接口。',
        moduleIds: ['domain-permissions', 'providers']
      },
      {
        name: '页面外壳与通用组件',
        description: 'service 准备好数据后交给页面。页面只负责展示，不访问数据库。',
        moduleIds: ['layouts', 'design']
      }
    ]
  },
  {
    id: 'delivery',
    name: '一块积木怎样交付',
    summary:
      '每块积木从写完代码到交到 Sam 手上经过的把关。测试和运维各管一段，任何一步不过就停下来，不往后走。',
    steps: [
      {
        name: '实现并登记',
        description: '写代码和测试；每新增一个文件，在工程图登记表里登记它属于哪个模块。',
        moduleIds: ['blueprint']
      },
      {
        name: '自检',
        description:
          'npm run check：格式、三套类型检查、全部自动测试与覆盖率门槛、模块边界、工程图一致性、构建、体积预算。',
        moduleIds: ['quality', 'build', 'ops']
      },
      {
        name: '运行验收',
        description:
          'npm run verify：把刚构建的站点真实跑起来，冒烟检查、浏览器走查，再核对进程没有自行重启、错误日志没有新增。',
        moduleIds: ['ops', 'quality', 'system']
      },
      {
        name: '记录',
        description: '更新工程图登记表、积木记录、受影响的文档。写明哪些是模拟的、哪些没做、哪些没验证。',
        moduleIds: ['blueprint']
      },
      {
        name: '提交并同步',
        description:
          'npm run sync：推送到 GitHub 和平台仓库，核对本地与两个仓库是同一个提交。推送被拒绝时停下来查原因，不强推。',
        moduleIds: ['ops']
      }
    ]
  }
]
