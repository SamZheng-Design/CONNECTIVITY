/**
 * 首页的业务流程。
 *
 * 负责：把首页需要的内容整理好：访问者现在该做的那一件事、协作怎样进行、平台有哪些入口以及各自开没开。
 * 不负责：页面长什么样（见 pages/ 和 components/）。
 *
 * 首页是平台的门面。项目流在积木 B05 建成；在那之前这里不放任何编出来的项目，
 * 只照实说平台是什么、现在开放了什么。入口开没开直接取自全站导航，不在这里另记一份。
 */
import { ACCESS_LEVEL_LABELS } from '../../domain/permissions/levels'
import { ACCOUNT_PATHS, LOGIN_ENTRY, SITE_NAVIGATION, VERIFY_ENTRY } from '../../layouts/navigation'
import type { SiteSection } from '../../layouts/navigation'
import { SUBJECT_KIND_LABELS } from '../../platform/viewer'
import type { Viewer } from '../../platform/viewer'

/** 首页顶部的那一个主要动作。没登录是去登录；登录之后是去账户页，当前身份还没实名时另给一个去认证的入口。 */
export type HomeAction =
  | { kind: 'sign_in'; href: string }
  | {
      kind: 'account'
      href: string
      /** 现在代表的身份的名称。 */
      actingName: string
      /** 现在代表的身份的种类：个人或企业。 */
      actingKind: string
      /** 现在代表的身份的认证级别的名称。 */
      actingLevel: string
      /** 去办认证的网址。当前身份已经实名、或者认证入口还没开放时为 null。 */
      verifyHref: string | null
    }

/** 协作过程里的一步。 */
export type HomeStep = {
  /** 从 1 开始。 */
  number: number
  title: string
  text: string
}

/** 平台的一个入口。 */
export type HomeEntry = {
  key: string
  label: string
  /** 这个入口里有什么。 */
  description: string
  href: string
  /** 是否已经开放。没开放的入口在页面上不是链接。 */
  available: boolean
}

/**
 * 首页「广场最新供需」里的一条帖子。
 *
 * 为什么首页要有这一块：项目流列的是**已经成形的项目**。可是一个刚来的人
 * 多半还没有项目——他有的是一块场地、一笔钱、一门手艺。
 * 项目流对他来说是别人的事；这一块才是他能插进来的地方。
 */
export type HomePost = {
  id: string
  kind: string
  kindLabel: string
  title: string
  authorName: string
  /** 是不是演示帖子。 */
  demo: boolean
  href: string
  /** 关联到了哪个项目的哪个角色。没关联时是 null。 */
  roleHint: string | null
}

/** 首页「最近分账」里的一行。 */
export type HomeSettlement = {
  projectId: string
  projectName: string
  periodLabel: string
  totalCents: number
  parties: number
  /** 是不是演示项目的分账。 */
  demo: boolean
  href: string
}

export type HomeView = {
  action: HomeAction
  steps: HomeStep[]
  entries: HomeEntry[]
  /** 已经开放的入口数。 */
  openCount: number
}

/** 项目流在首页上的锚点。“项目”这个入口指向它，而不是再指回首页自己。 */
export const PROJECT_FEED_ANCHOR = 'projects'

/** 协作怎样进行。内容来自 docs/PRE-SETTING.md 第 1 节的产品定义，不涉及任何具体项目。 */
const STEPS: Omit<HomeStep, 'number'>[] = [
  {
    title: '发起',
    text: '发起方从生意库里选一个经营模型，建立项目，列出这门生意需要哪些角色。发起方只是其中一个职能角色。'
  },
  {
    title: '组局',
    text: '参与方承担角色，贡献资金、人力、时间、渠道或专业技能。条款定在角色上；一个人承担多个角色时，每个角色分别计算。'
  },
  {
    title: '确认与签约',
    text: '成员共享项目信息，磋商各自的条款。条件谈定后，各方在平台上按标准合约签约。'
  },
  {
    title: '到位与分账',
    text: '签约后设立虚拟 SPV 和项目账户。钱按合约进出，按期把固定报酬、债权回报、收入分成和股权分配分给各方。'
  }
]

