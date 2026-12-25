/**
 * 项目页签：一个项目的八个页面共用这一条，全站只有这一份。
 *
 * 负责：八个页签的名称、先后、归在哪个模块下、各自的网址；这个人看得到哪几项。
 * 不负责：页签长什么样（见 src/design/ui/Tabs.tsx）；页面打不打得开（各页的 routes 自己判断）。
 *
 * 分组照平台的模块来：商业（这门生意本身成不成立）、利益（谁出什么、得什么）、
 * 合约（落成约定、兑现投入）、清结算（实际发生了什么、该分多少、付没付到）。概览不属于哪一个模块。
 * 「生意」那一页同时放着经营账和分配条款：页签归在商业下，页内各段自己标明属于哪个模块。
 *
 * 只列出这个人打得开的。项目外的人只打得开概览和募资，其余六页对他是“页面不存在”，
 * 列出来就是死链。这里的条件和各页 routes 里判的是同一条：看得到全部内容，还是只看得到摘要。
 */
import { Tabs } from '../../../design/ui/Tabs'
import { PROJECT_PATHS } from '../paths'

type ProjectTab = {
  key: 'overview' | 'model' | 'roles' | 'proposal' | 'funding' | 'contracts' | 'ledger' | 'settlement'
  label: string
  /** 归在哪个模块下。概览不属于哪一个模块。 */
  group?: string
  href: (projectId: string) => string
  /** 是不是只有看得到全部内容的人（发起方和成员）才打得开。 */
  insiderOnly: boolean
}

/** 八个页签，按先后排列。 */
const PROJECT_TABS: ProjectTab[] = [
  { key: 'overview', label: '概览', href: PROJECT_PATHS.project, insiderOnly: false },
  { key: 'model', label: '生意', group: '商业', href: PROJECT_PATHS.model, insiderOnly: true },
  { key: 'roles', label: '各方', group: '利益', href: PROJECT_PATHS.roles, insiderOnly: true },
  { key: 'proposal', label: '方案', group: '利益', href: PROJECT_PATHS.proposal, insiderOnly: true },
  // 募资就是给还没进来的人看的，所以项目外的人也打得开。
  { key: 'funding', label: '募资', group: '利益', href: PROJECT_PATHS.funding, insiderOnly: false },
  { key: 'contracts', label: '合约', group: '合约', href: PROJECT_PATHS.contracts, insiderOnly: true },
  { key: 'ledger', label: '到位', group: '合约', href: PROJECT_PATHS.ledger, insiderOnly: true },
  { key: 'settlement', label: '结算', group: '清结算', href: PROJECT_PATHS.settlement, insiderOnly: true }
]

type ProjectTabsProps = {
  projectId: string
  /** 现在在哪一页。 */
  active: ProjectTab['key']
  /** 这个人是不是看得到项目的全部内容（发起方和成员）。 */
  insider: boolean
  /** 当前这一页的数量，写在它的页签右侧，例如合约数。 */
  count?: number
}

export function ProjectTabs(props: ProjectTabsProps) {
  return (
    <div data-block="projects/ProjectTabs">
      <Tabs
        label="项目页签"
        items={PROJECT_TABS.filter((tab) => props.insider || !tab.insiderOnly).map((tab) => ({
          label: tab.label,
          href: tab.href(props.projectId),
          group: tab.group,
          active: tab.key === props.active,
          count: tab.key === props.active ? props.count : undefined
        }))}
      />
    </div>
  )
}
