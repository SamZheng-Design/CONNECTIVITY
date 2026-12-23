/**
 * 项目页 · 结算里「股东的钱」那一栏：留存有多少，分红和清算走到哪一步。
 *
 * 归股东的钱平时留在项目里（DR-057）。要拿出来只有分红和清算两条路，
 * 都是发起方提出、每个股东本人确认、发起方执行（DR-058、DR-063）。
 *
 * 只管显示和表单，不算账：数都是 resolutions.service.ts 算好给的。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import { Section } from '../../../design/ui/Page'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import { Textarea } from '../../../design/ui/Textarea'
import type { ResolutionView, ResolutionsView } from '../resolutions.service'

type ResolutionPanelProps = {
  view: ResolutionsView
  /** 有一期结算还开着：这时候提不了分红和清算。 */
  periodOpen: boolean
  paths: { propose: string; respond: string; withdraw: string; execute: string }
}

const KIND_LABELS: Record<ResolutionView['kind'], string> = { dividend: '分红', liquidation: '清算' }

const STATUS_LABELS: Record<ResolutionView['status'], string> = {
  proposed: '等股东确认',
  done: '已分完',
  void: '已作废'
}

const LINE_STATUS_LABELS: Record<ResolutionView['lines'][number]['status'], string> = {
  pending: '待确认',
  confirmed: '已同意',
  rejected: '不同意',
  paid: '已付'
}

