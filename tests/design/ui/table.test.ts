import { describe, expect, it } from 'vitest'
import { Table } from '../../../src/design/ui/Table'
import type { TableColumn } from '../../../src/design/ui/Table'
import { countOccurrences, render } from '../../support/render'

type Row = { role: string; amount: string }

const COLUMNS: TableColumn<Row>[] = [
  { key: 'role', header: '角色', cell: (row) => row.role },
  { key: 'amount', header: '应得', align: 'right', cell: (row) => row.amount }
]

const ROWS: Row[] = [
  { role: '角色甲', amount: '100' },
  { role: '角色乙', amount: '200' }
]

describe('Table', () => {
  it('表头每列一格并标明是列标题；每行每列一格', async () => {
    const page = await render(
      Table({ caption: '分账', columns: COLUMNS, rows: ROWS, emptyText: '没有记录。' })
    )
    expect(countOccurrences(page, '<th scope="col"')).toBe(2)
    expect(countOccurrences(page, '<td')).toBe(4)
    expect(page).toContain('角色甲')
    expect(page).toContain('200')
    expect(page).not.toContain('没有记录。')
    expect(page).not.toContain('<tfoot')
  })

  it('表的名称读给读屏软件；表格可以用键盘聚焦后横向滚动', async () => {
    const page = await render(Table({ caption: '分账', columns: COLUMNS, rows: ROWS, emptyText: '空' }))
    expect(page).toContain('<caption class="sr-only">分账</caption>')
    expect(page).toContain('role="region" aria-label="分账" tabindex="0"')
    expect(page).toContain('overflow-x-auto')
  })

  it('靠右的列，表头和每一格都靠右', async () => {
    const page = await render(Table({ caption: '分账', columns: COLUMNS, rows: ROWS, emptyText: '空' }))
    expect(countOccurrences(page, 'text-right')).toBe(3)
    expect(countOccurrences(page, 'text-left')).toBe(3)
  })

  it('一行都没有时，用一个横跨所有列的格子说明原因', async () => {
    const page = await render(Table({ caption: '分账', columns: COLUMNS, rows: [], emptyText: '没有记录。' }))
    expect(page).toContain('<td colspan="2"')
    expect(page).toContain('没有记录。')
    expect(countOccurrences(page, '<td')).toBe(1)
  })

  it('合计行按列标识对上；没写到的列留空', async () => {
    const page = await render(
      Table({ caption: '分账', columns: COLUMNS, rows: ROWS, emptyText: '空', footer: { amount: '300' } })
    )
    const footer = page.slice(page.indexOf('<tfoot'))
    expect(countOccurrences(footer, '<td')).toBe(2)
    expect(footer).toMatch(/text-left[^>]*><\/td>/)
    expect(footer).toContain('>300</td>')
  })

  it('格子里的特殊字符会被转义', async () => {
    const page = await render(
      Table({ caption: '表', columns: COLUMNS, rows: [{ role: '<script>', amount: '1' }], emptyText: '空' })
    )
    expect(page).toContain('&lt;script&gt;')
    expect(page).not.toContain('<script>')
  })
})
