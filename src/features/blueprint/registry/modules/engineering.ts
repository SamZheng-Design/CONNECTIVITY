/**
 * 工程图登记表：工程支撑的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const ENGINEERING_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'entry',
    systemId: 'engineering',
    name: '应用入口',
    summary: '把各功能的网址挂到同一个应用上。不含业务逻辑。',
    bricks: ['B00', 'B02'],
    status: 'built',
    directory: 'src/index.tsx',
    responsibilities: [
      '安装请求编号和统一错误处理',
      '安装写入请求的来源检查和登录状态，顺序固定：先检查来源，再认访问者',
      '挂载各功能的网址',
      '每新增一个功能，在这里加一行'
    ],
    dependsOn: ['platform', 'layouts', 'system', 'home', 'auth', 'blueprint', 'showcase'],
    files: [{ path: 'src/index.tsx', role: '应用入口' }],
    tests: ['tests/app.test.ts']
  }),
  defineModule({
    id: 'system',
    systemId: 'engineering',
    name: '系统状态',
    summary: '健康检查：站点和数据库是否正常。',
    bricks: ['B00', 'B02'],
    status: 'built',
    directory: 'src/features/system',
    responsibilities: [
      '报告站点是否正常、数据库是否连通、当前运行的是哪次构建',
      '核对数据库里应当有的表是否都在；缺表说明迁移没有执行，站点算不正常'
    ],
    pages: [{ path: '/api/health', name: '健康检查', access: '所有人' }],
    dependsOn: ['platform'],
    files: [
      { path: 'src/features/system/index.ts', role: '对外出口' },
      { path: 'src/features/system/routes.ts', role: '网址' },
      { path: 'src/features/system/service.ts', role: '汇总各项健康检查的结果' },
      { path: 'src/features/system/repo.ts', role: '向数据库发一条最简单的查询；列出现有的表' }
    ],
    tests: ['tests/features/system/routes.test.ts']
  }),
  defineModule({
    id: 'blueprint',
    systemId: 'engineering',
    name: '工程图',
    summary: '你正在看的这张图：产品由哪些部件组成、各自在哪、怎样流转、建到哪一步。',
    bricks: ['B00'],
    status: 'built',
    directory: 'src/features/blueprint',
    responsibilities: [
      '登记表：系统、模块、流程、规则、积木',
      '总览、系统、模块、流程、规则、积木六类页面',
      '在总览上选一条流程，高亮它经过的模块',
      '在总览和积木页上标出当前位置：上一步、这一步、下一步',
      '每做完一块积木，更新登记表；自动测试核对登记表与代码目录一致',
      '内部工具，用自己的外框，不用平台的页头页脚；状态方块、面包屑、字号和版心取自通用组件，不另画一份'
    ],
    pages: [
      { path: '/blueprint', name: '总览', access: '所有人' },
      { path: '/blueprint/systems/:systemId', name: '系统', access: '所有人' },
      { path: '/blueprint/modules/:moduleId', name: '模块', access: '所有人' },
      { path: '/blueprint/flows', name: '流程列表', access: '所有人' },
      { path: '/blueprint/flows/:flowId', name: '流程', access: '所有人' },
      { path: '/blueprint/rules', name: '核心规则', access: '所有人' },
      { path: '/blueprint/bricks', name: '积木进度', access: '所有人' },
      { path: '/api/blueprint', name: '登记表数据', access: '所有人' }
    ],
    dependsOn: ['platform', 'layouts', 'design'],
    files: [
      { path: 'src/features/blueprint/index.ts', role: '对外出口' },
      { path: 'src/features/blueprint/routes.tsx', role: '网址' },
      { path: 'src/features/blueprint/service.ts', role: '把登记表整理成各页面需要的数据' },
      { path: 'src/features/blueprint/schema.ts', role: '服务端页面与浏览器交互块之间的约定' },
      { path: 'src/features/blueprint/registry/index.ts', role: '登记表汇总' },
      { path: 'src/features/blueprint/registry/types.ts', role: '登记表的数据结构' },
      { path: 'src/features/blueprint/registry/define.ts', role: '填写模块时用的辅助函数' },
      { path: 'src/features/blueprint/registry/systems.ts', role: '登记：系统' },
      { path: 'src/features/blueprint/registry/flows.ts', role: '登记：流程' },
      { path: 'src/features/blueprint/registry/rules.ts', role: '登记：核心规则' },
      { path: 'src/features/blueprint/registry/bricks.ts', role: '登记：积木' },
      { path: 'src/features/blueprint/registry/process.ts', role: '登记：每块积木要过的六道工序' },
      { path: 'src/features/blueprint/registry/modules/identity.ts', role: '登记：身份的模块' },
      { path: 'src/features/blueprint/registry/modules/business.ts', role: '登记：商业的模块' },
      { path: 'src/features/blueprint/registry/modules/interest.ts', role: '登记：利益的模块' },
      { path: 'src/features/blueprint/registry/modules/contract.ts', role: '登记：合约的模块' },
      { path: 'src/features/blueprint/registry/modules/clearing.ts', role: '登记：清结算的模块' },
      {
        path: 'src/features/blueprint/registry/modules/foundation.ts',
        role: '登记：Connectivity 底座的模块'
      },
      { path: 'src/features/blueprint/registry/modules/engines.ts', role: '登记：规则引擎的模块' },
      { path: 'src/features/blueprint/registry/modules/engineering.ts', role: '登记：工程支撑的模块' },
      {
        path: 'src/features/blueprint/components/BlueprintShell.tsx',
        role: '工程图各页共用的外框：页头、导航、面包屑、页脚'
      },
      {
        path: 'src/features/blueprint/components/StatusMark.tsx',
        role: '建设状态对应哪种形状、叫什么；形状的画法在通用组件里'
      },
      { path: 'src/features/blueprint/components/ModuleTile.tsx', role: '总览和系统页上的模块方块' },
      { path: 'src/features/blueprint/components/ModuleChip.tsx', role: '指向某个模块的小标签' },
      { path: 'src/features/blueprint/components/Panel.tsx', role: '带标题的内容区块' },
      { path: 'src/features/blueprint/components/format.ts', role: '序号等通用文字格式' },
      {
        path: 'src/features/blueprint/components/PositionStrip.tsx',
        role: '当前位置：上一步、这一步、下一步'
      },
      { path: 'src/features/blueprint/pages/OverviewPage.tsx', role: '总览页' },
      { path: 'src/features/blueprint/pages/SystemPage.tsx', role: '系统页' },
      { path: 'src/features/blueprint/pages/ModulePage.tsx', role: '模块页' },
      { path: 'src/features/blueprint/pages/FlowListPage.tsx', role: '流程列表页' },
      { path: 'src/features/blueprint/pages/FlowPage.tsx', role: '流程页' },
      { path: 'src/features/blueprint/pages/RulesPage.tsx', role: '核心规则页' },
      { path: 'src/features/blueprint/pages/BricksPage.tsx', role: '积木进度页' },
      { path: 'src/features/blueprint/islands/flow-highlight.ts', role: '总览页上选流程、高亮模块的交互' }
    ],
    tests: [
      'tests/features/blueprint/service.test.ts',
      'tests/features/blueprint/routes.test.ts',
      'tests/features/blueprint/schema.test.ts',
      'tests/features/blueprint/components.test.ts'
    ]
  }),
  defineModule({
    id: 'showcase',
    systemId: 'engineering',
    name: '组件陈列',
    summary: '把全部通用组件按用途摆在一页上。改组件样子时在这里找到它、改完在这里看它在各种状态下是否正常。',
    bricks: ['B01'],
    status: 'built',
    directory: 'src/features/showcase',
    responsibilities: [
      '十个分区：颜色与字体、按钮、标签与状态、金额与数字、表单、表格与列表、提示与空状态与加载、页签与面包屑、页面骨架、调试开关',
      '每个分区写明它对应的源文件',
      '整页骨架的第一个使用者：页头、版心、页面标题、分区、页脚都来自通用层',
      '颜色的数值在浏览器里从实际生效的样式读出，换肤后不用改这一页',
      '自动测试核对：src/design 下的每个文件都摆在某个分区里，每个颜色变量都列出'
    ],
    pages: [{ path: '/showcase', name: '组件陈列', access: '所有人（内部页面，上线前是否保留待定）' }],
    dependsOn: ['design', 'layouts', 'platform'],
    files: [
      { path: 'src/features/showcase/index.ts', role: '对外出口' },
      { path: 'src/features/showcase/routes.tsx', role: '网址' },
      {
        path: 'src/features/showcase/service.ts',
        role: '把目录和样品数据整理成页面需要的样子；合计由计算得出'
      },
      { path: 'src/features/showcase/catalog.ts', role: '目录：有哪些分区、各陈列哪些文件；全部颜色变量' },
      { path: 'src/features/showcase/pages/ShowcasePage.tsx', role: '陈列页' },
      {
        path: 'src/features/showcase/components/SectionFrame.tsx',
        role: '一个分区的外框：序号、名称、对应文件'
      },
      { path: 'src/features/showcase/components/Specimen.tsx', role: '一件样品：名称、用法说明、组件本身' },
      { path: 'src/features/showcase/components/FoundationSection.tsx', role: '分区：颜色与字体' },
      { path: 'src/features/showcase/components/ButtonsSection.tsx', role: '分区：按钮' },
      { path: 'src/features/showcase/components/StatusSection.tsx', role: '分区：标签与状态' },
      { path: 'src/features/showcase/components/FiguresSection.tsx', role: '分区：金额与数字' },
      { path: 'src/features/showcase/components/FormsSection.tsx', role: '分区：表单' },
      { path: 'src/features/showcase/components/DataSection.tsx', role: '分区：表格与列表' },
      { path: 'src/features/showcase/components/FeedbackSection.tsx', role: '分区：提示、空状态与加载' },
      { path: 'src/features/showcase/components/NavigationSection.tsx', role: '分区：页签与面包屑' },
      {
        path: 'src/features/showcase/components/StructureSection.tsx',
        role: '分区：页面骨架，以及平台导航各入口是否开放'
      },
      { path: 'src/features/showcase/components/DebugSection.tsx', role: '分区：调试开关的用法' },
      { path: 'src/features/showcase/islands/token-values.ts', role: '在浏览器里读出每个颜色变量当前的数值' }
    ],
    tests: [
      'tests/features/showcase/service.test.ts',
      'tests/features/showcase/routes.test.ts',
      'tests/features/showcase/catalog.test.ts'
    ],
    simulated: ['样品里的角色、金额、状态都是为展示版式而编的，不代表任何真实项目；页面上已标明']
  }),
  defineModule({
    id: 'quality',
    systemId: 'engineering',
    name: '质量闸门',
    summary:
      '每块积木收尾时执行的检查：模块边界有没有被破坏，工程图与代码、文档是否一致，页面在真实浏览器里是否正常。',
    bricks: ['B00'],
    status: 'built',
    directory: 'tests/architecture',
    responsibilities: [
      '检查七条依赖规则：谁可以引用谁',
      '检查工程图登记表：编号是否对得上，登记的目录和文件是否真实存在，有没有漏登记的',
      '检查登记表与文档：核心规则、积木清单、六道工序三张表逐条一致',
      '浏览器走查：在真实浏览器里逐页打开、点一遍交互、截图，供工序 G5 使用；两种宽度下都检查调试开关',
      '各功能自己的测试放在 tests 下与 src 对应的目录里，登记在各自的模块上'
    ],
    files: [
      { path: 'tests/architecture/source-files.ts', role: '读取源码文件的辅助函数' },
      { path: 'tests/architecture/dependency-rules.ts', role: '依赖规则的检查器' },
      { path: 'tests/architecture/dependency-rules.test.ts', role: '检查器自身的测试，以及对真实代码的检查' },
      {
        path: 'tests/architecture/blueprint-registry.test.ts',
        role: '工程图登记表与代码、文档的一致性检查'
      },
      {
        path: 'tests/support/database.ts',
        role: '测试用的本地数据库：全新的空库、执行过全部迁移文件的库，或停在某一份迁移之前的库'
      },
      { path: 'tests/support/render.ts', role: '把一个组件经由真实的响应输出成文本，供组件测试使用' },
      { path: 'tests/support/session.ts', role: '测试用的登录辅助：走一遍真实的登录流程，拿到登录凭证' },
      {
        path: 'tests/support/stage.ts',
        role: '测试的准备步骤：把已发布的项目直接摆到某个阶段。不是产品的入口，推进的条件另有用例单独测'
      },
      {
        path: 'tests/support/verification.ts',
        role: '测试用的认证辅助：登记运营人员、提交认证、走后台审核，都经由真实的网址'
      },
      { path: 'tests/walkthrough/walk.ts', role: '浏览器走查脚本：逐页打开、检查交互、截图' }
    ]
  }),
  defineModule({
    id: 'ops',
    systemId: 'engineering',
    name: '运行与同步',
    summary:
      '运维把关：产物有没有异常变大、站点跑起来后是否正常、进程和日志是否干净、代码是否同步到两个仓库。',
    bricks: ['B00', 'B03'],
    status: 'built',
    directory: 'ops',
    responsibilities: [
      '体积预算：服务端、样式、每个交互块各有上限，超出则自检失败',
      '冒烟检查：站点起来后用几秒钟确认健康检查、页面、静态文件、错误输出都通；换个地址就能检查线上',
      '运行验收：重启服务、冒烟检查、浏览器走查，最后核对进程没有自行重启、错误日志没有新增',
      '代码同步：把提交推到 GitHub 和平台仓库，并核对三处是同一个提交；只做快进推送，从不强推',
      'GitHub 上的自动检查：模板已备好，尚未启用。平台接入 GitHub 的授权没有创建工作流的权限，需要 Sam 开启'
    ],
    dependsOn: ['build', 'quality', 'system'],
    files: [
      { path: 'ops/budget.ts', role: '构建产物的体积预算' },
      { path: 'ops/smoke.ts', role: '冒烟检查' },
      { path: 'ops/verify.ts', role: '运行验收：重启、冒烟、走查、核对进程和日志' },
      { path: 'ops/sync.ts', role: '推送到两个仓库并核对一致' },
      { path: 'ops/staff.ts', role: '运营人员名单的维护命令：列出、登记、拿掉' },
      { path: 'ops/github-check.yml', role: 'GitHub 自动检查的模板，尚未启用' }
    ]
  }),
  defineModule({
    id: 'deploy',
    systemId: 'engineering',
    name: '部署',
    summary: '把站点放到线上，得到一个可以分享的链接。还没开工：先把演示数据铺好，再选部署方式。',
    bricks: ['B17'],
    status: 'planned',
    directory: 'deploy',
    responsibilities: [
      '选定部署方式：放在自己的 Cloudflare 账号下，还是由平台托管',
      '创建线上数据库并执行全部迁移',
      '线上核对本地验证不了的几项：真实域名下的登录凭证、线上数据库的写入、冒烟检查',
      '对外分享之前处理好模拟验证码：现在任何人拿到链接都能用任意手机号登录'
    ],
    dependsOn: ['ops', 'build', 'seed'],
    simulated: ['短信验证码是模拟的：部署给外部的人看之前必须先处理']
  }),
  defineModule({
    id: 'build',
    systemId: 'engineering',
    name: '构建与配置',
    summary: '怎样检查、测试、打包和在本地运行。',
    bricks: ['B00'],
    status: 'built',
    directory: '.',
    responsibilities: [
      '两步构建：先打包浏览器交互块和样式，再打包服务端',
      '交互块自动发现：各功能的 islands 目录，外加全站共用的 src/layouts/islands',
      '三套类型检查：服务端、浏览器、工具与测试',
      '一条命令 npm run check 依次执行格式检查、类型检查、测试与覆盖率、构建、体积预算',
      '覆盖率门槛：语句、函数、行不低于 95%，分支不低于 90%；交互块由浏览器走查覆盖，不计入'
    ],
    files: [
      { path: 'package.json', role: '依赖和命令' },
      { path: 'vite.config.ts', role: '构建配置' },
      { path: 'vitest.config.ts', role: '自动测试配置' },
      { path: 'tsconfig.base.json', role: '类型检查的共用设置' },
      { path: 'tsconfig.server.json', role: '服务端代码的类型检查范围' },
      { path: 'tsconfig.web.json', role: '浏览器交互块的类型检查范围' },
      { path: 'tsconfig.tools.json', role: '测试和配置文件的类型检查范围' },
      { path: 'tsconfig.json', role: '供编辑器使用的总配置' },
      { path: 'types/globals.d.ts', role: '构建时注入的全局常量的类型声明' },
      { path: 'wrangler.jsonc', role: 'Cloudflare 配置：数据库绑定等' },
      { path: 'ecosystem.config.cjs', role: '本地运行配置' },
      { path: '.prettierrc.json', role: '代码格式的统一设置' },
      { path: '.prettierignore', role: '不参与格式检查的文件' },
      { path: 'public/favicon.svg', role: '网站图标，原样发布' }
    ]
  }),
  defineModule({
    id: 'seed',
    systemId: 'engineering',
    name: '演示数据',
    summary: '一组演示数据：生意库模板、各类参与方、铺满各阶段的项目、广场帖子。全部带演示标记。',
    bricks: ['B16'],
    status: 'building',
    directory: 'seed',
    responsibilities: [
      '演示内容：1 个行业、2 条业务、5 个店型的模板，16 个人和 12 家企业，11 个铺满各阶段的项目，广场帖子与互评',
      '一条命令把本地数据清空并重新灌成演示状态；灌完自己数一遍，数目对不上就报错',
      '只通过各功能已有的入口写入：向运行着的站点提交真实的表单，不直接改业务表',
      '两处例外是站点上本来就没有页面能改的名单：演示手机号、运营人员'
    ],
    dependsOn: ['library', 'projects', 'model', 'roles', 'proposal', 'contracts', 'ledger', 'settlement'],
    files: [{ path: 'seed/seed.ts', role: '演示数据的内容，以及把它灌进本地库的脚本' }],
    simulated: ['样板项目的经营数据是示意数据，不是真实经营结果']
  })
]
