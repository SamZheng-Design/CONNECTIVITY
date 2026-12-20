/**
 * 项目页 · 结算：每一期按合约把钱分下去。
 *
 * 七页的分工，这是最后一页：
 *   生意   这门生意**打算**怎么算。活的。
 *   各方   这一项由谁来分。活的。
 *   方案   发布那一刻的快照。冻住的（R5）。
 *   募资   出钱的角色开放认购。
 *   合约   按方案生成，一行参与一份（R3）。
 *   到位   钱和东西真正进场。
 *   结算   每一期**实际**做成什么样，按同一套条款把钱分下去。
 *
 * 这一页要让人一眼看明白的两件事：
 *   **用的是和签约时完全相同的算法**，只是换成了这一期真实的收入和成本。
 *   **余额是台账加减出来的**，不单独存一个数。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Tabs } from '../../../design/ui/Tabs'
import { TextInput } from '../../../design/ui/TextInput'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PayoutTable } from '../components/PayoutTable'
import type { PeriodView, SettlementView } from '../service'

type ProjectSettlementPageProps = {
  visit: Visit
  project: { id: string; name: string; code: string; href: string }
  paths: {
    model: string
    roles: string
    proposal: string
    funding: string
    contracts: string
    ledger: string
    settlement: string
    openPeriod: string
    record: string
    compute: string
    respond: string
    reopen: string
    settle: string
  }
  view: SettlementView
  notice?: NoticeMessage | null
}

const ENTRY_LABELS = {
  contribution: '出资到位',
  revenue: '经营收款',
  payout: '分配付出',
  expense: '经营支出',
  correction: '冲正'
} as const

/** 一期的头部：这一期的三个数。R9 要求它们分开显示。 */
function PeriodFigures(props: { period: PeriodView }) {
  const period = props.period
  return (
    <StatGroup label={`第 ${period.sequence} 期的数`}>
      <Stat label="营业收入" value={<Money cents={period.revenueCents} size="lg" />} />
      <Stat label="经营成本" value={<Money cents={period.costCents} size="lg" />} />
      <Stat
        label="可分配现金"
        value={<Money cents={period.distributableCents} size="lg" />}
        note="收入减成本。成本段的角色在这之前已经结掉了。"
      />
    </StatGroup>
  )
}

