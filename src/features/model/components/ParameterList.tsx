/**
 * 经营账的参数：这门生意每期收多少、花多少、一次性投多少。
 *
 * 两条显示上的硬规矩：
 *   标着「待补」的不写 0，写「待补」。待补不当作零（核心规则 R10）。
 *   抄来之后改过的，把原值一并显示成「标准假设 → 本案」，让人看得出动了哪几项。
 *
 * 改得了的人在每一行多看到两样：改金额，和删掉这一条。
 * 套用来的参数也一样能改能删——抄过来之后它就是这个项目自己的（DR-049）。
 * 能改的只有金额：这一条算在哪、跟着什么变要换的话，删掉重加，
 * 这样「改过哪几项」那一列永远只需要比一个数。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import type { ParameterItemView } from '../service'

/** 改和删要用的东西。不给就是只读。 */
export type ParameterEdit = {
  setPath: string
  removePath: string
  /** 按行标的出错提示，键是 `parameter-<id>`。 */
  errors: Record<string, string>
}

type ParameterListProps = {
  parameters: ParameterItemView[]
  edit?: ParameterEdit
}

const ORIGIN_LABELS: Record<string, string | undefined> = {
  inherited: '沿用模型',
  modified: '已改',
  added: '本项目新增'
}

const CENTS_PER_YUAN = 100

/** 一条参数的金额怎么显示。待补的不显示数，免得被当成已经定下来的 0。 */
function amountOf(parameter: ParameterItemView) {
  if (parameter.pending) {
    return <span class="text-ink-mute">待补</span>
  }
  return <Money cents={parameter.amountCents} />
}

/** 改过的显示「原值 → 现值」，其余只显示标记。 */
function originOf(parameter: ParameterItemView) {
  const label = ORIGIN_LABELS[parameter.origin] ?? parameter.origin
  if (parameter.origin !== 'modified' || parameter.originAmountCents === null) {
    return <Tag variant="outline">{label}</Tag>
  }
  return (
    <span class="flex flex-wrap items-baseline gap-1.5">
      <Tag variant="soft">{label}</Tag>
      <span class="text-xs text-ink-faint">
        <Money cents={parameter.originAmountCents} size="sm" muted /> →
      </span>
    </span>
  )
}

/** 改金额和删除这两列。只有改得了的人的表上才有。 */
function editColumns(edit: ParameterEdit): TableColumn<ParameterItemView>[] {
  return [
    {
      key: 'set',
      header: '改金额',
      align: 'right',
      cell: (row) => (
        <form method="post" action={edit.setPath} class="flex items-end justify-end gap-2">
          <input type="hidden" name="parameterId" value={row.id} />
          <div class="w-36">
            <TextInput
              name="amount"
              id={`parameter-set-${row.id}`}
              label={`${row.label}的金额`}
              // 待补的那一格留空：填 0 进去，人会以为已经定成 0 了。
              value={row.pending ? '' : (row.amountCents / CENTS_PER_YUAN).toFixed(2)}
              inputmode="decimal"
              prefix="¥"
              error={edit.errors[`parameter-${row.id}`]}
            />
          </div>
          <Button type="submit" size="sm" variant="quiet">
            改
          </Button>
        </form>
      )
    },
    {
      key: 'remove',
      header: '',
      align: 'right',
      cell: (row) => (
        <form method="post" action={edit.removePath}>
          <input type="hidden" name="parameterId" value={row.id} />
          <Button type="submit" size="sm" variant="quiet">
            删除
          </Button>
        </form>
      )
    }
  ]
}

export function ParameterList(props: ParameterListProps) {
  const columns: TableColumn<ParameterItemView>[] = [
    { key: 'label', header: '参数', cell: (row) => row.label },
    {
      key: 'flow',
      header: '算在哪',
      cell: (row) => <Tag variant={row.flow === 'info' ? 'soft' : 'outline'}>{row.flowLabel}</Tag>
    },
    { key: 'amount', header: '金额', align: 'right', cell: amountOf },
    {
      key: 'driver',
      header: '跟着什么变',
      cell: (row) => (
        <span class="text-xs text-ink-mute">{row.driverLabel === null ? '不随规模变' : row.driverLabel}</span>
      )
    },
    {
      key: 'period',
      header: '第几期',
      cell: (row) => <span class="text-xs text-ink-mute">{row.period === null ? '每期' : row.period}</span>
    },
    { key: 'origin', header: '出处', cell: originOf }
  ]
  if (props.edit !== undefined) {
    columns.push(...editColumns(props.edit))
  }
  return (
    <div data-block="model/ParameterList">
      <Table
        caption="这个项目经营账上的参数"
        columns={columns}
        rows={props.parameters}
        emptyText="还没有参数。套用一个模型，或者自己加。"
      />
    </div>
  )
}
