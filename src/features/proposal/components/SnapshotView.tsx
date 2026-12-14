/**
 * 一个方案版本的内容：发布那一刻的两本账和各方条款。
 *
 * 这一块显示的全部是**快照**，不是项目当前的数字。两者可能不一样——
 * 发起方发布之后又改了参数，这很正常。重要的是：
 * **各方当时看着点头的就是这些数**，所以这里显示的必须是存下来的那一份，
 * 不能回头去读项目现在的值（R5）。
 */
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import type { ProposalSnapshot } from '../service'

type SnapshotViewProps = {
  snapshot: ProposalSnapshot
}

type LineRow = {
  roleName: string
  stageLabel: string
  rewardLabel: string
  totalCents: number
  partyText: string
}

const LINE_COLUMNS: TableColumn<LineRow>[] = [
  { key: 'role', header: '角色', cell: (row) => <span class="text-ink">{row.roleName}</span> },
  { key: 'stage', header: '哪一段', cell: (row) => <Tag variant="soft">{row.stageLabel}</Tag> },
  { key: 'reward', header: '怎么拿', cell: (row) => <Tag>{row.rewardLabel}</Tag> },
  { key: 'total', header: '这一项多少', align: 'right', cell: (row) => <Money cents={row.totalCents} /> },
  {
    key: 'parties',
    header: '由谁分',
    cell: (row) => <span class="text-xs leading-relaxed text-ink-soft">{row.partyText}</span>
  }
]

type ParameterRow = ProposalSnapshot['parameters'][number]

const PARAMETER_COLUMNS: TableColumn<ParameterRow>[] = [
  { key: 'label', header: '参数', cell: (row) => row.label },
  { key: 'flow', header: '算在哪', cell: (row) => <Tag variant="soft">{row.flowLabel}</Tag> },
  {
    key: 'amount',
    header: '金额',
    align: 'right',
    cell: (row) =>
      row.pending ? <span class="text-xs text-ink-mute">待补</span> : <Money cents={row.amountCents} />
  },
  { key: 'source', header: '出处', cell: (row) => <span class="text-xs text-ink-mute">{row.source}</span> }
]

export function SnapshotView(props: SnapshotViewProps) {
  const snapshot = props.snapshot
  const lines: LineRow[] = snapshot.lines.map((line) => ({
    roleName: line.roleName,
    stageLabel: line.stageLabel,
    rewardLabel: line.rewardLabel,
    totalCents: line.totalCents,
    partyText:
      line.parties.length === 0
        ? '还没有人承担'
        : line.parties
            .map((party) =>
              line.parties.length === 1 ? party.subjectName : `${party.subjectName} ${party.units} 份`
            )
            .join('、')
  }))

  return (
    <div class="space-y-8" data-block="proposal/Snapshot">
      {snapshot.hasPending && (
        <Notice tone="warning" title="这一版里有「待补」的参数。">
          待补不当作零（R10）。确认之前请想清楚：这个窟窿填上之后，下面的数还成不成立。
        </Notice>
      )}

      <div>
        <h3 class="text-xs tracking-label text-ink-mute">经营账</h3>
        <p class="mt-1 text-xs leading-relaxed text-ink-faint">
          这门生意本身赚不赚钱。发布那一刻的数，之后不会再变。
        </p>
        <div class="mt-4">
          <StatGroup label="发布时的经营账">
            <Stat label="营业收入" value={<Money cents={snapshot.account.revenueCents} compact />} />
            <Stat label="成本" value={<Money cents={snapshot.account.costCents} compact />} />
            <Stat
              label="净利润"
              value={<Money cents={snapshot.account.profitCents} compact />}
              note="收入减成本，不扣一次性投入。"
            />
            <Stat
              label="可分配现金"
              value={<Money cents={snapshot.account.distributableCents} compact />}
              note="再扣掉一次性投入。真正拿去分的是这个数。"
            />
          </StatGroup>
        </div>
      </div>

      {snapshot.quantities.length > 0 && (
        <div>
          <h3 class="text-xs tracking-label text-ink-mute">按什么体量算的</h3>
          <ul class="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            {snapshot.quantities.map((item) => (
              <li class="text-ink-soft">
                {item.label}
                <span class="ml-2 font-mono text-ink tabular-nums">{item.value}</span>
                {item.unit !== '' && <span class="ml-1 text-xs text-ink-mute">{item.unit}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {snapshot.parameters.length > 0 && (
        <div>
          <h3 class="text-xs tracking-label text-ink-mute">收支明细</h3>
          <div class="mt-3">
            <Table
              caption="发布时的经营账参数"
              columns={PARAMETER_COLUMNS}
              rows={snapshot.parameters}
              emptyText="这一版没有参数。"
            />
          </div>
        </div>
      )}

      <div>
        <h3 class="text-xs tracking-label text-ink-mute">各方条款</h3>
        <p class="mt-1 text-xs leading-relaxed text-ink-faint">
          每个角色是一项：这一项总共多少钱，由谁来分。签约时的经济条款取自这里（R6）。
        </p>
        <div class="mt-3">
          <Table
            caption="发布时的各方条款"
            columns={LINE_COLUMNS}
            rows={lines}
            emptyText="这一版没有角色。"
          />
        </div>
      </div>
    </div>
  )
}
