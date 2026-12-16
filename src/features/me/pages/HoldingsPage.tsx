/**
 * 我的权益：这个人在全部项目、全部角色上，各期应得多少、已经拿到多少。
 *
 * 为什么「应得」和「已得」分成两列而不是合成一个「权益」：
 * 算出来了、本人认了、钱付了，是三件事。合成一个数，人就分不出
 * 「这笔钱是还没到，还是根本没算给我」。这和 R9 是同一条道理。
 *
 * 列的是**账户名下全部身份**的，不只是当前代表的那一个身份。
 */
import { Money } from '../../../design/ui/Money'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Tag } from '../../../design/ui/Tag'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import type { HoldingGroup, HoldingLine } from '../../settlement'

type HoldingsPageProps = {
  visit: Visit
  groups: HoldingGroup[]
}

const STATUS_LABELS: Record<HoldingLine['status'], string> = {
  pending: '待我确认',
  confirmed: '已认可，待付',
  disputed: '我提了异议',
  paid: '已付'
}

const STAGE_LABELS: Record<HoldingLine['stage'], string> = {
  cost: '成本段',
  distribution: '分配段'
}

export function HoldingsPage(props: HoldingsPageProps) {
  const earned = props.groups.reduce((sum, group) => sum + group.earnedCents, 0)
  const paid = props.groups.reduce((sum, group) => sum + group.paidCents, 0)

  return (
    <SiteShell title="我的权益" visit={props.visit}>
      <div data-block="me/Holdings">
        <PageHeading
          eyebrow="我的"
          title="我的权益"
          lead="你在各个项目、各个角色上应得多少，以及其中已经付出来的。列的是你名下全部身份的，不只是当前代表的那一个。"
        />
      </div>

      <div class="mt-10" data-holdings="true">
        {props.groups.length === 0 ? (
          <EmptyState
            title="还没有算到你头上的钱。"
            description="项目走到结算、发起方核算出分账单之后，你那几行会出现在这里。在那之前这一页是空的——空着比摆一个 0 诚实。"
          />
        ) : (
          <>
            <div class="border border-line bg-surface px-5 py-4" data-holdings-total={earned}>
              <StatGroup label="合计">
                <Stat label="累计应得" value={<Money cents={earned} size="xl" />} />
                <Stat
                  label="其中已付"
                  value={<Money cents={paid} size="xl" />}
                  note={`还有 ${((earned - paid) / 100).toLocaleString('zh-CN')} 元没到账`}
                />
              </StatGroup>
            </div>

            <div class="mt-8 space-y-10">
              {props.groups.map((group) => (
                <Section
                  key={group.projectId}
                  title={group.projectName}
                  description={`项目 ${group.projectCode}`}
                >
                  <div class="space-y-3" data-holding-project={group.projectId}>
                    {group.lines.map((line, index) => (
                      <div
                        class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border border-line bg-surface px-5 py-4"
                        data-holding-line={index}
                        key={`${group.projectId}-${index}`}
                      >
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span class="text-sm font-medium text-ink">{line.roleName}</span>
                            <Tag variant={line.status === 'paid' ? 'soft' : 'outline'}>
                              {STATUS_LABELS[line.status]}
                            </Tag>
                          </div>
                          <p class="mt-1.5 text-xs text-ink-mute">
                            {line.periodLabel} · {STAGE_LABELS[line.stage]} · {line.basis}
                          </p>
                        </div>
                        <Money cents={line.amountCents} size="sm" />
                      </div>
                    ))}
                  </div>
                </Section>
              ))}
            </div>
          </>
        )}
      </div>
    </SiteShell>
  )
}
