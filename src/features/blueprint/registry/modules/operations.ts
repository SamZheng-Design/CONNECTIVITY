/**
 * 工程图登记表：运营后台的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const OPERATIONS_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'admin',
    systemId: 'operations',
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
    id: 'seed',
    systemId: 'operations',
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
