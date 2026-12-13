/**
 * 经营账的参数：这门生意每期收多少、花多少、一次性投多少。
 *
 * 两条显示上的硬规矩：
 *   标着「待补」的不写 0，写「待补」。待补不当作零（核心规则 R10）。
 *   抄来之后改过的，把原值一并显示成「标准假设 → 本案」，让人看得出动了哪几项。
 */
import { Money } from '../../../design/ui/Money'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import type { ParameterItemView } from '../service'

type ParameterListProps = {
  parameters: ParameterItemView[]
}

const ORIGIN_LABELS: Record<string, string | undefined> = {
  inherited: '沿用模型',
  modified: '已改',
  added: '本项目新增'
}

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
