/**
 * 表格：行列对齐的数据，例如分账单、流水、成员列表。
 *
 * 负责：表头、对齐、等宽数字列、合计行、空状态；内容太宽时在表格内部横向滚动，不撑破页面。
 * 不负责：排序、筛选、分页。需要时由各功能在自己的页面上做。
 */
import type { Child } from 'hono/jsx'
import { cx } from './shared'

export type TableColumn<Row> = {
  /** 列的标识，同一张表内不重复。合计行按它对应到列。 */
  key: string
  /** 表头文字。 */
  header: string
  /** 对齐。数字和金额靠右，其余靠左（默认）。 */
  align?: 'left' | 'right'
  /** 这一格显示什么。 */
  cell: (row: Row) => Child
}

type TableProps<Row> = {
  /** 这张表说的是什么。读屏软件会先读它；页面上不显示。 */
  caption: string
  columns: TableColumn<Row>[]
  rows: Row[]
  /** 一行都没有时显示的话。 */
  emptyText: string
  /** 合计行：列标识 → 这一格的内容。没写到的列留空。 */
  footer?: Record<string, Child>
}

const CELL = 'px-3 py-2.5 align-top first:pl-0 last:pr-0'

function alignment(column: { align?: 'left' | 'right' }): string {
  return column.align === 'right' ? 'text-right' : 'text-left'
}

export function Table<Row>(props: TableProps<Row>) {
  return (
    <div class="relative overflow-x-auto" role="region" aria-label={props.caption} tabindex={0} data-table>
      <table class="w-full min-w-max border-collapse text-sm">
        <caption class="sr-only">{props.caption}</caption>
        <thead>
          <tr class="border-b border-ink">
            {props.columns.map((column) => (
              <th
                scope="col"
                class={cx(CELL, alignment(column), 'text-xs font-normal whitespace-nowrap text-ink-mute')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.length === 0 ? (
            <tr class="border-b border-line">
              <td colspan={props.columns.length} class="py-8 text-center text-xs text-ink-faint">
                {props.emptyText}
              </td>
            </tr>
          ) : (
            props.rows.map((row) => (
              <tr class="border-b border-line transition-colors hover:bg-sunken">
                {props.columns.map((column) => (
                  <td class={cx(CELL, alignment(column), 'text-ink-soft')}>{column.cell(row)}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {props.footer !== undefined && (
          <tfoot>
            <tr class="border-b border-ink">
              {props.columns.map((column) => (
                <td class={cx(CELL, alignment(column), 'font-medium text-ink')}>
                  {props.footer?.[column.key]}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}
