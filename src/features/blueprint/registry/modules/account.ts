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
    status: 'building',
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
      '个人身份实名之后，称呼以认证的姓名为准，不能自己改（B03）'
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
      'tests/features/auth/staff.test.ts'
    ],
    simulated: ['短信验证码不真实发送，直接显示在登录第二步的页面上，并用“示意”标出']
  }),
  defineModule({
    id: 'verification',
    systemId: 'account',
    name: '认证',
    summary: '个人实名、企业认证、经办人授权，以及认证级别的门槛。',
    bricks: ['B03'],
    status: 'planned',
    directory: 'src/features/verification',
    responsibilities: [
      '提交个人实名、企业认证、经办人授权的资料',
      '维护每个主体的认证级别：已注册、已实名、已开户',
      '在需要更高级别的动作前拦下，带去认证，通过后回到原处'
    ],
    pages: [{ path: '/verify', name: '认证', access: '已登录' }],
    dataObjects: ['认证申请'],
    dependsOn: ['auth', 'providers', 'domain-permissions', 'layouts', 'design'],
    simulated: ['不接真实的实名和企业认证服务，由运营后台人工点击通过']
  }),
  defineModule({
    id: 'me',
    systemId: 'account',
    name: '个人主页',
    summary: '一个人在平台上的全部事务：待办、项目看板、权益。',
    bricks: ['B05', 'B12'],
    status: 'planned',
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
    dependsOn: ['auth', 'verification', 'projects', 'settlement', 'layouts', 'design']
  }),
  defineModule({
    id: 'notifications',
    systemId: 'account',
    name: '通知',
    summary: '把需要某个人处理的事送到他面前。',
    bricks: ['B14'],
    status: 'planned',
    directory: 'src/features/notifications',
    responsibilities: ['其他模块在关键节点生成通知', '每条通知指向具体的页面和动作', '消息页与未读数'],
    pages: [{ path: '/me/messages', name: '消息', access: '已登录' }],
    dataObjects: ['通知'],
    dependsOn: ['auth', 'layouts', 'design']
  })
]
