/**
 * 建议经营账参数的表格。
 *
 * 每一项都标出来源（核心规则 R10）。来源是“待补”的，数值一栏写“待补”，不写 0：
 * 待补的参数不当作零，这一点在页面上也要看得出来。
 */
import { Money } from '../../../design/ui/Money'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { PARAMETER_DRIVER_LABELS, PARAMETER_SOURCE_LABELS } from '../labels'
import type { ParameterView } from '../service'

type ParameterTableProps = {
  parameters: ParameterView[]
}

/** 一项参数的数值怎么显示。 */
function valueOf(parameter: ParameterView) {
  if (parameter.source === 'todo') {
    return <span class="text-ink-mute">待补</span>
  }
  if (parameter.kind === 'money' && parameter.amountCents !== null) {
    return <Money cents={parameter.amountCents} />
  }
  return <span>{parameter.text ?? '—'}</span>
}

export function ParameterTable(props: ParameterTableProps) {
  const columns: TableColumn<ParameterView>[] = [
    { key: 'label', header: '参数', cell: (row) => row.label },
    { key: 'value', header: '建议值', align: 'right', cell: valueOf },
    { key: 'unit', header: '单位', cell: (row) => (row.unit === '' ? '—' : row.unit) },
    {
      key: 'source',
      header: '来源',
      cell: (row) => (
        <Tag variant={row.source === 'todo' ? 'soft' : 'outline'}>{PARAMETER_SOURCE_LABELS[row.source]}</Tag>
      )
    },
    {
      key: 'driver',
      header: '跟着什么变',
      cell: (row) => <span class="text-xs text-ink-mute">{PARAMETER_DRIVER_LABELS[row.driver]}</span>
    }
  ]
  return (
    <div data-block="library/ParameterTable">
      <Table
        caption="这个模板建议的经营账参数"
        columns={columns}
        rows={props.parameters}
        emptyText="这一版还没有填参数。"
      />
    </div>
  )
}