/** 主导航每个栏目里有什么。每新增一个栏目，这里必须跟着加一条，否则类型检查不过。 */
const SECTION_DESCRIPTIONS: Record<SiteSection, string> = {
  projects: '公开项目的卡片流，每张卡片一个主数字，可以按行业和阶段筛选。',
  library: '经营模型的模板库，按行业、业务、细分业务逐层展开，可以从模板发起项目。',
  marketplace: '正在募资的项目，可以并排比较各方的账。',
  'track-record': '平台的累计数据、已完成的项目和每一期的分账记录。',
  plaza: '供需帖和平台动态：找角色、找项目。',
  about: 'DeepConnect 是什么、怎样运作。'
}

/** 首页上这两块各列几条。多了就把首页撑成列表页——它们是引子，不是目录。 */
export const HOME_PLAZA_LIMIT = 4
export const HOME_SETTLEMENT_LIMIT = 4

/**
 * 把广场的帖子挑出首页要的那几条。
 *
 * **只留还开着的。** 关掉的（发帖人自己不找了）和被平台拿下来的，
 * 都不该出现在首页——首页不能把人引到一条已经没人管的线索上。
 *
 * 帖子的完整形状在广场那边（PostView），这里只取首页显示得下的几项。
 */
export function toHomePosts(
  posts: {
    id: string
    kind: string
    title: string
    subjectName: string
    demo: boolean
    status: string
    link: { projectName: string; roleName: string | null } | null
  }[],
  limit: number
): HomePost[] {
  return posts
    .filter((post) => post.status === 'open')
    .slice(0, limit)
    .map((post) => ({
      id: post.id,
      kind: post.kind,
      kindLabel: POST_KIND_TEXT[post.kind] ?? post.kind,
      title: post.title,
      authorName: post.subjectName,
      demo: post.demo,
      href: `/plaza/${post.id}`,
      // 关联了角色才显示这一行：那是广场存在的理由，
      // 「我这个场地可以去承担那个项目的房东角色」。
      roleHint:
        post.link === null || post.link.roleName === null
          ? null
          : `${post.link.projectName} · ${post.link.roleName}`
    }))
}

/** 帖子类型的说法。和广场那边是同一套词。 */
const POST_KIND_TEXT: Record<string, string> = {
  supply: '我有',
  demand: '我要',
  update: '动态'
}

/**
 * 首页需要的全部数据。
 * @param viewer 当前登录的访问者；没登录时为 null
 */
export function getHome(viewer: Viewer | null): HomeView {
  const action: HomeAction =
    viewer === null
      ? { kind: 'sign_in', href: LOGIN_ENTRY.href }
      : {
          kind: 'account',
          href: ACCOUNT_PATHS.account,
          actingName: viewer.acting.name,
          actingKind: SUBJECT_KIND_LABELS[viewer.acting.kind],
          actingLevel: ACCESS_LEVEL_LABELS[viewer.acting.level],
          verifyHref:
            VERIFY_ENTRY.available && viewer.acting.level === 'registered' ? VERIFY_ENTRY.href : null
        }

  const entries: HomeEntry[] = [
    {
      key: LOGIN_ENTRY.key,
      label: '登录与注册',
      description: '手机号加验证码。第一次登录的手机号自动注册，不需要另外填资料。',
      href: LOGIN_ENTRY.href,
      available: LOGIN_ENTRY.available
    },
    {
      key: 'account',
      label: '账户与身份',
      description: '查看和切换“我现在代表谁”：自己，或者所代表的企业。添加企业、修改称呼。需要登录。',
      href: ACCOUNT_PATHS.account,
      // 账户页与登录是同一块积木建成的，开没开跟着登录入口走。
      available: LOGIN_ENTRY.available
    },
    {
      key: VERIFY_ENTRY.key,
      label: VERIFY_ENTRY.label,
      description: '个人实名和企业认证。通过之后才能发起项目、确认方案、认购。需要登录。',
      href: VERIFY_ENTRY.href,
      available: VERIFY_ENTRY.available
    },
    ...SITE_NAVIGATION.map((entry) => ({
      key: entry.key,
      label: entry.label,
      description: SECTION_DESCRIPTIONS[entry.key],
      href: entry.key === 'projects' ? `#${PROJECT_FEED_ANCHOR}` : entry.href,
      available: entry.available
    }))
  ]

  return {
    action,
    steps: STEPS.map((step, index) => ({ ...step, number: index + 1 })),
    entries,
    openCount: entries.filter((entry) => entry.available).length
  }
}
