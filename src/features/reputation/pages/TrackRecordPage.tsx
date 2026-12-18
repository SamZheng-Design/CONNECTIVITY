/**
 * Track record：这个平台上真的分出过钱吗。
 *
 * 这一页只数**走到分账**的项目。
 *
 * 为什么不列「发起了多少个项目」「签了多少份合约」：那些数字好看，
 * 但不说明问题。一个项目签完约黄掉是常事，谈了半年没分到一分钱也是常事。
 * 唯一能证明这套机制成立的，是钱真的按合约分到了各方手里。
 *
 * 所以这一页宁可数字很小，也只放经得起问的那几个。
 *
 * **演示项目不算业绩。** 演示项目走的是同一套流程，也会分账，但那是为了展示功能跑出来的。
 * 它们单独列在最下面一栏，带着 Demo 标记，四个数自己加自己的，不计入上面的平台累计
 * （docs/PRE-SETTING.md 第 1.6 节）。库里没有演示项目时，这一栏整个不出现。
 */
import { DemoTag } from '../../../design/ui/Demo'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import type { TrackProject, TrackRecordView, TrackTotals } from '../service'

type TrackRecordPageProps = {
  visit: Visit
  view: TrackRecordView
  /** 现在的资金还是模拟的，页面上要如实标出来。 */
  simulated: boolean
}

/** 四个累计数。真实的和演示的各用一次，数字各算各的。 */
function Totals(props: { label: string; totals: TrackTotals }) {
  const { totals } = props
  return (
    <StatGroup label={props.label}>
      <Stat
        label="分出去的钱"
        value={<Money cents={totals.distributedCents} size="xl" />}
        note="按合约分到各方手里的总额"
      />
      <Stat
        label="分过钱的项目"
        value={<span data-settled-projects={totals.settledProjects}>{totals.settledProjects}</span>}
      />
      <Stat
        label="结算过的期数"
        value={<span data-settled-periods={totals.settledPeriods}>{totals.settledPeriods}</span>}
      />
      <Stat label="分到钱的各方" value={<span data-parties={totals.parties}>{totals.parties}</span>} />
    </StatGroup>
  )
}

/** 分过钱的项目，一行一个。 */
function ProjectRows(props: { projects: TrackProject[]; demo: boolean }) {
  return (
    <div class="space-y-3" data-completed={props.demo ? 'demo' : 'true'}>
      {props.projects.map((item) => (
        <div
          class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 border border-line bg-surface px-5 py-4"
          data-completed-project={item.projectId}
          key={item.projectId}
        >
          <div class="min-w-0">
            <p class="flex flex-wrap items-center gap-x-2 gap-y-1">
              {props.demo && <DemoTag />}
              <a
                href={`/p/${item.projectId}`}
                class="text-sm font-medium text-ink underline-offset-4 hover:underline"
              >
                {item.projectName}
              </a>
            </p>
            <p class="mt-1 font-mono text-xs text-ink-mute">{item.projectCode}</p>
          </div>
          <div class="flex items-baseline gap-6 text-xs text-ink-mute">
            <span>{item.periods} 期</span>
            <span>{item.parties} 方</span>
            <Money cents={item.distributedCents} size="sm" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function TrackRecordPage(props: TrackRecordPageProps) {
  const { view } = props
  const hasDemo = view.demo.settledPeriods > 0
  return (
    <SiteShell title="Track record" visit={props.visit}>
      <div data-block="reputation/TrackRecord">
        <PageHeading
          eyebrow="Track record"
          title="分出去的钱"
          lead="这一页只数走到分账的项目。发起了多少、谈了多少、签了多少，都不在这里——那些数字好看但不说明问题。能证明这套机制成立的，只有钱真的按合约分到了各方手里。"
        />
      </div>

      <div class="mt-10">
        <Section
          title="平台累计"
          description={
            hasDemo
              ? '只计已经执行过分配的真实项目。演示项目单独列在最下面，不计入这里。'
              : '只计已经执行过分配的项目。'
          }
        >
          <div class="border border-line bg-surface px-5 py-4" data-totals="true">
            <Totals label="平台累计" totals={view} />

            {props.simulated && (
              <p class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3">
                <SimulatedTag reason="没有真的收钱付钱。资金由第三方支付机构托管，平台只发指令、接结果。" />
                <span class="text-xs text-ink-mute">
                  演示版本。这些数来自平台内的记录，没有真实资金流动。
                </span>
              </p>
            )}
          </div>
        </Section>

        <Section title="已完成的项目" description="分过钱的公开项目，按分出去的多少排。">
          {view.completed.length === 0 ? (
            <EmptyState
              title="还没有项目走到分账。"
              description="一个项目要从发起、定各方、出方案、募资、签约、钱到位，一路走到结算把钱分下去，才会出现在这里。这一页宁可空着，也不放没分过钱的项目充数。"
            />
          ) : (
            <ProjectRows projects={view.completed} demo={false} />
          )}
        </Section>

        {hasDemo && (
          <Section
            title="演示项目"
            description="为展示平台怎样运转准备的演示示例。它们走的是和真实项目同一套流程，但不是真实在发生的交易——下面的数不是平台的业绩，也不计入上面的平台累计。"
          >
            <div class="border border-line bg-surface px-5 py-4" data-demo-totals="true">
              <p class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-3">
                <DemoTag />
                <span class="text-xs text-ink-mute">演示数据，不是业绩。</span>
              </p>
              <Totals label="演示项目累计" totals={view.demo} />
            </div>
            {view.demo.completed.length > 0 && (
              <div class="mt-4">
                <ProjectRows projects={view.demo.completed} demo />
              </div>
            )}
          </Section>
        )}
      </div>
    </SiteShell>
  )
}
