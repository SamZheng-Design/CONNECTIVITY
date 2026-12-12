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
    bricks: ['B00', 'B02'],
    status: 'building',
    directory: 'src/platform',
    responsibilities: [
      '给每个请求分配编号，写进响应头和错误信息',
      '把所有错误收拢成统一的页面或数据',
      '多条数据库写入“要么全成、要么全不成”的唯一入口',
      '登录会话与操作记录（B02 加入）'
    ],
    dataObjects: ['操作记录'],
    rules: ['R8'],
    files: [
      { path: 'src/platform/env.ts', role: '运行环境的类型：数据库等绑定、每次请求携带的变量' },
      { path: 'src/platform/errors.ts', role: '统一的错误代码、状态码和返回结构' },
      { path: 'src/platform/http.ts', role: '请求编号；把所有错误收拢成统一输出' },
      { path: 'src/platform/database.ts', role: '多条写入整体提交的唯一入口' },
      { path: 'src/platform/build.ts', role: '本次构建的编号' }
    ],
    tests: ['tests/platform/errors.test.ts', 'tests/platform/http.test.ts', 'tests/platform/database.test.ts']
  }),
  defineModule({
    id: 'providers',
    systemId: 'foundation',
    name: '外部服务接口',
    summary: '短信、实名、电子签、支付、模型五类外部服务的统一接口，各配一个模拟实现。',
    bricks: ['B02', 'B03', 'B06', 'B09', 'B11'],
    status: 'planned',
    directory: 'src/providers',
    responsibilities: [
      '为每类外部服务定义一个接口',
      '现阶段各配一个模拟实现',
      '以后接入真实服务时只新增实现并切换配置，业务代码不动'
    ],
    rules: ['R11'],
    dependsOn: ['platform'],
    simulated: ['五类服务现阶段全部是模拟实现']
  }),
  defineModule({
    id: 'design',
    systemId: 'foundation',
    name: '设计变量与通用组件',
    summary: '全站的颜色、字体只在这里定义；按钮、标签、表格等通用组件也在这里。',
    bricks: ['B00', 'B01'],
    status: 'building',
    directory: 'src/design',
    responsibilities: [
      '设计变量：现阶段只有黑白灰，按用途命名，换肤只改一个文件',
      '全站样式入口',
      '通用组件：按钮、输入框、标签、表格、金额、“示意”标签（B01 加入）'
    ],
    files: [
      { path: 'src/design/tokens.css', role: '设计变量：颜色、字体' },
      { path: 'src/design/app.css', role: '全站样式入口，构建时生成样式文件' }
    ]
  }),
  defineModule({
    id: 'layouts',
    systemId: 'foundation',
    name: '页面外壳',
    summary: '每个页面共用的外层结构。',
    bricks: ['B00', 'B01'],
    status: 'building',
    directory: 'src/layouts',
    responsibilities: [
      '整页的 HTML 外壳：标题、样式和脚本的引入',
      '统一的错误页',
      '页头、页脚、导航（B01 加入）'
    ],
    dependsOn: ['design'],
    files: [
      { path: 'src/layouts/Document.tsx', role: '整页的 HTML 外壳' },
      { path: 'src/layouts/ErrorPage.tsx', role: '统一的错误页' },
      { path: 'src/layouts/assets.ts', role: '给静态资源网址加上构建编号' }
    ],
    tests: ['tests/layouts/layouts.test.ts']
  })
]
