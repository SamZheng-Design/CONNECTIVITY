/**
 * 陈列页 · 表格与列表。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { Money } from '../../../design/ui/Money'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { StatusTag } from '../../../design/ui/StatusTag'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import type { AllocationSample, AllocationTotals, ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type DataSectionProps = {
  section: ShowcaseSectionView
  allocations: AllocationSample[]
  totals: AllocationTotals
}

const COLUMNS: TableColumn<AllocationSample>[] = [
  { key: 'role', header: '角色', cell: (row) => <span class="text-ink">{row.role}</span> },
  { key: 'form', header: '收益形式', cell: (row) => row.form },
  {
    key: 'status',
    header: '状态',
    cell: (row) => <StatusTag shape={row.statusShape}>{row.statusText}</StatusTag>
  },
  { key: 'due', header: '应得', align: 'right', cell: (row) => <Money cents={row.dueCents} /> },
  { key: 'paid', header: '已付', align: 'right', cell: (row) => <Money cents={row.paidCents} /> },
  {
    key: 'difference',
    header: '差额',
    align: 'right',
    cell: (row) => <Money cents={row.differenceCents} signed muted={row.differenceCents === 0} />
  }
]

export function DataSection(props: DataSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/DataSection">
      <Specimen name="表格" note="金额靠右、等宽，上下各行的小数点对齐。最下面是合计行。">
        <p class="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-mute">
          <SimulatedTag reason="这张表里的角色和金额是为了展示表格而编的，不代表任何真实项目。" />
          <span>表里的角色和金额是为展示版式而编的，不代表任何真实项目。</span>
        </p>
        <Table
          caption="分账单样品：各角色本期应得、已付与差额"
          columns={COLUMNS}
          rows={props.allocations}
          emptyText="本期还没有分账记录。"
          footer={{
            role: '合计',
            due: <Money cents={props.totals.dueCents} />,
            paid: <Money cents={props.totals.paidCents} />,
            difference: <Money cents={props.totals.differenceCents} signed />
          }}
        />
      </Specimen>

      <Specimen name="空表格" note="一行都没有时，在表格里说明原因，不留空白。">
        <Table
          caption="空表格样品"
          columns={COLUMNS}
          rows={[]}
          emptyText="本期还没有分账记录。结算完成后会出现在这里。"
        />
      </Specimen>

      <Specimen name="键值列表" note="一项一行，用于条款和参数；横排用于页面顶部的几项概要。">
        <div class="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          <DescriptionList
            items={[
              { label: '收益形式', value: <Tag>收入分成</Tag> },
              { label: '分成比例', value: <span class="font-mono">12.5%</span> },
              { label: '结算周期', value: '按月' },
              { label: '分配顺序', value: '第 3 位' }
            ]}
          />
          <DescriptionList
            layout="inline"
            items={[
              { label: '模板版本', value: <span class="font-mono">v1</span> },
              { label: '阶段', value: <StatusTag shape="half">确认中</StatusTag> },
              { label: '成员', value: '5 人' }
            ]}
          />
        </div>
      </Specimen>

      <Specimen name="卡片" note="把一组相关内容收在一起。标题、右上角的补充、底部的按钮栏都可以不要。">
        <div class="grid gap-4 md:grid-cols-2">
          <Card
            title="行动面板"
            aside={<StatusTag shape="hollow">待你确认</StatusTag>}
            footer={
              <>
                <Button variant="primary" size="sm">
                  确认方案
                </Button>
                <Button variant="quiet" size="sm">
                  先看方案
                </Button>
              </>
            }
          >
            <p class="text-sm leading-relaxed text-ink-soft">
              任何时刻只显示当前这个人现在该做的一件事，以及做这件事需要知道的最少信息。
            </p>
          </Card>
          <Card>
            <p class="text-sm leading-relaxed text-ink-soft">
              不带标题和底栏的卡片，只是一块从底色上浮出来的面板。
            </p>
          </Card>
        </div>
      </Specimen>
    </SectionFrame>
  )
}
