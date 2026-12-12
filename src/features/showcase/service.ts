/**
 * 组件陈列功能的业务流程。
 *
 * 负责：把目录和样品数据整理成页面需要的样子。
 * 不负责：页面长什么样（见 pages/ 和 components/）。
 *
 * 这里的样品数据全部是为了展示组件而编的，不代表任何真实的项目、角色或金额。
 * 页面上用“示意”标出。基座阶段（B00 到 B15）不放任何具体项目，样板项目在 B16 才接入。
 */
import type { MarkShape } from '../../design/ui/Mark'
import { LOGIN_ENTRY, SITE_NAVIGATION } from '../../layouts/navigation'
import type { Viewer } from '../../platform/viewer'
import { CATALOG, COLOR_GROUPS, COLOR_TOKENS } from './catalog'
import type { CatalogSection, ColorToken, ShowcaseSectionId } from './catalog'

/** 一个分区，带上它在页面上的序号。 */
export type ShowcaseSectionView = CatalogSection & {
  /** 从 1 开始。 */
  number: number
}

/** 表格样品里的一行：一个角色在一期里应得和已付的金额。 */
export type AllocationSample = {
  role: string
  /** 收益形式。 */
  form: string
  statusShape: MarkShape
  statusText: string
  /** 应得，单位是分。 */
  dueCents: number
  /** 已付，单位是分。 */
  paidCents: number
  /** 差额 = 已付 − 应得，单位是分。 */
  differenceCents: number
}

/** 表格样品的合计行。 */
export type AllocationTotals = {
  dueCents: number
  paidCents: number
  differenceCents: number
}

/** 页签样品里的一项。 */
export type TabSample = {
  key: string
  label: string
  href: string
  count?: number
  active: boolean
}

/** 平台导航的一个入口，以及它现在是否开放。 */
export type NavigationStatus = {
  label: string
  href: string
  available: boolean
  /** 由哪块积木建成。 */
  brick: string
}

/** 一组颜色变量。 */
export type ColorGroupView = {
  name: string
  tokens: ColorToken[]
}

export type ShowcaseView = {
  /** 全部分区，按页面上的顺序。 */
  sections: ShowcaseSectionView[]
  /** 同样的分区，按编号取用。 */
  sectionById: Record<ShowcaseSectionId, ShowcaseSectionView>
  /** 陈列的源文件总数。 */
  fileCount: number
  colorGroups: ColorGroupView[]
  /** 页签样品里当前选中的那一项的名称。 */
  activeTabLabel: string
  allocations: AllocationSample[]
  allocationTotals: AllocationTotals
  tabs: TabSample[]
  navigation: NavigationStatus[]
  /** 身份菜单样品用的访问者。 */
  sampleViewer: Viewer
  /** 时间格式样品：存储格式的时间。 */
  timeSamples: string[]
}

/** 身份菜单样品用的访问者：一个个人身份，代表两家企业。名字一眼能看出是样品。 */
const SAMPLE_VIEWER: Viewer = {
  accountId: 'sample-account',
  sessionId: 'sample-session',
  phoneMasked: '138****0000',
  sessionExpiresAt: '2027-01-11T13:30:00.000Z',
  staff: false,
  acting: {
    id: 'sample-company-a',
    kind: 'company',
    name: '样品企业甲',
    level: 'registered',
    scope: 'admin'
  },
  subjects: [
    { id: 'sample-person', kind: 'person', name: '样品用户', level: 'registered', scope: 'owner' },
    { id: 'sample-company-a', kind: 'company', name: '样品企业甲', level: 'registered', scope: 'admin' },
    { id: 'sample-company-b', kind: 'company', name: '样品企业乙', level: 'registered', scope: 'operator' }
  ]
}

/** 时间格式样品：一个普通时刻；一个换算成北京时间后跨到第二天、同时跨年的时刻。 */
const TIME_SAMPLES = ['2026-12-12T13:30:00.000Z', '2026-12-31T16:05:00.000Z']

