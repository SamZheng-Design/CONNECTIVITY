/**
 * 这个项目有哪几方，各自什么条款。
 *
 * 按结算的两段分开列：
 *   成本段   在算出可分配现金之前拿走：房东、教练、艺人。
 *   分配段   从可分配现金里分：投资人、发起方。
 *
 * 核心规则 R1：条款只存在于角色上。所以这张表里不出现任何人名——
 * 谁承担这个角色是另一件事（B07）。角色可以先于人存在，
 * 这正好接得住真实路径：线下谈好 → 管理人填条款出合同 → 对方再注册签字。
 */
import { Money } from '../../../design/ui/Money'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import type { RoleItemView } from '../service'

type RoleListProps = {
  roles: RoleItemView[]
}

const REWARD_LABELS: Record<RoleItemView['reward'], string> = {
  fixed: '固定金额',
  share_of_base: '按基数分成',
  residual: '分剩下的'
}

const BASE_LABELS: Record<NonNullable<RoleItemView['base']>, string> = {
  revenue: '营业收入',
  profit: '净利润',
  distributable: '可分配现金'
}

const CATEGORY_LABELS: Record<RoleItemView['category'], string> = {
  capital: '出资',
  labor: '出力',
  resource: '出资源',
  coordination: '牵头'
}

const STAGES: { key: string; title: string; hint: string }[] = [
  { key: 'cost', title: '成本段', hint: '在算出可分配现金之前拿走。' },
  { key: 'distribution', title: '分配段', hint: '从可分配现金里分。' }
]

/** 这个角色拿多少，按它的收益形式写。 */
function termOf(role: RoleItemView) {
  // 收益形式是「固定金额」时金额必定有值：建表的 CHECK 就不许它为空。
  if (role.reward === 'fixed') {
    return <Money cents={role.amountCents ?? 0} />
  }
  if (role.reward === 'share_of_base') {
    const base = role.base === null ? '—' : BASE_LABELS[role.base]
    return (
      <span class="font-mono text-sm tabular-nums">
        {((role.perMille ?? 0) / 10).toFixed(1)}%
        <span class="ml-1 font-sans text-xs text-ink-mute">× {base}</span>
      </span>
    )
  }
  return <span class="text-xs text-ink-mute">按权重 {role.weight ?? 0} 分剩下的</span>
}

const COLUMNS: TableColumn<RoleItemView>[] = [
  { key: 'name', header: '角色', cell: (row) => <span class="text-ink">{row.name}</span> },
  {
    key: 'category',
    header: '类别',
    cell: (row) => <Tag>{CATEGORY_LABELS[row.category]}</Tag>
  },
  {
    key: 'reward',
    header: '收益形式',
    cell: (row) => <Tag variant="soft">{REWARD_LABELS[row.reward]}</Tag>
  },
  { key: 'term', header: '拿多少', align: 'right', cell: termOf },
  {
    key: 'priority',
    header: '顺序',
    align: 'right',
    cell: (row) => <span class="font-mono text-xs text-ink-mute tabular-nums">{row.priority}</span>
  },
  {
    key: 'basis',
    header: '钱按什么算',
    cell: (row) => (
      <span class="text-xs leading-relaxed text-ink-soft">{row.basis === '' ? '—' : row.basis}</span>
    )
  }
]

export function RoleList(props: RoleListProps) {
  return (
    <div class="space-y-8" data-block="model/RoleList">
      {STAGES.map((stage) => {
        const roles = props.roles.filter((role) => role.stage === stage.key)
        return (
          <div data-role-stage={stage.key}>
            <h3 class="text-xs tracking-label text-ink-mute">{stage.title}</h3>
            <p class="mt-1 text-xs leading-relaxed text-ink-faint">{stage.hint}</p>
            <div class="mt-3">
              <Table
                caption={`${stage.title}的角色与条款`}
                columns={COLUMNS}
                rows={roles}
                emptyText={`${stage.title}还没有角色。`}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
