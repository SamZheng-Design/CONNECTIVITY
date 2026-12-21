/**
 * 默认角色的表格，按结算的两段分开列：
 *   成本段   在算出可分配收入之前结算：房东、教练、员工。他们也在平台上签约，每月从项目账户收钱。
 *   分配段   从可分配收入里分：投资人、发起方。
 *
 * 核心规则 R1：条款只存在于角色上。模板给的是一套默认条款，发起项目时可以改。
 * 同一段里按分配顺序排，小的先拿（D8）。
 */
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { rightsLabel } from '../../../domain/terms'
import {
  ROLE_CATEGORY_LABELS,
  ROLE_REWARD_LABELS,
  ROLE_STAGE_HINTS,
  ROLE_STAGE_LABELS,
  ROLE_STAGES
} from '../labels'
import type { RoleStage } from '../labels'
import type { RoleView } from '../service'
import { RoleDefault } from './RoleDefault'

type RoleTableProps = {
  roles: RoleView[]
}

const COLUMNS: TableColumn<RoleView>[] = [
  { key: 'name', header: '角色', cell: (row) => <span class="text-ink">{row.name}</span> },
  { key: 'category', header: '类别', cell: (row) => <Tag>{ROLE_CATEGORY_LABELS[row.category]}</Tag> },
  {
    key: 'reward',
    header: '收益形式',
    cell: (row) => <Tag variant="soft">{ROLE_REWARD_LABELS[row.reward]}</Tag>
  },
  { key: 'default', header: '默认的数', align: 'right', cell: (row) => <RoleDefault role={row} /> },
  {
    key: 'rights',
    header: '一份带什么权益',
    cell: (row) => (
      <span class="text-xs leading-relaxed text-ink-soft" data-template-rights={row.id}>
        {rightsLabel(row)}
      </span>
    )
  },
  {
    key: 'basis',
    header: '钱按什么算',
    cell: (row) => (
      <span class="text-xs leading-relaxed text-ink-soft">{row.basis === '' ? '—' : row.basis}</span>
    )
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

export function RoleTable(props: RoleTableProps) {
  return (
    <div class="space-y-8" data-block="library/RoleTable">
      {ROLE_STAGES.map((stage: RoleStage) => {
        const roles = props.roles.filter((role) => role.stage === stage)
        return (
          <div data-role-stage={stage}>
            <h3 class="text-xs tracking-label text-ink-mute">
              {ROLE_STAGE_LABELS[stage]}（{roles.length}）
            </h3>
            <p class="mt-1 mb-3 max-w-2xl text-xs leading-relaxed text-ink-mute">{ROLE_STAGE_HINTS[stage]}</p>
            <Table
              caption={`${ROLE_STAGE_LABELS[stage]}的角色及条款`}
              columns={COLUMNS}
              rows={roles}
              emptyText={`这一版还没有${ROLE_STAGE_LABELS[stage]}的角色。`}
            />
          </div>
        )
      })}
    </div>
  )
}
