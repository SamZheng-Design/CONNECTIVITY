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
 *
 * 钱不够付的时候（DR-051），这一页还要让每一方都看到：差多少、谁排在前面、
 * 各方谈定的方案是什么、还欠着谁多少。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { Select } from '../../../design/ui/Select'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Tabs } from '../../../design/ui/Tabs'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import { Textarea } from '../../../design/ui/Textarea'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PayoutTable } from '../components/PayoutTable'
import { ResolutionPanel } from '../components/ResolutionPanel'
import type { ResolutionsView } from '../resolutions.service'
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
    plan: string
    waiveDebt: string
    proposeResolution: string
    respondResolution: string
    withdrawResolution: string
    executeResolution: string
  }
  view: SettlementView
  /** 「股东的钱」那一栏：留存、分红、清算。 */
  resolutions: ResolutionsView
  notice?: NoticeMessage | null
}

/** 台账上每一笔按钱的性质标（迁移 0026）：同是进来的钱，投资款不退、借款要还；同是出去的钱，成本和分配不是一回事。 */
const ENTRY_LABELS: Record<SettlementView['entries'][number]['nature'], string> = {
  investment: '投资款到位',
  loan: '借款到位',
  revenue: '经营收款',
  cost: '经营成本',
  expense: '经营支出',
  distribution: '分配付出',
  interest: '债务利息',
  principal: '归还本金',
  share: '收入分成',
  dividend: '分红',
  correction: '冲正'
}

/** 一期的头部：这一期的几个数。R9 要求它们分开显示。 */
function PeriodFigures(props: { period: PeriodView }) {
  const period = props.period
  return (
    <StatGroup label={`第 ${period.sequence} 期的数`}>
      <Stat label="营业收入" value={<Money cents={period.revenueCents} size="lg" />} />
      <Stat label="经营成本" value={<Money cents={period.costCents} size="lg" />} />
      <Stat
        label="经营结余"
        value={<Money cents={period.profitCents} size="lg" />}
        note="收入减成本。成本段角色拿的钱算在成本里。"
      />
      {/* 下面两个数是按三类权益核算出来的；没核算、或是旧算法算的那几期没有。 */}
      {period.distributableCents !== null && (
        <Stat
          label="可分配收入"
          value={<Money cents={period.distributableCents} size="lg" />}
          note="经营结余减去以前的欠款和这一期该还的债务，不够减按零算。收入分成按它算。"
        />
      )}
      {period.toEquityCents !== null && (
        <Stat
          label="本期归股东"
          value={<Money cents={period.toEquityCents} size="lg" />}
          note="付完成本、债务和收入分成之后剩下的，亏了是负数。留在项目里，不在这一期付。"
        />
      )}
    </StatGroup>
  )
}

const DEBT_LABELS = { open: '还欠着', paid: '已补完', waived: '本人已放弃' } as const

/** 金额写进输入框里的样子：元，带到分。 */
function yuanOf(cents: number): string {
  return String(cents / 100)
}

/**
 * 录实付方案的表单。只有发起方看得到。
 *
 * 平台不规定办法：每一行这一期付多少、没付的怎么办，都照各方商量的填。
 * 填好之后**每一方都要重新确认**——发起方录得了方案，替不了任何人同意它。
 */
function PlanForm(props: { period: PeriodView; action: string; short: boolean }) {
  const period = props.period
  return (
    <Card>
      <details open={props.short || period.plan !== null} data-plan-form="true">
        <summary class="cursor-pointer text-sm font-medium text-ink">
          {period.plan === null ? '各方商量好了怎么付？录成实付方案' : '改这份实付方案'}
        </summary>
        <form method="post" action={props.action} class="mt-4 space-y-5">
          <input type="hidden" name="periodId" value={period.id} />
          <input type="hidden" name="payoutIds" value={period.payouts.map((item) => item.id).join(',')} />
          <p class="text-xs leading-relaxed text-ink-mute">
            照各方商量的结果，逐行填这一期实付多少。少付的那部分要说清怎么办。 方案一录，
            <span class="text-ink">之前的确认全部作废</span>
            ，每一方要对方案里自己那一行重新确认，都确认了才付得出去。
          </p>
          {period.payouts.map((payout) => (
            <div class="grid gap-4 border-t border-line pt-4 sm:grid-cols-2" key={payout.id}>
              <TextInput
                name={`pay_${payout.id}`}
                label={`${payout.roleName} · ${payout.subjectName}`}
                inputmode="decimal"
                required
                prefix="¥"
                suffix="元"
                value={yuanOf(payout.referenceCents ?? payout.payCents)}
                hint={`应得 ${yuanOf(payout.amountCents)} 元。实付不能比它多。`}
              />
              <Select
                name={`rest_${payout.id}`}
                label="没付的那部分"
                value={payout.rest ?? 'deferred'}
                options={[
                  { value: 'deferred', label: '记成欠款，以后补' },
                  { value: 'waived', label: '本人这一期不要了' }
                ]}
                hint="付足了的话这一项不起作用。"
              />
            </div>
          ))}
          <Textarea
            name="note"
            label="各方是怎么谈定的"
            rows={3}
            required
            value={period.plan?.note ?? ''}
            placeholder="例如：8 月停业检修两周，运营团队同意这一期先拿一部分，其余下一期有利润时先补。"
            hint="最多 500 字。照实写——日后回头看，得知道当时是怎么说的。"
          />
          <Button type="submit" variant="primary">
            {period.plan === null ? '录下这份方案，请各方确认' : '保存改动，请各方重新确认'}
          </Button>
        </form>
      </details>
    </Card>
  )
}

