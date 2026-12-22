/**
 * 这个项目有哪几方，各自什么条款。
 *
 * 按结算的两段分开列：
 *   成本段   在算出可分配现金之前拿走：房东、教练、艺人。
 *   分配段   只按投资权益拿钱（债权、收入分成、股权）：投资人、发起方。
 *
 * 核心规则 R1：条款只存在于角色上。所以这张表里不出现任何人名——
 * 谁承担这个角色是另一件事（B07）。角色可以先于人存在，
 * 这正好接得住真实路径：线下谈好 → 管理人填条款出合同 → 对方再注册签字。
 *
 * 改得了的人在每一行多看到两样：改这个角色拿多少，和删掉这个角色。
 * 改的是哪个数由收益形式决定：固定金额改金额，按基数分成改比例，分剩下的改权重。
 * 收益形式本身不在这里改——那等于换了一个角色，删掉重加（DR-049）。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import type { RoleItemView } from '../service'

/** 改和删要用的东西。不给就是只读。 */
export type RoleEdit = {
  setPath: string
  removePath: string
  /** 按行标的出错提示，键是 `role-<id>`。 */
  errors: Record<string, string>
}

type RoleListProps = {
  roles: RoleItemView[]
  edit?: RoleEdit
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
  {
    key: 'distribution',
    title: '分配段',
    hint: '只按投资权益拿钱：债权、收入分成、股权，在下面「投资权益」里定。这里的收益形式和数不参与计算。'
  }
]

const CENTS_PER_YUAN = 100
const PER_MILLE_PER_PERCENT = 10

/**
 * 这个角色的那个数，按它的收益形式取出来：固定金额取金额（分），
 * 按基数分成取比例（千分数），分剩下的取权重。
 *
 * 只认收益形式对应的那一列，别的列有没有值都不看：
 * 建表的约束只保证「固定金额必有金额、按基数分成必有比例」，不保证另外两列是空的。
 * 分剩下的权重允许为空（早先建的角色没有填），那时按 0 显示。
 */
function numberOf(role: RoleItemView): number {
  const value =
    role.reward === 'fixed' ? role.amountCents : role.reward === 'share_of_base' ? role.perMille : role.weight
  return value ?? 0
}

/** 这个角色拿多少，按它的收益形式写。 */
function termOf(role: RoleItemView) {
  if (role.reward === 'fixed') {
    return <Money cents={numberOf(role)} />
  }
  if (role.reward === 'share_of_base') {
    const base = role.base === null ? '—' : BASE_LABELS[role.base]
    return (
      <span class="font-mono text-sm tabular-nums">
        {(numberOf(role) / PER_MILLE_PER_PERCENT).toFixed(1)}%
        <span class="ml-1 font-sans text-xs text-ink-mute">× {base}</span>
      </span>
    )
  }
  return <span class="text-xs text-ink-mute">按权重 {numberOf(role)} 分剩下的</span>
}

/** 改的那个输入框长什么样：按元、按百分比、还是填权重。 */
const EDIT_FIELDS: Record<
  RoleItemView['reward'],
  { label: string; prefix?: string; suffix?: string; text: (value: number) => string }
> = {
  fixed: { label: '金额', prefix: '¥', text: (value) => (value / CENTS_PER_YUAN).toFixed(2) },
  share_of_base: {
    label: '比例',
    suffix: '%',
    text: (value) => (value / PER_MILLE_PER_PERCENT).toFixed(1)
  },
  residual: { label: '权重', text: (value) => String(value) }
}

function columnsOf(edit: RoleEdit | undefined): TableColumn<RoleItemView>[] {
  const columns: TableColumn<RoleItemView>[] = [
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
  if (edit === undefined) {
    return columns
  }
  columns.push(
    {
      key: 'set',
      header: '改',
      align: 'right',
      cell: (row) => {
        const field = EDIT_FIELDS[row.reward]
        return (
          <form method="post" action={edit.setPath} class="flex items-end justify-end gap-2">
            <input type="hidden" name="roleId" value={row.id} />
            {/* 带上页面看到的收益形式：提交之前这个角色被换成了另一种形式，这一次就不生效。 */}
            <input type="hidden" name="reward" value={row.reward} />
            <div class="w-32">
              <TextInput
                name="value"
                id={`role-set-${row.id}`}
                label={`${row.name}的${field.label}`}
                value={field.text(numberOf(row))}
                inputmode="decimal"
                prefix={field.prefix}
                suffix={field.suffix}
                error={edit.errors[`role-${row.id}`]}
              />
            </div>
            <Button type="submit" size="sm" variant="quiet">
              改
            </Button>
          </form>
        )
      }
    },
    {
      key: 'remove',
      header: '',
      align: 'right',
      cell: (row) => (
        <form method="post" action={edit.removePath}>
          <input type="hidden" name="roleId" value={row.id} />
          <Button type="submit" size="sm" variant="quiet">
            删除
          </Button>
        </form>
      )
    }
  )
  return columns
}

export function RoleList(props: RoleListProps) {
  const columns = columnsOf(props.edit)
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
                columns={columns}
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
