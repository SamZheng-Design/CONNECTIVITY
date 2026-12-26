/**
 * 工程图登记表：Connectivity 底座的模块。
 * 前七个是用户直接用到的：项目和个人的工作台、通知、首页、广场、关于、运营后台。
 * 后四个是所有功能共用的技术件：请求与数据、外部服务接口、通用组件、页面外壳。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const FOUNDATION_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'projects',
    systemId: 'foundation',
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
    id: 'me',
    systemId: 'foundation',
    name: '个人主页',
    summary: '一个人在平台上的全部事务：待办、项目看板、权益。',
    bricks: ['B05', 'B12'],
    status: 'built',
    directory: 'src/features/me',
    responsibilities: [
      '待办：待我确认、签署、出资、核对的事项',
      '项目看板：按参与方式（我发起、我参与、我关注、我代表的企业）和按进度两种切法',
      '我的权益：每个项目每个角色的应得与已得（B12 加入）'
    ],
    pages: [
      { path: '/me', name: '个人主页', access: '已登录' },
      { path: '/me/holdings', name: '我的权益', access: '已登录' }
    ],
    dependsOn: ['auth', 'verification', 'projects', 'settlement', 'layouts', 'design'],
    files: [
      { path: 'src/features/me/index.ts', role: '对外出口' },
      { path: 'src/features/me/paths.ts', role: '本功能的网址' },
      { path: 'src/features/me/routes.tsx', role: '网址：个人主页、我的权益' },
      { path: 'src/features/me/pages/MePage.tsx', role: '个人主页：待办与项目看板' },
      { path: 'src/features/me/pages/HoldingsPage.tsx', role: '我的权益：各项目各角色的应得与已得' }
    ],
    simulated: ['待办还是占位：真正的待办要等签署（B09）、出资（B10）、对账（B12）接上来']
  }),
  defineModule({
    id: 'notifications',
    systemId: 'foundation',
    name: '通知',
    summary: '把需要某个人**亲自做**的事送到他面前。不是项目动态的副本。',
    bricks: ['B14'],
    status: 'built',
    directory: 'src/features/notifications',
    responsibilities: [
      '**只有需要你亲自做的事才发通知**：把项目动态都变成通知，消息页立刻成为噪音，真正要紧的那条反而被淹掉',
      '「这一期的钱不够付」「有人对分账提了异议」也算：它要的那件事是去商量，不商量这一期就一直付不出去（DR-051）。这一期分完或退回重算后，各方那一条一起销掉',
      '通知和那件事**同一批提交**：分两批的话，合约生成成功、通知失败，当事人永远等不到提醒，而系统里看着一切正常',
      '**办完就不再催**：签了约还在提醒你签约，是最让人不信任一个系统的那种细节',
      '**同一件事只通知一次**：唯一索引挡着重复',
      '每条都点得动——一条点不动的通知等于没通知：它告诉你有事，却不告诉你去哪办',
      '挂在账户上而不是主体上：一个人代表几个身份时，一个地方看全，不必挨个切换'
    ],
    pages: [{ path: '/me/messages', name: '消息', access: '已登录' }],
    dataObjects: ['通知'],
    dependsOn: ['auth', 'layouts', 'design'],
    files: [
      { path: 'src/features/notifications/index.ts', role: '对外出口' },
      { path: 'src/features/notifications/repo.ts', role: 'notifications 的读写、主体到账户的解析' },
      { path: 'src/features/notifications/service.ts', role: '生成供别的功能放进自己那一批的写入语句' },
      { path: 'src/features/notifications/routes.tsx', role: '网址：消息页、全部标为已读' },
      { path: 'src/features/notifications/pages/InboxPage.tsx', role: '消息页：只放待办' }
    ],
    tests: ['tests/features/notifications/routes.test.ts'],
    simulated: []
  }),
  defineModule({
    id: 'home',
    systemId: 'foundation',
    name: '首页',
    summary: '平台的门面：打开网站第一眼看到的页面。一进来就是项目流。',
    bricks: ['B02', 'B05'],
    status: 'built',
    directory: 'src/features/home',
    responsibilities: [
      '已建成（B02）：说明平台是什么；给出访问者现在该做的那一件事（没登录是登录，登录后是账户与身份）',
      '已建成（B02）：说明协作怎样进行；列出平台的全部入口以及各自开没开，开没开直接取自全站导航',
      '已建成（B02）：项目流的位置留好了，现在是空状态，不放编出来的项目',
      '待建（B05）：展示公开项目的卡片流，每张卡一个主数字（成局进度）；按 Sector 和项目阶段筛选',
      '待建（B13、B14 之后）：展示广场最新供需和最近分账记录的摘要'
    ],
    pages: [{ path: '/', name: '首页', access: '所有人' }],
    rules: ['R12'],
    dependsOn: ['projects', 'library', 'plaza', 'reputation', 'layouts', 'design', 'platform'],
    files: [
      { path: 'src/features/home/index.ts', role: '对外出口' },
      { path: 'src/features/home/routes.tsx', role: '网址' },
      { path: 'src/features/home/service.ts', role: '整理首页的内容：主要动作、协作的几步、入口清单' },
      { path: 'src/features/home/pages/HomePage.tsx', role: '首页' },
      {
        path: 'src/features/home/components/ProjectFeed.tsx',
        role: '项目流：公开项目的卡片；一个都没有时是空状态'
      },
      {
        path: 'src/features/home/components/PlazaLatest.tsx',
        role: '广场最新供需：还没有项目的人能插进来的地方'
      },
      {
        path: 'src/features/home/components/RecentSettlements.tsx',
        role: '最近分账：首页上唯一说「真的分出过钱」的一块'
      },
      { path: 'src/features/home/components/CollaborationSteps.tsx', role: '协作怎样进行：按先后排开的几步' },
      { path: 'src/features/home/components/EntryList.tsx', role: '平台的入口：名称、里面有什么、开没开' }
    ],
    tests: ['tests/features/home/service.test.ts', 'tests/features/home/routes.test.ts']
  }),
  defineModule({
    id: 'plaza',
    systemId: 'foundation',
    name: '广场',
    summary: '项目还不存在的时候，人怎么碰上。供需帖可以关联到某个项目的某个角色。',
    bricks: ['B14'],
    status: 'built',
    directory: 'src/features/plaza',
    responsibilities: [
      '发布和浏览「我有」「我要」「动态」三种帖子',
      '**浏览不拦任何人，发帖要登录**：广场是还没进来的人唯一看得见的地方，拦住它，路过的人连「这里有没有人」都不知道',
      '发不出去时说清是哪一项不对：标题、正文还是类型（DR-050）。以前一律报「没找到这个帖子」',
      '把帖子关联到项目角色（J8）。这是广场和项目之间唯一的一条线，也是广场存在的意义',
      '**只能关联公开项目**：仅邀请的项目连存在都不该让外人知道，发帖人自己是成员也不行（R12）',
      '帖子删不掉，只能关闭——别人可能是看了它才找上你的，那条线索不该断（同 R8）'
    ],
    pages: [
      { path: '/plaza', name: '广场', access: '浏览公开，发帖需注册' },
      { path: '/plaza/:postId', name: '帖子页', access: '所有人' }
    ],
    dataObjects: ['广场帖子'],
    rules: ['R8', 'R12'],
    dependsOn: ['auth', 'projects', 'roles', 'layouts', 'design'],
    files: [
      { path: 'src/features/plaza/index.ts', role: '对外出口' },
      { path: 'src/features/plaza/repo.ts', role: 'plaza_posts 的读写' },
      { path: 'src/features/plaza/service.ts', role: '发帖、浏览、关闭的业务流程' },
      { path: 'src/features/plaza/schema.ts', role: '帖子的入参结构和三种类型' },
      { path: 'src/features/plaza/notices.ts', role: '成功与失败时给人看的话' },
      { path: 'src/features/plaza/routes.tsx', role: '网址：广场、帖子页、发帖、关帖' },
      { path: 'src/features/plaza/pages/PlazaPage.tsx', role: '广场' },
      { path: 'src/features/plaza/pages/PostPage.tsx', role: '一条帖子，可以单独分享' },
      { path: 'src/features/plaza/components/PostCard.tsx', role: '一条帖子的卡片' }
    ],
    tests: ['tests/features/plaza/routes.test.ts'],
    simulated: []
  }),
  defineModule({
    id: 'about',
    systemId: 'foundation',
    name: '关于',
    summary: 'DeepConnect 的介绍页：把一堆功能串成一个平台的那条线。',
    bricks: ['B15'],
    status: 'built',
    directory: 'src/features/about',
    responsibilities: [
      '介绍 DeepConnect 是什么、怎么运转、坚持什么',
      '说清凭什么是平台而不是某一门生意的系统：接新行业要不要改代码',
      '说清平台不做什么：电子签、资金托管、身份核验一律外接',
      '说清「示意」和「for demo」的区别'
    ],
    pages: [{ path: '/about', name: '关于', access: '所有人' }],
    dependsOn: ['layouts', 'design'],
    files: [
      { path: 'src/features/about/index.ts', role: '对外出口' },
      { path: 'src/features/about/routes.tsx', role: '网址：/about' },
      { path: 'src/features/about/pages/AboutPage.tsx', role: '关于页' }
    ],
    tests: ['tests/features/about/routes.test.ts']
  }),
  defineModule({
    id: 'admin',
    systemId: 'foundation',
    name: '运营后台',
    summary: 'DeepConnect 运营人员的工作台。',
    bricks: ['B03', 'B04', 'B15'],
    status: 'built',
    directory: 'src/features/admin',
    responsibilities: [
      '只有运营人员能进：没登录的带去登录；登录了但不是运营人员的一律返回“页面不存在”',
      '认证审核：按状态列出申请，逐份查看，通过或写明原因驳回（B03）',
      '后台首页列出全部栏目和各自开没开；没开放的不是链接',
      '模板管理：维护 Sector、BU、SBU 和模板版本（B04 加入）',
      '上架审核：把不该挂在 Marketplace 橱窗里的项目拿下来，拿错了再放回去（B15 加入）',
      '内容管理：把不该挂在广场上的帖子拿下来（B15 加入）'
    ],
    pages: [
      { path: '/admin', name: '后台首页', access: '运营人员' },
      { path: '/admin/verifications', name: '认证审核 · 列表', access: '运营人员' },
      { path: '/admin/verifications/:id', name: '认证审核 · 一份申请', access: '运营人员' },
      { path: '/admin/verifications/:id/approve', name: '通过（提交表单）', access: '运营人员' },
      { path: '/admin/verifications/:id/reject', name: '驳回（提交表单）', access: '运营人员' },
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
      'platform',
      'providers',
      'domain-permissions',
      'layouts',
      'design'
    ],
    files: [
      { path: 'src/features/admin/index.ts', role: '对外出口' },
      { path: 'src/features/admin/paths.ts', role: '本功能的网址，集中在一处' },
      { path: 'src/features/admin/sections.ts', role: '后台有哪几个栏目，各自开没开、由哪块积木建成' },
      { path: 'src/features/admin/routes.tsx', role: '网址：后台首页、认证审核的列表和详情、通过、驳回' },
      { path: 'src/features/admin/staff.ts', role: '认出运营人员，后台各栏目共用' },
      {
        path: 'src/features/admin/moderation.paths.ts',
        role: '上架审核与内容管理的网址，集中在一处'
      },
      {
        path: 'src/features/admin/moderation.repo.ts',
        role: '上架审核与内容管理的数据库访问：下架、恢复'
      },
      {
        path: 'src/features/admin/moderation.service.ts',
        role: '业务流程：平台只有把东西拿下来的权力，没有放上去的权力'
      },
      {
        path: 'src/features/admin/moderation.schema.ts',
        role: '下架要填的东西：只有理由一项，必填'
      },
      {
        path: 'src/features/admin/moderation.notices.ts',
        role: '上架审核与内容管理办完一件事之后显示的那句话'
      },
      {
        path: 'src/features/admin/moderation.routes.tsx',
        role: '网址：上架审核、内容管理的列表，以及下架和放回'
      },
      { path: 'src/features/admin/pages/ListingsPage.tsx', role: '上架审核 · 在募资的项目' },
      { path: 'src/features/admin/pages/ContentPage.tsx', role: '内容管理 · 广场帖子' },
      {
        path: 'src/features/admin/components/ModerationForm.tsx',
        role: '下架 / 放回的小表单，两个栏目共用'
      },
      { path: 'src/features/admin/templates.paths.ts', role: '模板管理的网址，集中在一处' },
      { path: 'src/features/admin/templates.notices.ts', role: '模板管理办完一件事之后显示的那句话' },
      {
        path: 'src/features/admin/templates.routes.tsx',
        role: '网址：模板管理的列表、详情，以及建目录、改草稿、发布、停用、丢弃'
      },
      { path: 'src/features/admin/pages/TemplateListPage.tsx', role: '模板管理首页' },
      { path: 'src/features/admin/pages/TemplateDetailPage.tsx', role: '模板管理 · 一个版本' },
      { path: 'src/features/admin/components/TemplateTree.tsx', role: '三层目录树' },
      { path: 'src/features/admin/components/DirectoryForms.tsx', role: '新建行业、业务、店型三张表单' },
      { path: 'src/features/admin/components/DraftStartForm.tsx', role: '新建模板草稿的表单' },
      {
        path: 'src/features/admin/components/DraftForms.tsx',
        role: '往草稿里加规模项、加参数、加角色三张表单'
      },
      {
        path: 'src/features/admin/components/CapitalForms.tsx',
        role: '往草稿里定债权条款、收入分成条款的两张表单'
      },
      { path: 'src/features/admin/components/TemplateActions.tsx', role: '发布、停用、丢弃草稿' },
      { path: 'src/features/admin/service.ts', role: '业务流程：后台首页和认证审核列表需要的内容' },
      { path: 'src/features/admin/notices.ts', role: '办完一件事之后页面顶部显示的那句结果' },
      { path: 'src/features/admin/pages/AdminHomePage.tsx', role: '后台首页' },
      { path: 'src/features/admin/pages/ReviewListPage.tsx', role: '认证审核 · 列表' },
      { path: 'src/features/admin/pages/ReviewDetailPage.tsx', role: '认证审核 · 一份申请的详情' },
      { path: 'src/features/admin/components/SectionList.tsx', role: '后台的栏目，一行一个' },
      { path: 'src/features/admin/components/RequestFacts.tsx', role: '一份申请的全部内容，供审核的人核对' },
      { path: 'src/features/admin/components/DecisionForms.tsx', role: '通过和驳回两张表单' }
    ],
    tests: [
      'tests/features/admin/service.test.ts',
      'tests/features/admin/routes.test.ts',
      'tests/features/admin/templates.routes.test.ts',
      'tests/features/admin/moderation.routes.test.ts'
    ],
    simulated: ['认证审核是人工点通过：演示版本里没有接入真实的认证服务']
  }),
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