export function ProjectSettlementPage(props: ProjectSettlementPageProps) {
  const view = props.view
  const current = view.current
  // 清算执行过：投入款也分还给了各方，账户概要里那句说明要照实说。
  const liquidated = props.resolutions.past.some(
    (resolution) => resolution.kind === 'liquidation' && resolution.status === 'done'
  )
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
          data-borrowed={view.borrowedCents}
          data-operating={view.operatingCents}
          data-owed={view.owedCents}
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
              note="各方出资到位的合计"
            />
            {view.borrowedCents > 0 && (
              <Stat
                label="投入款里借来的"
                value={<Money cents={view.borrowedCents} size="lg" />}
                note="借款到位的合计，要照债权的条款还本付息"
              />
            )}
            <Stat
              label="其中经营收款结余"
              value={<Money cents={view.operatingCents} size="lg" />}
              note={
                view.operatingCents >= 0
                  ? '各期经营留在项目里的钱'
                  : liquidated
                    ? '是负数：清算时投入款也分还给了各方'
                    : '是负数：经营亏掉了一部分投入款'
              }
            />
            {view.owedCents > 0 && (
              <Stat
                label="还欠各方"
                value={<Money cents={view.owedCents} size="lg" />}
                note="以后各期先补，排在收入分成之前"
              />
            )}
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
                {/* 钱不够付：让每一个打开这一页的人都看到，而不只是发起方点了「执行分配」才知道。 */}
                {current.funds !== null && current.funds.shortfallCents > 0 && (
                  <div data-shortfall={current.funds.shortfallCents}>
                    <Notice
                      tone="warning"
                      title={`这一期的钱不够付，还差 ${yuanOf(current.funds.shortfallCents)} 元。`}
                    >
                      要出去 <Money cents={current.funds.needCents} size="sm" />
                      （其中付给项目外的经营支出 <Money cents={current.funds.expenseCents} size="sm" />
                      ），能拿来付的只有 <Money cents={current.funds.availableCents} size="sm" />。
                      默认的做法是这一期先不付——平台不替各方决定谁少拿。
                      分账单上的每一方和发起方都收到了提醒。下面每一行标了付款顺位和「照顺序付的话付得到多少」，
                      供各方商量；商量出办法之后，由发起方录成实付方案，每一方确认了就照方案付。
                    </Notice>
                  </div>
                )}

                {current.plan !== null && (
                  <div class="border border-line bg-surface px-5 py-4" data-plan={current.plan.at}>
                    <h3 class="text-sm font-medium text-ink">各方谈定的实付方案</h3>
                    <p class="mt-2 text-xs leading-relaxed text-ink-soft">{current.plan.note}</p>
                    <p class="mt-2 text-xs text-ink-mute">
                      {current.plan.at.slice(0, 10)} 由发起方录入。 每一方对自己那一行确认之后才执行。
                    </p>
                  </div>
                )}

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
                  <PlanForm
                    period={current}
                    action={props.paths.plan}
                    short={current.funds !== null && current.funds.shortfallCents > 0}
                  />
                )}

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
                        每一行都确认过、没有异议、而且钱够付，才付得出去。 退回重算会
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

      <ResolutionPanel
        view={props.resolutions}
        periodOpen={current !== null}
        paths={{
          propose: props.paths.proposeResolution,
          respond: props.paths.respondResolution,
          withdraw: props.paths.withdrawResolution,
          execute: props.paths.executeResolution
        }}
      />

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
                    {period.plan !== null && (
                      <p
                        class="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-soft"
                        data-settled-plan={period.id}
                      >
                        这一期是照各方谈定的方案付的：{period.plan.note}
                      </p>
                    )}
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

      {view.debts.length > 0 && (
        <Section
          title="欠款"
          description="某一期照各方谈定的方案没付完、约好以后补的。以后各期有利润时先补它，补完了才分。"
        >
          <ul class="space-y-3" data-debts="true">
            {view.debts.map((debt) => (
              <li class="border border-line bg-surface px-5 py-4" key={debt.id} data-debt={debt.id}>
                <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span class="text-sm font-medium text-ink">
                        {debt.subjectName} · {debt.roleName}
                      </span>
                      <Tag variant={debt.status === 'open' ? 'outline' : 'soft'}>
                        {DEBT_LABELS[debt.status]}
                      </Tag>
                      {debt.mine && <Tag>你的</Tag>}
                    </div>
                    <p class="mt-1.5 text-xs text-ink-mute">
                      出自{debt.periodLabel}，共 <Money cents={debt.amountCents} size="sm" />
                      ，已补 <Money cents={debt.paidCents} size="sm" />
                    </p>
                  </div>
                  <div class="text-right">
                    <p class="text-xs text-ink-mute">还欠</p>
                    <p class="mt-1">
                      <Money cents={debt.owedCents} />
                    </p>
                  </div>
                </div>
                {/* 放不放弃只有本人说了算。 */}
                {debt.mine && debt.status === 'open' && (
                  <form method="post" action={props.paths.waiveDebt} class="mt-3 border-t border-line pt-3">
                    <input type="hidden" name="debtId" value={debt.id} />
                    <div class="flex flex-wrap items-center gap-3">
                      <Button type="submit" size="sm">
                        这笔我不要了
                      </Button>
                      <span class="text-xs text-ink-mute">
                        放弃之后改不回来。不放弃的话，它会在以后有利润的期里先补上。
                      </span>
                    </div>
                  </form>
                )}
              </li>
            ))}
          </ul>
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
                  <span class="mx-2 text-ink-faint" data-entry-nature={entry.nature}>
                    {ENTRY_LABELS[entry.nature]}
                  </span>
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
