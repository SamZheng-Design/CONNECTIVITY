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
    bricks: ['B02'],
    status: 'planned',
    directory: 'src/features/auth',
    responsibilities: [
      '手机号加验证码登录，新号码自动注册',
      '维护登录会话',
      '区分账户（登录的人）和主体（签约收款的个人或企业）',
      '身份切换：以个人身份，或以所代表的企业身份操作',
      '“回到原处”：被带去登录后，回到原来那一页、原来那个动作'
    ],
    pages: [{ path: '/login', name: '登录与注册', access: '所有人' }],
    dataObjects: ['账户', '会话', '主体', '代表关系'],
    dependsOn: ['platform', 'providers', 'layouts', 'design'],
    simulated: ['短信验证码不真实发送，直接显示在页面上']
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
      '我的权益：每个项目每个角色的应得与已得（B12 加入）',
      '账户与认证状态'
    ],
    pages: [
      { path: '/me', name: '个人主页', access: '已登录' },
      { path: '/me/holdings', name: '我的权益', access: '已登录' },
      { path: '/me/account', name: '账户与认证', access: '已登录' }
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
