/**
 * 默认角色的表格：名称、类别、收益形式、贡献条款、收益条款。
 *
 * 核心规则 R1：条款只存在于角色上。模板给的是一套默认条款，发起项目时可以改。
 */
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { ROLE_CATEGORY_LABELS, ROLE_REWARD_LABELS } from '../labels'
import type { RoleView } from '../service'

type RoleTableProps = {
  roles: RoleView[]
}

export function RoleTable(props: RoleTableProps) {
  const columns: TableColumn<RoleView>[] = [
    { key: 'name', header: '角色', cell: (row) => <span class="text-ink">{row.name}</span> },
    { key: 'category', header: '类别', cell: (row) => <Tag>{ROLE_CATEGORY_LABELS[row.category]}</Tag> },
    {
      key: 'reward',
      header: '收益形式',
      cell: (row) => <Tag variant="soft">{ROLE_REWARD_LABELS[row.reward]}</Tag>
    },
    {
      key: 'contribution',
      header: '贡献条款',
      cell: (row) => <span class="text-xs leading-relaxed text-ink-soft">{row.contribution}</span>
    },
    {
      key: 'benefit',
      header: '收益条款',
      cell: (row) => <span class="text-xs leading-relaxed text-ink-soft">{row.benefit}</span>
    }
  ]
  return (
    <div data-block="library/RoleTable">
      <Table
        caption="这个模板的默认角色及条款"
        columns={columns}
        rows={props.roles}
        emptyText="这一版还没有角色。"
      />
    </div>
  )
}
