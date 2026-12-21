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
    id: 'library',
    systemId: 'public',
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
    id: 'plaza',
    systemId: 'public',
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
    systemId: 'public',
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
  })
]
