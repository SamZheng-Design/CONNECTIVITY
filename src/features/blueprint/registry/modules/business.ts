/**
 * 工程图登记表：商业的模块。
 */
import { defineModule } from '../define'
import type { ModuleDefinition } from '../types'

export const BUSINESS_MODULES: ModuleDefinition[] = [
  defineModule({
    id: 'library',
    systemId: 'business',
    name: '生意库',
    summary: 'Sector、BU、SBU 三层目录，以及每个 SBU 的模板版本。',
    bricks: ['B04'],
    status: 'built',
    directory: 'src/features/library',
    responsibilities: [
      '按 Sector → BU → SBU 逐层浏览',
      '展示 SBU 的模型摘要、默认角色，以及用它发起的项目',
      '向发起向导提供已认证的模板版本',
      '模板版本只增不改：改动产生新版本，旧项目仍引用旧版本',
      '模板带三类投资权益：默认角色的一份带什么，债权和收入分成各一组条款；套用时原样抄进项目'
    ],
    pages: [
      { path: '/library', name: '生意库', access: '所有人' },
      { path: '/library/:sector', name: 'Sector 页', access: '所有人' },
      { path: '/library/:sector/:bu', name: 'BU 页', access: '所有人' },
      { path: '/library/sbu/:sbuId', name: 'SBU 页', access: '所有人看摘要' }
    ],
    dataObjects: ['Sector', 'BU', 'SBU', '模板版本'],
    rules: ['R1', 'R7', 'R10'],
    dependsOn: ['platform', 'layouts', 'design'],
    files: [
      { path: 'src/features/library/index.ts', role: '对外出口' },
      { path: 'src/features/library/paths.ts', role: '本功能的网址，集中在一处' },
      { path: 'src/features/library/labels.ts', role: '模板状态、参数来源、角色类别与收益形式的叫法和形状' },
      {
        path: 'src/features/library/schema.ts',
        role: '入参结构：名称、网址片段、说明、条款、金额、顺序；投资权益的份数、利率、期数（模板和项目共用）'
      },
      { path: 'src/features/library/repo.ts', role: '八张表的读写语句' },
      { path: 'src/features/library/service.ts', role: '前台四个页面的业务流程' },
      {
        path: 'src/features/library/admin.service.ts',
        role: '维护生意库的业务流程：建目录、建草稿、定两组投资权益条款、发布、停用、丢弃'
      },
      { path: 'src/features/library/routes.tsx', role: '网址：生意库首页、行业页、业务页、店型页' },
      { path: 'src/features/library/pages/LibraryHomePage.tsx', role: '生意库首页' },
      { path: 'src/features/library/pages/SectorPage.tsx', role: '行业页' },
      { path: 'src/features/library/pages/BusinessUnitPage.tsx', role: '业务页' },
      { path: 'src/features/library/pages/SbuPage.tsx', role: '店型页：模型摘要、默认角色、版本记录' },
      { path: 'src/features/library/components/DirectoryList.tsx', role: '目录列表，前三层共用' },
      { path: 'src/features/library/components/ParameterTable.tsx', role: '建议经营账参数的表格' },
      { path: 'src/features/library/components/RoleTable.tsx', role: '默认角色的表格' },
      {
        path: 'src/features/library/components/QuantityList.tsx',
        role: '规模项的列表：这一版用什么描述规模'
      },
      {
        path: 'src/features/library/components/RoleDefault.tsx',
        role: '模板给一个角色的默认数；没给时写“由发起方定”'
      },
      {
        path: 'src/features/library/components/CapitalSummary.tsx',
        role: '一版模板的债权条款、收入分成条款，以及没定全的地方；前台和后台共用'
      },
      { path: 'src/features/library/components/VersionHistory.tsx', role: '版本记录' }
    ],
    tests: [
      'tests/features/library/repo.test.ts',
      'tests/features/library/service.test.ts',
      'tests/features/library/routes.test.ts'
    ],
    simulated: []
  }),
  defineModule({
    id: 'model',
    systemId: 'business',
    name: '经营账',
    summary: '这门生意本身赚不赚钱。全体成员看同一份，可以各自试算。',
    bricks: ['B06'],
    status: 'built',
    directory: 'src/features/model',
    responsibilities: [
      '项目自己的量、参数、角色：apply 一个模板是把那一版抄一份进来，抄完两边各走各的',
      '量由数据定义：网球的项目建网球的量，演唱会的项目建演唱会的量',
      '每条参数标明来源，以及与抄来那一版的差异（沿用／已修改／新增）',
      '先算经营账、再算参与账，参与账引用一个确定的经营账版本（R4）',
      '试算：改一个量，跟着它变的收入和成本一起动',
      '记下三类投资权益：角色的一份带什么（借款、几份收入分成、几股），项目的债权条款和收入分成条款各一组；这一页的试算和每一期的结算照的是同一段算法；权益没填齐时分配段不硬算，说清差什么',
      '由上传的资料生成参数草稿，经发起方确认后生效（还没做）'
    ],
    pages: [{ path: '/p/:projectId/model', name: '项目页 · 生意', access: '成员' }],
    dataObjects: ['经营账草稿'],
    rules: ['R4', 'R9', 'R10', 'R11'],
    dependsOn: ['projects', 'library', 'domain-model', 'domain-terms'],
    files: [
      { path: 'src/features/model/index.ts', role: '对外出口' },
      { path: 'src/features/model/repo.ts', role: '量、参数、角色、投资权益条款四张表的读写语句' },
      {
        path: 'src/features/model/service.ts',
        role: 'apply 即复制；维护量与参数；把两本账算好交给页面'
      },
      { path: 'src/features/model/notices.ts', role: '办完一件事之后显示的那句话' },
      { path: 'src/features/model/routes.tsx', role: '项目页 · 生意的网址' },
      { path: 'src/features/model/schema.ts', role: '自己从零搭时填的那几样东西合不合规' },
      {
        path: 'src/features/model/components/BuildForms.tsx',
        role: '自己从零搭的三张表单：先量、再参数、最后角色'
      },
      {
        path: 'src/features/model/pages/ProjectModelPage.tsx',
        role: '空项目给两个口子；填过之后两本账分开摆'
      },
      { path: 'src/features/model/components/QuantityPanel.tsx', role: '规模：这个项目用什么描述自己' },
      { path: 'src/features/model/components/ParameterList.tsx', role: '经营账的参数，带出处和待补' },
      { path: 'src/features/model/components/RoleList.tsx', role: '角色与条款，按结算的两段分开' },
      {
        path: 'src/features/model/components/CapitalPanel.tsx',
        role: '三类投资权益：两组条款、每个角色的一份带什么、结构还差什么'
      }
    ],
    tests: ['tests/features/model/service.test.ts', 'tests/features/model/routes.test.ts'],
    simulated: ['“资料转参数”先用预置结果，模型密钥恢复后改为真实调用']
  })
]
