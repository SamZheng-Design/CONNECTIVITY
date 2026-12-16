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
 */
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import type { TrackRecordView } from '../service'

type TrackRecordPageProps = {
  visit: Visit
  view: TrackRecordView
  /** 现在的资金还是模拟的，页面上要如实标出来。 */
  simulated: boolean
}

export function TrackRecordPage(props: TrackRecordPageProps) {
  const { view } = props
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
        <Section title="平台累计" description="只计已经执行过分配的项目。">
          <div class="border border-line bg-surface px-5 py-4" data-totals="true">
            <StatGroup label="平台累计">
              <Stat
                label="分出去的钱"
                value={<Money cents={view.distributedCents} size="xl" />}
                note="按合约分到各方手里的总额"
              />
              <Stat
                label="分过钱的项目"
                value={<span data-settled-projects={view.settledProjects}>{view.settledProjects}</span>}
              />
              <Stat
                label="结算过的期数"
                value={<span data-settled-periods={view.settledPeriods}>{view.settledPeriods}</span>}
              />
              <Stat label="分到钱的各方" value={<span data-parties={view.parties}>{view.parties}</span>} />
            </StatGroup>

            {props.simulated && (
              <p class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3">
                <span
                  class="hatch inline-flex shrink-0 border border-line-strong p-[3px] align-middle"
                  title="没有真的收钱付钱。资金由第三方支付机构托管，平台只发指令、接结果。"
                  data-simulated="tag"
                >
                  <span class="bg-surface px-1.5 text-[11px] leading-4 whitespace-nowrap text-ink-soft">
                    示意
                  </span>
                </span>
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
            <div class="space-y-3" data-completed="true">
              {view.completed.map((item) => (
                <div
                  class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 border border-line bg-surface px-5 py-4"
                  data-completed-project={item.projectId}
                  key={item.projectId}
                >
                  <div class="min-w-0">
                    <a
                      href={`/p/${item.projectId}`}
                      class="text-sm font-medium text-ink underline-offset-4 hover:underline"
                    >
                      {item.projectName}
                    </a>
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
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