/** 表格样品的原始数据。差额和合计由下面的函数算出，不手写。 */
const ALLOCATION_SOURCE: Omit<AllocationSample, 'differenceCents'>[] = [
  {
    role: '角色甲',
    form: '固定报酬',
    statusShape: 'solid',
    statusText: '已付清',
    dueCents: 1_200_000,
    paidCents: 1_200_000
  },
  {
    role: '角色乙',
    form: '债权（约定回报）',
    statusShape: 'solid',
    statusText: '已付清',
    dueCents: 2_666_667,
    paidCents: 2_666_667
  },
  {
    role: '角色丙',
    form: '收入分成',
    statusShape: 'half',
    statusText: '部分支付',
    dueCents: 4_583_350,
    paidCents: 3_000_000
  },
  {
    role: '角色丁',
    form: '股权（剩余分配）',
    statusShape: 'hollow',
    statusText: '待支付',
    dueCents: 9_876_543,
    paidCents: 0
  }
]

/** 页签样品。与项目页将来的五个页签同名，用来检验版式；这里不对应任何真实项目。 */
const TAB_SOURCE: { key: string; label: string; count?: number }[] = [
  { key: 'overview', label: '概览' },
  { key: 'model', label: '生意' },
  { key: 'roles', label: '角色与分配', count: 4 },
  { key: 'contracts', label: '合约', count: 3 },
  { key: 'account', label: '账户' }
]

const DEFAULT_TAB = 'overview'

/**
 * 认出网址里要求的页签。
 * @param requested 网址里 tab 参数的值；没有时为 undefined
 * @returns 认识的页签原样返回；没写或不认识时返回第一个页签
 */
export function resolveTab(requested: string | undefined): string {
  return TAB_SOURCE.some((tab) => tab.key === requested) && requested !== undefined ? requested : DEFAULT_TAB
}

/**
 * 陈列页需要的全部数据。
 * @param requestedTab 网址里 tab 参数的值，决定页签样品里哪一项是当前项
 */
export function getShowcase(requestedTab?: string): ShowcaseView {
  const activeTab = resolveTab(requestedTab)
  const allocations = ALLOCATION_SOURCE.map((row) => ({
    ...row,
    differenceCents: row.paidCents - row.dueCents
  }))
  const tabs = TAB_SOURCE.map((tab) => ({
    ...tab,
    href: `/showcase?tab=${tab.key}#navigation`,
    active: tab.key === activeTab
  }))
  const sections = CATALOG.map((section, index) => ({ ...section, number: index + 1 }))
  return {
    sections,
    sectionById: indexSections(sections),
    fileCount: CATALOG.reduce((count, section) => count + section.files.length, 0),
    colorGroups: COLOR_GROUPS.map((group) => ({
      name: group.name,
      tokens: COLOR_TOKENS.filter((token) => token.group === group.id)
    })),
    activeTabLabel: tabs.find((tab) => tab.active)?.label ?? '',
    allocations,
    allocationTotals: {
      dueCents: allocations.reduce((sum, row) => sum + row.dueCents, 0),
      paidCents: allocations.reduce((sum, row) => sum + row.paidCents, 0),
      differenceCents: allocations.reduce((sum, row) => sum + row.differenceCents, 0)
    },
    tabs,
    navigation: [...SITE_NAVIGATION, LOGIN_ENTRY].map((entry) => ({
      label: entry.label,
      href: entry.href,
      available: entry.available,
      brick: entry.brick
    })),
    sampleViewer: SAMPLE_VIEWER,
    timeSamples: TIME_SAMPLES
  }
}

/**
 * 把分区按编号排成一张表，页面据此把每个分区交给对应的组件。
 * @throws Error 目录里缺了某个分区时。这只会在改了目录却没改这里时发生，属于程序问题
 */
export function indexSections(
  sections: ShowcaseSectionView[]
): Record<ShowcaseSectionId, ShowcaseSectionView> {
  const pick = (id: ShowcaseSectionId): ShowcaseSectionView => {
    const section = sections.find((candidate) => candidate.id === id)
    if (section === undefined) {
      throw new Error(`陈列页的目录里没有分区 ${id}`)
    }
    return section
  }
  return {
    foundation: pick('foundation'),
    buttons: pick('buttons'),
    status: pick('status'),
    figures: pick('figures'),
    forms: pick('forms'),
    data: pick('data'),
    feedback: pick('feedback'),
    navigation: pick('navigation'),
    structure: pick('structure'),
    debug: pick('debug')
  }
}