export function ProjectSettlementPage(props: ProjectSettlementPageProps) {
  const view = props.view
  const current = view.current
  const mine = view.periods.flatMap((period) => period.mine)

  return (
    <SiteShell title={`${props.project.name} · 结算`} visit={props.visit}>
      <div data-block="settlement/ProjectSettlement">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="每一期录实际的收入和成本，按合约算出各方应得多少，各方逐行确认，然后把钱分出去。用的是和签约时完全相同的算法。"
        />
      </div>

      <div class="mt-8">
        <Tabs
          label="项目页签"
          items={[
            { label: '概览', href: props.project.href },
            { label: '生意', href: props.paths.model },
            { label: '各方', href: props.paths.roles },
            { label: '方案', href: props.paths.proposal },
            { label: '募资', href: props.paths.funding },
            { label: '合约', href: props.paths.contracts },
            { label: '到位', href: props.paths.ledger },
            {
              label: '结算',
              href: props.paths.settlement,
              active: true,
              count: view.periods.length
            }
          ]}
        />
      </div>

      {props.notice !== null && props.notice !== undefined && (
        <div class="mt-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      {mine.length > 0 && (
        <div class="mt-8" data-my-payouts="true">
          <Notice tone="info" title={`有 ${mine.length} 笔分账等你确认。`}>
            看清楚金额和「凭什么」那一句再认。有一个人提异议，整一期都分不了——
            所以不对的地方现在说，比分完了再说有用得多。
          </Notice>
        </div>
      )}

      <Section title="项目账户" description="余额由台账加减算出来，不单独存一个数（R8）。">
        <div
          class="border border-line bg-surface px-5 py-4"
          data-balance={view.balanceCents}
          data-invested={view.investedCents}
          data-operating={view.operatingCents}
        >
          <StatGroup label="账户概要">
            <Stat
              label="账上余额"
              value={<Money cents={view.balanceCents} size="lg" />}
              note="投入款加经营收款结余"
            />
            <Stat
              label="其中投入款"
              value={<Money cents={view.investedCents} size="lg" />}
              note="各方出资到位的合计，分配不动它"
            />
            <Stat
              label="其中经营收款结余"
              value={<Money cents={view.operatingCents} size="lg" />}
              note="分配只从这里出"
            />
            <Stat
              label="累计分给各方"
              value={<Money cents={view.distributedCents} size="lg" />}
              note={`共 ${view.periods.filter((item) => item.status === 'settled').length} 期已结算`}
            />
          </StatGroup>
          {view.paymentSimulated && (
            <p class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3">
              <SimulatedTag reason="没有真的收钱付钱。资金由第三方支付机构托管，平台只发指令、接结果。" />
              <span class="text-xs text-ink-mute">平台不碰钱，这里记的是该收该付多少、收没收到。</span>
            </p>
          )}
        </div>
      </Section>

      {/* 当前这一期：按它走到哪一步，显示不同的东西。 */}
      {current !== null && (
        <Section
          title={`第 ${current.sequence} 期 · ${current.label}`}
          description={
            current.status === 'collecting'
              ? '先把这一期实际的收入和成本录进来。'
              : '分账单已经算出来，各方逐行确认。'
          }
        >
          <div class="space-y-6" data-current-period={current.id}>
            <div class="border border-line bg-surface px-5 py-4">
              <PeriodFigures period={current} />
              {current.source !== '' && (
                <p class="mt-4 border-t border-line pt-3 text-xs text-ink-mute">数据来源：{current.source}</p>
              )}
            </div>

            {current.status === 'collecting' && view.canManage && (
              <Card>
                <form method="post" action={props.paths.record} class="space-y-4">
                  <input type="hidden" name="periodId" value={current.id} />
                  <div class="grid gap-4 sm:grid-cols-2">
                    <TextInput
                      name="revenueYuan"
                      label="这一期实际收入"
                      type="number"
                      inputmode="decimal"
                      required
                      prefix="¥"
                      suffix="元"
                      value={String(Math.round(current.revenueCents / 100))}
                      hint="一分钱没收到也要如实填 0——那也是事实，各方有权看到。"
                    />
                    <TextInput
                      name="costYuan"
                      label="这一期实际成本"
                      type="number"
                      inputmode="decimal"
                      required
                      prefix="¥"
                      suffix="元"
                      value={String(Math.round(current.costCents / 100))}
                      hint="这一期的全部成本，含付给成本段角色的钱（房租、人工这些）。分账单会把那几项逐行列出来，其余算作付给项目外的经营支出。"
                    />
                  </div>
                  <TextInput
                    name="source"
                    label="这组数怎么来的"
                    value={current.source}
                    placeholder="例如「门店 POS 导出 + 银行流水核对」"
                    hint="最多 200 字。每个参数都要能说清来源，「待补」不当作零。"
                  />
                  <Button type="submit" variant="primary">
                    保存这一期的数
                  </Button>
                </form>
              </Card>
            )}

            {current.status === 'collecting' && view.canManage && (
              <Card>
                <form method="post" action={props.paths.compute} class="space-y-3">
                  <input type="hidden" name="periodId" value={current.id} />
                  <p class="text-xs leading-relaxed text-ink-mute">
                    按上面这组数算出各方应得多少。
                    <span class="text-ink">用的是和当初签约时完全相同的算法</span>
                    ——同一套角色条款、同一个引擎，只是把计划的数换成了这一期真实的数。
                    算完之后这组数就冻住了，要改得退回来重算。
                  </p>
                  <Button type="submit" variant="primary">
                    核算这一期
                  </Button>
                </form>
              </Card>
            )}

            {current.status === 'confirming' && (
              <>
                <div class="border border-line bg-surface px-5 py-4">
                  <ProgressBar
                    label="确认进度"
                    value={current.confirmedCount}
                    max={Math.max(1, current.payouts.length)}
                    figure={`${current.confirmedCount} / ${current.payouts.length} 行`}
                  />
                  <p class="mt-2 text-xs text-ink-mute">
                    这一期合计分出 <Money cents={current.totalCents} size="sm" />。
                    {current.disputedCount > 0 && (
                      <span class="text-ink"> 有 {current.disputedCount} 行提了异议，这一期暂时分不了。</span>
                    )}
                  </p>
                </div>

                <PayoutTable payouts={current.payouts} respondAction={props.paths.respond} confirming />

                {view.canManage && (
                  <Card>
                    <div class="flex flex-wrap items-center gap-3">
                      <form method="post" action={props.paths.settle}>
                        <input type="hidden" name="periodId" value={current.id} />
                        <Button type="submit" variant="primary">
                          执行分配
                        </Button>
                      </form>
                      <form method="post" action={props.paths.reopen}>
                        <input type="hidden" name="periodId" value={current.id} />
                        <Button type="submit">退回重算</Button>
                      </form>
                      <p class="w-full text-xs leading-relaxed text-ink-mute">
                        每一行都确认过、而且没有异议，才付得出去。 退回重算会
                        <span class="text-ink">把之前的确认一并作废</span>
                        ——数变了，之前认的就不是现在这一份。
                      </p>
                    </div>
                  </Card>
                )}
              </>
            )}
          </div>
        </Section>
      )}

      {current === null && (
        <Section title="当前没有进行中的结算期" description="开一期，把这一段的账走完。">
          {view.canManage ? (
            <Card>
              <form method="post" action={props.paths.openPeriod} class="space-y-4">
                <TextInput
                  name="label"
                  label="这一期说的是哪一段"
                  required
                  placeholder="例如 2027 年 3 月"
                  hint="最多 40 个字。同一时间只开一期：两期同时等确认的话，各方分不清在确认哪一期。"
                />
                <Button type="submit" variant="primary">
                  开始这一期
                </Button>
              </form>
            </Card>
          ) : (
            <EmptyState
              title="还没有开始的结算期。"
              description="发起方开一期之后，你会在这里看到这一期的收支，以及自己应得多少。"
            />
          )}
        </Section>
      )}

      {/* 已经结算完的那些期：留着可查。 */}
      {view.periods.filter((period) => period.status === 'settled').length > 0 && (
        <Section title="已结算的期" description="分完的那些期原样留着，随时查得到。">
          <div class="space-y-6">
            {view.periods
              .filter((period) => period.status === 'settled')
              .map((period) => (
                <div class="space-y-4" data-settled-period={period.id} key={period.id}>
                  <div class="border border-line bg-surface px-5 py-4">
                    <h3 class="text-base font-medium text-ink">
                      第 {period.sequence} 期 · {period.label}
                    </h3>
                    <p class="mt-1.5 text-xs text-ink-mute">
                      {period.settledAt === null ? '' : `${period.settledAt.slice(0, 10)} 分配完成`}
                      ，共分出 <Money cents={period.totalCents} size="sm" />
                    </p>
                    <div class="mt-4 border-t border-line pt-4">
                      <PeriodFigures period={period} />
                    </div>
                  </div>
                  <PayoutTable
                    payouts={period.payouts}
                    respondAction={props.paths.respond}
                    confirming={false}
                  />
                </div>
              ))}
          </div>
        </Section>
      )}

      <Section title="台账" description="项目账户上每一笔钱的进出。只追加，不修改、不删除（R8）。">
        {view.entries.length === 0 ? (
          <EmptyState
            title="台账上还没有流水。"
            description="出资到位、经营收款、分配付出都会在这里留下一条。记进去之后就改不了了——要更正只能再记一笔冲正。"
          />
        ) : (
          <ul class="border-t border-line" data-entries="true">
            {view.entries.map((entry) => (
              <li
                class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-2.5 text-xs"
                key={entry.id}
                data-entry={entry.id}
              >
                <span class="min-w-0 text-ink-soft">
                  <span class="text-ink-mute">{entry.occurredAt.slice(0, 10)}</span>
                  <span class="mx-2 text-ink-faint">{ENTRY_LABELS[entry.kind]}</span>
                  {entry.summary}
                </span>
                <span class="tabular-nums">
                  <span class="mr-1 text-ink-mute">{entry.direction === 'in' ? '进' : '出'}</span>
                  <Money cents={entry.amountCents} size="sm" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </SiteShell>
  )
}
