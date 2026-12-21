/**
 * 工程图登记表：账户层的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const ACCOUNT_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'auth',
    systemId: 'account',
    name: '账户与登录',
    summary: '注册、登录、会话，以及“我现在代表谁”。',
    bricks: ['B02', 'B03'],
    status: 'built',
    directory: 'src/features/auth',
    responsibilities: [
      '手机号加验证码登录，新号码自动注册：新建账户和它的个人身份',
      '验证码和登录凭证只以摘要的形式进数据库；验证码十分钟有效、最多试五次、同一时间只有最新的一个有效',
      '核对验证码、建账户、建个人身份、建会话在同一批里提交：验证码不对，后面几步都不会写入',
      '区分账户（登录的人）和主体（签约收款的个人或企业）',
      '添加企业：新建企业主体，添加的人成为它的管理员',
      '身份切换：以个人身份，或以所代表的企业身份操作；只能切换到自己有权代表的主体',
      '“回到原处”：被带去登录后回到原来那一页；只接受站内路径',
      '账户与身份页；每一次写入都记一条操作记录',
      '认出访问者是不是运营人员：名单按手机号登记，站点上没有页面可以改（B03）',
      '个人身份实名之后，称呼以认证的姓名为准，不能自己改（B03）',
      '企业的代表名单；授权和撤销经办人：只有管理员能做，企业要先认证，被授权的人要先实名（B03，页面在认证功能里）'
    ],
    pages: [
      { path: '/login', name: '登录与注册 · 填手机号', access: '所有人' },
      { path: '/login/code', name: '登录与注册 · 填验证码', access: '所有人' },
      { path: '/me/account', name: '账户与身份', access: '已登录' },
      { path: '/logout', name: '退出登录（提交表单）', access: '所有人' },
      { path: '/identity', name: '切换身份（提交表单）', access: '已登录' },
      { path: '/me/account/companies', name: '添加企业（提交表单）', access: '已登录' },
      { path: '/me/account/name', name: '改称呼（提交表单）', access: '已登录' }
    ],
    dataObjects: ['账户', '会话', '主体', '代表关系'],
    dependsOn: ['platform', 'providers', 'domain-permissions', 'layouts', 'design'],
    files: [
      { path: 'src/features/auth/index.ts', role: '对外出口' },
      { path: 'src/features/auth/paths.ts', role: '本功能的网址，集中在一处' },
      {
        path: 'src/features/auth/routes.tsx',
        role: '网址：登录两步、退出、切换身份、账户页、添加企业、改称呼'
      },
      { path: 'src/features/auth/schema.ts', role: '入参结构：手机号、验证码、名称；验证码和会话的几个限度' },
      {
        path: 'src/features/auth/service.ts',
        role: '业务流程 · 登录与会话：发验证码、核对并登录、认出访问者、切换身份、退出'
      },
      { path: 'src/features/auth/subjects.service.ts', role: '业务流程 · 主体与代表关系：添加企业、改称呼' },
      { path: 'src/features/auth/repo.ts', role: '数据库访问 · 登录验证码、账户、会话' },
      { path: 'src/features/auth/subjects.repo.ts', role: '数据库访问 · 主体、代表关系' },
      {
        path: 'src/features/auth/session.ts',
        role: '登录凭证的 Cookie；每个请求开始时认出访问者；带去登录并记下原处'
      },
      { path: 'src/features/auth/notices.ts', role: '办完一件事、跳转之后，页面顶部显示的那句结果' },
      { path: 'src/features/auth/pages/LoginPage.tsx', role: '登录第一步：填手机号' },
      { path: 'src/features/auth/pages/LoginCodePage.tsx', role: '登录第二步：填验证码' },
      { path: 'src/features/auth/pages/AccountPage.tsx', role: '账户与身份页' },
      { path: 'src/features/auth/components/AuthPanel.tsx', role: '登录两步共用的版面' },
      { path: 'src/features/auth/components/IdentityList.tsx', role: '可以代表的全部身份，以及切换按钮' },
      { path: 'src/features/auth/components/AddCompanyForm.tsx', role: '添加企业的表单' },
      { path: 'src/features/auth/components/RenameForm.tsx', role: '改称呼的表单' },
      { path: 'migrations/0002_accounts.sql', role: '迁移：账户、主体、代表关系、登录验证码、会话五张表' },
      { path: 'migrations/0004_staff.sql', role: '迁移：运营人员名单' }
    ],
    tests: [
      'tests/features/auth/schema.test.ts',
      'tests/features/auth/service.test.ts',
      'tests/features/auth/subjects.test.ts',
      'tests/features/auth/routes.test.ts',
      'tests/features/auth/account-routes.test.ts',
      'tests/features/auth/staff.test.ts',
      'tests/features/auth/operators.test.ts'
    ],
    simulated: ['短信验证码不真实发送，直接显示在登录第二步的页面上，并用“示意”标出']
  }),
  defineModule({
    id: 'verification',
    systemId: 'account',
    name: '认证',
    summary: '个人实名、企业认证、经办人授权，以及申请的审核。',
    bricks: ['B03', 'B09', 'B11'],
    status: 'built',
    directory: 'src/features/verification',
    responsibilities: [
      '认证按身份办：个人办实名，每家企业各办各的企业认证；企业认证只能由管理员提交，而且他本人要先实名',
      '提交个人实名、企业认证：核对号码的格式和校验位；同一个身份同一时间只有一份待审核的申请；一天最多提交五次',
      '证件号码的原文不进数据库：个人的只存打了码的写法和摘要，摘要用来发现同一个证件被用了两次',
      '审核：通过或驳回。通过时“改申请的状态、把身份升为已实名、写操作记录”在同一批里提交',
      '自己提交的申请不能自己审；同一个证件只能认证一个身份；一份申请只能被审一次',
      '认证页：当前身份的级别、办理入口、三个级别各自能做什么；企业的代表名单和经办人授权',
      '提交时记下原本在哪一页；通过之后认证页给出“回到之前那一页”',
      '开户：已实名的身份在认证页上办理，升为“已开户”；企业只能由管理员办。现在是模拟的，点一下即视为办完',
      '只有电子签和支付两家服务都是模拟实现时才允许点一下就办完；接入真实服务之后这个入口自己关上',
      '签约、出资、收款被门槛拦下时带到这里，办完回到原来那一页'
    ],
    pages: [
      { path: '/verify', name: '认证', access: '已登录' },
      { path: '/verify/person', name: '提交个人实名（提交表单）', access: '已登录' },
      { path: '/verify/company', name: '提交企业认证（提交表单）', access: '企业的管理员' },
      { path: '/verify/operators', name: '授权经办人（提交表单）', access: '企业的管理员' },
      { path: '/verify/operators/revoke', name: '撤销经办人（提交表单）', access: '企业的管理员' },
      { path: '/verify/onboard', name: '办理开户（提交表单）', access: '已实名；企业的管理员' }
    ],
    dataObjects: ['认证申请'],
    dependsOn: ['auth', 'platform', 'providers', 'domain-permissions', 'layouts', 'design'],
    files: [
      { path: 'src/features/verification/index.ts', role: '对外出口' },
      { path: 'src/features/verification/paths.ts', role: '本功能的网址，集中在一处' },
      {
        path: 'src/features/verification/routes.tsx',
        role: '网址：认证页、提交个人实名和企业认证、授权和撤销经办人'
      },
      {
        path: 'src/features/verification/schema.ts',
        role: '入参结构：姓名、身份证号码、统一社会信用代码（含校验位）、审核意见；证件号码打码'
      },
      { path: 'src/features/verification/labels.ts', role: '申请的种类、状态、核验结论的取值和中文名称' },
      {
        path: 'src/features/verification/samples.ts',
        role: '示例号码：格式和校验位都对、随手编出来的，演示用'
      },
      { path: 'src/features/verification/notices.ts', role: '办完一件事之后页面顶部显示的那句结果' },
      {
        path: 'src/features/verification/service.ts',
        role: '业务流程 · 申请人这一侧：认证状态、能不能提交、提交个人实名和企业认证'
      },
      {
        path: 'src/features/verification/review.service.ts',
        role: '业务流程 · 审核这一侧：列出申请、通过、驳回'
      },
      {
        path: 'src/features/verification/onboard.service.ts',
        role: '业务流程 · 开户：能不能办、不能的原因、办理。现在是模拟的'
      },
      { path: 'src/features/verification/repo.ts', role: '数据库访问 · 认证申请' },
      { path: 'src/features/verification/pages/VerifyPage.tsx', role: '认证页' },
      { path: 'src/features/verification/components/PersonForm.tsx', role: '个人实名的表单' },
      { path: 'src/features/verification/components/CompanyForm.tsx', role: '企业认证的表单' },
      { path: 'src/features/verification/components/SampleNumbers.tsx', role: '示例号码，整块标“示意”' },
      { path: 'src/features/verification/components/RequestCard.tsx', role: '一份申请的内容和状态' },
      { path: 'src/features/verification/components/LevelGuide.tsx', role: '三个级别各自的条件和能做的事' },
      {
        path: 'src/features/verification/components/OnboardPanel.tsx',
        role: '开户那一块：可以办时给按钮，整块标“示意”；不能办时说清原因'
      },
      {
        path: 'src/features/verification/components/OperatorsPanel.tsx',
        role: '企业的代表名单，授权和撤销经办人'
      },
      { path: 'migrations/0003_verification.sql', role: '迁移：认证申请表' },
      { path: 'migrations/0005_verification_return_to.sql', role: '迁移：认证申请多记一项“提交之前在哪一页”' }
    ],
    tests: [
      'tests/features/verification/schema.test.ts',
      'tests/features/verification/service.test.ts',
      'tests/features/verification/review.test.ts',
      'tests/features/verification/routes.test.ts',
      'tests/features/verification/onboard.test.ts'
    ],
    simulated: [
      '开户是模拟的：不联系电子签服务商，也不联系支付机构，点一下即视为办完',
      '不接真实的实名和企业认证服务：资料不送到任何认证机构，一律由运营人员在后台人工审核',
      '认证页上给出示例号码，供看演示的人使用，不必填真实的证件号码'
    ]
  }),
  defineModule({
    id: 'me',
    systemId: 'account',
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
    systemId: 'account',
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
  })
]