/** 一次决议：一共分多少、每一行给谁多少。等确认的那一次带表态入口。 */
function ResolutionCard(props: { resolution: ResolutionView; respondAction?: string }) {
  const resolution = props.resolution
  return (
    <section
      class="border border-line bg-surface"
      data-resolution={resolution.kind}
      data-resolution-status={resolution.status}
    >
      <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h4 class="text-base font-medium text-ink">{KIND_LABELS[resolution.kind]}</h4>
            <Tag variant={resolution.status === 'proposed' ? 'outline' : 'soft'}>
              {STATUS_LABELS[resolution.status]}
            </Tag>
          </div>
          <p class="mt-1.5 text-xs text-ink-mute">
            {resolution.createdAt.slice(0, 10)} 提出
            {resolution.status === 'void' && ` · ${resolution.voidReason}`}
            {resolution.note !== '' && ` · ${resolution.note}`}
          </p>
        </div>
        <div class="text-right">
          <p class="text-xs text-ink-mute">一共分出去</p>
          <p class="mt-1" data-resolution-amount={resolution.amountCents}>
            <Money cents={resolution.amountCents} />
          </p>
        </div>
      </header>

      <div class="divide-y divide-line">
        {resolution.arrearsCents > 0 && (
          <p
            class="px-5 py-3 text-xs leading-relaxed text-ink-mute"
            data-resolution-arrears={resolution.arrearsCents}
          >
            其中 <Money cents={resolution.arrearsCents} size="sm" />{' '}
            先补以前欠着各方的款，早欠的先补。剩下的才还借款的本金、分给股东。
          </p>
        )}
        {resolution.lines.map((line) => (
          <div class="space-y-3 px-5 py-4" data-resolution-line={line.id} key={line.id}>
            <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <p class="text-sm text-ink">
                {line.subjectName}
                <span class="ml-2 text-xs text-ink-mute">
                  {line.roleName} · {line.claim === 'principal' ? '收回借款本金' : `持 ${line.units} 股`}
                </span>
                {line.mine && <span class="ml-2 text-xs text-ink">你的</span>}
              </p>
              <p class="flex items-baseline gap-3">
                <span class="text-xs text-ink-mute">{LINE_STATUS_LABELS[line.status]}</span>
                <Money cents={line.amountCents} />
              </p>
            </div>
            {line.note !== '' && (
              <p class="border-l-2 border-ink-faint pl-3 text-xs leading-relaxed text-ink-soft">
                {line.note}
              </p>
            )}
            {line.externalId !== '' && (
              <p class="font-mono text-[11px] break-all text-ink-faint">流水号 {line.externalId}</p>
            )}

            {/* 表态只有股东本人做得了。执行之前都可以改主意。 */}
            {props.respondAction !== undefined && line.mine && line.claim === 'equity' && (
              <form method="post" action={props.respondAction} class="space-y-3 border-t border-line pt-4">
                <input type="hidden" name="lineId" value={line.id} />
                <Textarea
                  name="note"
                  label="有话要说"
                  rows={2}
                  value={line.note}
                  placeholder="同意的话可以不填；不同意请写清楚原因"
                  hint="最多 500 字。"
                />
                <div class="flex flex-wrap items-center gap-3">
                  <Button type="submit" name="agree" value="yes" variant="primary" size="sm">
                    我同意
                  </Button>
                  <Button type="submit" name="agree" value="no" size="sm">
                    我不同意
                  </Button>
                </div>
                <p class="text-xs leading-relaxed text-ink-mute">
                  要全体股东同意才分。<span class="text-ink">有一个人不同意，这一次就作废</span>
                  ，谈定之后由发起方改了数再提。
                </p>
              </form>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

export function ResolutionPanel(props: ResolutionPanelProps) {
  const view = props.view
  const open = view.open
  return (
    <div data-block="settlement/ResolutionPanel">
      <Section
        title="股东的钱：分红和清算"
        description="每一期归股东的钱留在项目里，不自动分。要拿出来有两条路，都要全体股东确认。"
      >
        <div
          class="border border-line bg-surface px-5 py-4"
          data-retained={view.retainedCents}
          data-dividendable={view.dividendableCents}
        >
          <StatGroup label="留在项目里的钱">
            <Stat
              label="留存"
              value={<Money cents={view.retainedCents} size="lg" />}
              note={
                view.retainedCents < 0
                  ? '是负数：以前各期亏的还没有补回来，现在没有可分的'
                  : '以前各期归股东、还没有分掉的钱'
              }
            />
            <Stat
              label="现在最多能分红"
              value={<Money cents={view.dividendableCents} size="lg" />}
              note="分红只从留存里出，不动各方投进来的钱"
            />
          </StatGroup>
        </div>

        {open !== null && (
          <div class="mt-6 space-y-4" data-resolution-open="true">
            <ResolutionCard resolution={open} respondAction={props.paths.respond} />
            {view.canManage && (
              <div class="flex flex-wrap items-center gap-3">
                {open.waitingCount === 0 ? (
                  <form method="post" action={props.paths.execute}>
                    <Button type="submit" variant="primary">
                      {open.kind === 'liquidation' ? '执行清算，项目结束' : '执行分红'}
                    </Button>
                  </form>
                ) : (
                  <p class="text-xs text-ink-mute" data-resolution-waiting={open.waitingCount}>
                    还有 {open.waitingCount} 个股东没有确认。等他们本人点头，谁也不能替别人确认。
                  </p>
                )}
                <form method="post" action={props.paths.withdraw}>
                  <Button type="submit" variant="quiet">
                    撤回这一次
                  </Button>
                </form>
              </div>
            )}
          </div>
        )}

        {open === null && view.canManage && props.periodOpen && (
          <p class="mt-6 text-xs leading-relaxed text-ink-mute" data-resolution-blocked="period">
            有一期结算还没分完。这一期归股东多少还没定下来，所以要先把它走完，才能提分红或清算。
          </p>
        )}

        {open === null && view.canManage && !props.periodOpen && (
          <div class="mt-6 grid gap-6 lg:grid-cols-2" data-resolution-forms="true">
            <Card title="提一次分红">
              <form method="post" action={props.paths.propose} class="space-y-4">
                <input type="hidden" name="kind" value="dividend" />
                <TextInput
                  name="amountYuan"
                  id="resolution-dividend-amount"
                  label="这一次分多少"
                  required
                  inputmode="numeric"
                  suffix="元"
                  hint="填整数元。按持股比例分给各个股东，各人多少提出之后就定了。"
                />
                <Textarea name="note" label="说明" rows={2} hint="可以不填。最多 500 字。" />
                <Button type="submit" variant="primary" size="sm">
                  提出分红
                </Button>
              </form>
            </Card>
            <Card title="项目要结束了：清算">
              <p class="text-sm leading-relaxed text-ink-soft">
                把账上的 <Money cents={view.balanceCents} size="sm" /> 全部分掉：
                先补欠着各方的款，再还借款的本金，剩下的按持股分给股东。
                分完之后项目进入“结束”，不能再开新的一期。
              </p>
              <form method="post" action={props.paths.propose} class="mt-4 space-y-4">
                <input type="hidden" name="kind" value="liquidation" />
                <Textarea name="note" label="说明" rows={2} hint="可以不填。最多 500 字。" />
                <Button type="submit" size="sm">
                  提出清算
                </Button>
              </form>
            </Card>
          </div>
        )}

        {open === null && !view.canManage && view.past.length === 0 && (
          <div class="mt-6">
            <Notice tone="info" title="还没有分过红。">
              发起方提出分红或清算之后，每个股东会在这里看到自己那一行，由本人确认。
            </Notice>
          </div>
        )}

        {view.past.length > 0 && (
          <div class="mt-8 space-y-4" data-resolution-past={view.past.length}>
            <h3 class="text-xs tracking-label text-ink-mute">以前的分红和清算</h3>
            {view.past.map((resolution) => (
              <ResolutionCard resolution={resolution} key={resolution.id} />
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}
