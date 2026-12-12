/**
 * 工程图登记表：公共层的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const PUBLIC_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'home',
    systemId: 'public',
    name: '首页',
    summary: '平台的门面：一进来就是项目流。',
    bricks: ['B05'],
    status: 'planned',
    directory: 'src/features/home',
    responsibilities: [
      '展示公开项目的卡片流，每张卡一个主数字（成局进度）',
      '按 Sector 和项目阶段筛选',
      '展示广场最新供需和最近分账记录的摘要'
    ],
    pages: [{ path: '/', name: '首页', access: '所有人' }],
    rules: ['R12'],
    dependsOn: ['projects', 'library', 'plaza', 'reputation', 'layouts', 'design']
  }),
  defineModule({
    id: 'library',
    systemId: 'public',
    name: '生意库',
    summary: 'Sector、BU、SBU 三层目录，以及每个 SBU 的模板版本。',
    bricks: ['B04'],
    status: 'planned',
    directory: 'src/features/library',
    responsibilities: [
      '按 Sector → BU → SBU 逐层浏览',
      '展示 SBU 的模型摘要、默认角色，以及用它发起的项目',
      '向发起向导提供已认证的模板版本',
      '模板版本只增不改：改动产生新版本，旧项目仍引用旧版本'
    ],
    pages: [
      { path: '/library', name: '生意库', access: '所有人' },
      { path: '/library/:sector', name: 'Sector 页', access: '所有人' },
      { path: '/library/:sector/:bu', name: 'BU 页', access: '所有人' },
      { path: '/library/sbu/:sbuId', name: 'SBU 页', access: '所有人看摘要' }
    ],
    dataObjects: ['Sector', 'BU', 'SBU', '模板版本'],
    dependsOn: ['platform', 'layouts', 'design']
  }),
  defineModule({
    id: 'plaza',
    systemId: 'public',
    name: '广场',
    summary: '供需发布和平台动态。供需帖可以关联到某个项目的某个角色。',
    bricks: ['B14'],
    status: 'planned',
    directory: 'src/features/plaza',
    responsibilities: [
      '发布和浏览供给帖、需求帖、平台动态',
      '把帖子关联到项目角色，作为该角色的候选来源',
      '评论'
    ],
    pages: [
      { path: '/plaza', name: '广场', access: '浏览公开，发帖需注册' },
      { path: '/plaza/:postId', name: '帖子页', access: '所有人' }
    ],
    dataObjects: ['广场帖子'],
    dependsOn: ['auth', 'projects', 'roles', 'layouts', 'design']
  }),
  defineModule({
    id: 'about',
    systemId: 'public',
    name: '关于',
    summary: 'DeepConnect 的介绍页。',
    bricks: ['B15'],
    status: 'planned',
    directory: 'src/features/about',
    responsibilities: ['介绍 DeepConnect 是什么、怎么运转、坚持什么'],
    pages: [{ path: '/about', name: '关于', access: '所有人' }],
    dependsOn: ['layouts', 'design']
  })
]
