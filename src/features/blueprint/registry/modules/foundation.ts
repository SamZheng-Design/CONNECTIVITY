/**
 * 工程图登记表：通用底座的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const FOUNDATION_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'platform',
    systemId: 'foundation',
    name: '请求与数据底座',
    summary: '每个请求都会经过的通用处理，以及数据库写入的统一入口。',
    bricks: ['B00', 'B02', 'B03'],
    status: 'built',
    directory: 'src/platform',
    responsibilities: [
      '给每个请求分配编号，写进响应头和错误信息',
      '把所有错误收拢成统一的页面或数据',
      '多条数据库写入“要么全成、要么全不成”的唯一入口',
      '操作记录：只追加，数据库里有触发器拒绝修改和删除；可以和业务写入放进同一批',
      '拦下从别的网站发来的写入请求',
      '“当前是谁在访问”的数据结构；“回到原处”的地址核对：只接受站内路径',
      '随机数、摘要、时间的存储格式',
      '数据库里应当有哪些表的清单，供健康检查核对',
      '门槛：一件事要求某个认证级别，没达到时带去登录或认证并记下原处（B03）',
      '表单提交的通用处理：读出各项、逐项核对；办完一件事之后页面顶部那句结果的通用做法（B03）'
    ],
    dataObjects: ['操作记录'],
    rules: ['R8'],
    files: [
      { path: 'src/platform/env.ts', role: '运行环境的类型：数据库等绑定、每次请求携带的变量' },
      { path: 'src/platform/errors.ts', role: '统一的错误代码、状态码和返回结构' },
      { path: 'src/platform/http.ts', role: '请求编号；把所有错误收拢成统一输出' },
      {
        path: 'src/platform/database.ts',
        role: '多条写入整体提交的唯一入口；“某一行确实存在”这个条件的统一写法'
      },
      { path: 'src/platform/build.ts', role: '本次构建的编号' },
      {
        path: 'src/platform/viewer.ts',
        role: '“当前是谁在访问”的数据结构：账户、当前身份、可以代表的全部身份'
      },
      { path: 'src/platform/operation.ts', role: '一次写入操作的环境：请求编号和发生的时刻' },
      { path: 'src/platform/repo.ts', role: '操作记录的数据库访问：追加、按对象查询' },
      { path: 'src/platform/return-to.ts', role: '“回到原处”：核对回去的地址，只接受站内路径' },
      { path: 'src/platform/crypto.ts', role: '编号、登录凭证、数字验证码的生成；摘要' },
      { path: 'src/platform/time.ts', role: '时间的存储格式和加减' },
      { path: 'src/platform/tables.ts', role: '数据库里应当有哪些表' },
      { path: 'src/platform/gate.ts', role: '门槛：级别不够时带去登录或认证，并记下原处' },
      { path: 'src/platform/forms.ts', role: '表单提交的通用处理：读出各项、逐项核对、编号的格式' },
      { path: 'src/platform/notices.ts', role: '办完一件事之后页面顶部那句结果：只认表里有的名字' },
      { path: 'migrations/0001_audit_logs.sql', role: '迁移：操作记录表，以及拒绝修改和删除的触发器' }
    ],
    tests: [
      'tests/platform/errors.test.ts',
      'tests/platform/http.test.ts',
      'tests/platform/database.test.ts',
      'tests/platform/audit.test.ts',
      'tests/platform/migrations.test.ts',
      'tests/platform/ledger-nature.test.ts',
      'tests/platform/demo.test.ts',
      'tests/platform/return-to.test.ts',
      'tests/platform/crypto.test.ts',
      'tests/platform/gate.test.ts',
      'tests/platform/notices.test.ts',
      'tests/platform/row-proof.test.ts'
    ]
  }),
  defineModule({
    id: 'providers',
    systemId: 'foundation',
    name: '外部服务接口',
    summary: '短信、实名、电子签、支付、模型五类外部服务的统一接口，各配一个模拟实现。',
    bricks: ['B02', 'B03', 'B06', 'B09', 'B11'],
    status: 'built',
    directory: 'src/providers',
    responsibilities: [
      '为每类外部服务定义一个接口',
      '现阶段各配一个模拟实现',
      '以后接入真实服务时只新增实现并切换配置，业务代码不动'
    ],
    rules: ['R11'],
    dependsOn: ['platform'],
    files: [
      { path: 'src/providers/sms/types.ts', role: '短信服务的接口' },
      { path: 'src/providers/sms/simulated.ts', role: '短信的模拟实现：不发短信' },
      { path: 'src/providers/sms/index.ts', role: '短信服务的出口：业务代码从这里取' },
      { path: 'src/providers/identity/types.ts', role: '实名核验服务的接口' },
      { path: 'src/providers/identity/simulated.ts', role: '实名核验的模拟实现：不给结论，一律转人工审核' },
      { path: 'src/providers/identity/index.ts', role: '实名核验服务的出口：业务代码从这里取' },
      { path: 'src/providers/esign/types.ts', role: '电子签服务的接口：发签署指令、接回结果' },
      { path: 'src/providers/esign/simulated.ts', role: '电子签的模拟实现：点一下即视为签署' },
      { path: 'src/providers/esign/index.ts', role: '电子签服务的出口：业务代码从这里取' },
      { path: 'src/providers/payment/types.ts', role: '支付与虚拟账户的接口：发开户和收款指令、接回结果' },
      { path: 'src/providers/payment/simulated.ts', role: '支付的模拟实现：点一下即视为开户、到账' },
      { path: 'src/providers/payment/index.ts', role: '支付服务的出口：业务代码从这里取' }
    ],
    tests: [
      'tests/providers/sms.test.ts',
      'tests/providers/identity.test.ts',
      'tests/providers/esign.test.ts',
      'tests/providers/payment.test.ts'
    ],
    simulated: [
      '短信：不发短信，验证码直接显示在登录页上（B02）',
      '实名核验：不联系任何外部服务，一律回答“没有结论，请人工审核”（B03）',
      '电子签：不联系任何外部服务，点一下即视为签署（B09）。真实签约由易签宝一类的机构承担，平台只发指令、接结果',
      '支付与虚拟账户：不联系任何外部机构，点一下即视为开户、到账（B11）。资金托管由持牌支付机构承担，平台只发指令、接结果',
      '模型服务随对应的积木加入，届时同样先配模拟实现'
    ]
  }),
  defineModule({
    id: 'design',
    systemId: 'foundation',
    name: '设计变量与通用组件',
    summary: '全站的颜色、字体只在这里定义；按钮、表单、表格、金额、状态、提示等通用组件也在这里。',
    bricks: ['B00', 'B01', 'B02'],
    status: 'built',
    directory: 'src/design',
    responsibilities: [
      '设计变量：现阶段只有黑白灰，按用途命名，换肤只改一个文件',
      '全站样式入口',
      '通用组件：按钮、表单五件、标签、状态、“示意”、金额、关键数字、进度、表格、键值列表、卡片、提示、空状态、加载、页签、面包屑、页面骨架',
      '状态一律用五种形状表示，不靠颜色；模拟的内容一律用斜纹的“示意”标出',
      '金额的文字格式：只做整数运算，传入的不是整数“分”时直接报错',
      '每个组件都必须摆在组件陈列页上，由自动测试核对'
    ],
    files: [
      { path: 'src/design/tokens.css', role: '设计变量：颜色、字体、版心宽度、标题字号' },
      {
        path: 'src/design/app.css',
        role: '全站样式入口，构建时生成样式文件；斜纹、隐藏滚动条两个自定义样式'
      },
      { path: 'src/design/debug.css', role: '调试开关的样式：功能块的虚线框、名字标签、左下角的提示条' },
      { path: 'src/design/format/money.ts', role: '金额的文字格式：¥12,345.67、¥500 万' },
      { path: 'src/design/format/datetime.ts', role: '时间的文字格式：一律北京时间，2026-12-12 21:30' },
      { path: 'src/design/ui/shared.ts', role: '拼接 class；挑出允许透传的 data-* 和 aria-* 属性' },
      { path: 'src/design/ui/Button.tsx', role: '按钮，以及外观是按钮的链接' },
      { path: 'src/design/ui/Mark.tsx', role: '图形标记：用五种形状表示状态' },
      { path: 'src/design/ui/StatusTag.tsx', role: '状态标签：图形标记加文字' },
      { path: 'src/design/ui/Tag.tsx', role: '标签：分类和属性' },
      { path: 'src/design/ui/Simulated.tsx', role: '“示意”标签和“示意”区域' },
      { path: 'src/design/ui/Demo.tsx', role: '“演示”标签：这个对象是演示示例' },
      { path: 'src/design/ui/Money.tsx', role: '金额显示' },
      { path: 'src/design/ui/Stat.tsx', role: '关键数字' },
      { path: 'src/design/ui/ProgressBar.tsx', role: '进度条' },
      { path: 'src/design/ui/Field.tsx', role: '表单项的外框：名称、说明、出错提示' },
      { path: 'src/design/ui/TextInput.tsx', role: '单行输入框，可带单位' },
      { path: 'src/design/ui/Textarea.tsx', role: '多行输入框' },
      { path: 'src/design/ui/Select.tsx', role: '下拉选择' },
      { path: 'src/design/ui/Choice.tsx', role: '勾选框和单选组' },
      { path: 'src/design/ui/Table.tsx', role: '表格：对齐、合计行、空状态' },
      { path: 'src/design/ui/DescriptionList.tsx', role: '键值列表' },
      { path: 'src/design/ui/Card.tsx', role: '卡片' },
      { path: 'src/design/ui/Notice.tsx', role: '提示条：说明、已完成、请注意、出错了' },
      { path: 'src/design/ui/EmptyState.tsx', role: '空状态' },
      { path: 'src/design/ui/Loading.tsx', role: '加载状态：转圈和占位条' },
      { path: 'src/design/ui/Tabs.tsx', role: '页签，可以分组' },
      { path: 'src/design/ui/Breadcrumbs.tsx', role: '面包屑' },
      { path: 'src/design/ui/Page.tsx', role: '页面骨架的部件：版心、页面标题、分区' }
    ],
    tests: [
      'tests/design/format/money.test.ts',
      'tests/design/format/datetime.test.ts',
      'tests/design/ui/shared.test.ts',
      'tests/design/ui/button.test.ts',
      'tests/design/ui/display.test.ts',
      'tests/design/ui/forms.test.ts',
      'tests/design/ui/table.test.ts',
      'tests/design/ui/feedback.test.ts',
      'tests/design/ui/page.test.ts'
    ]
  }),
  defineModule({
    id: 'layouts',
    systemId: 'foundation',
    name: '页面外壳',
    summary: '每个页面共用的外层结构：HTML 外壳、页头、页脚、整页骨架、错误页、调试开关。',
    bricks: ['B00', 'B01', 'B02', 'B03'],
    status: 'built',
    directory: 'src/layouts',
    responsibilities: [
      '整页的 HTML 外壳：标题、样式和脚本的引入',
      '统一的错误页',
      '平台页面的整页骨架：页头、正文、页脚；键盘可以直接跳到正文',
      '全站导航的条目只在一个文件里；还没建成的入口显示为“尚未开放”，不输出链接',
      '调试开关：任何页面的网址后面加 ?debug=1，显示每个功能块的名字',
      '登录之后页头右侧是身份菜单：显示当前身份、切换身份、去账户页和认证页、退出登录；运营人员多一项“运营后台”',
      '页头右侧的消息和发起项目两个入口，由后面的积木加入（B14、B05）'
    ],
    dependsOn: ['design', 'platform', 'domain-permissions'],
    files: [
      { path: 'src/layouts/Document.tsx', role: '整页的 HTML 外壳；每个页面都带上调试开关' },
      { path: 'src/layouts/ErrorPage.tsx', role: '统一的错误页' },
      { path: 'src/layouts/assets.ts', role: '给静态资源网址加上构建编号' },
      { path: 'src/layouts/SiteShell.tsx', role: '平台页面的整页骨架：页头、正文、页脚' },
      { path: 'src/layouts/SiteHeader.tsx', role: '全站页头：标志、主导航、账户入口' },
      { path: 'src/layouts/SiteFooter.tsx', role: '全站页脚：介绍、开发期入口、“演示版本”说明、构建编号' },
      { path: 'src/layouts/navigation.ts', role: '全站导航的条目：名称、网址、是否已开放、由哪块积木建成' },
      { path: 'src/layouts/IdentityMenu.tsx', role: '页头右侧的身份菜单：当前身份、切换、账户页、退出' },
      { path: 'src/layouts/islands/debug.ts', role: '调试开关的交互块：全站共用' },
      { path: 'src/layouts/islands/menu.ts', role: '页头菜单的交互块：点外面或按 Esc 时收起' }
    ],
    tests: [
      'tests/layouts/layouts.test.ts',
      'tests/layouts/site.test.ts',
      'tests/layouts/navigation.test.ts',
      'tests/layouts/staff-menu.test.ts'
    ]
  })
]
