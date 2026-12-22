/**
 * 一期的分账单：谁该拿多少、凭什么、认没认。
 *
 * 界面上要说清楚的三件事：
 *
 *   **一行参与一行（R3）。** 一个人既是房东又是投资人就占两行，
 *   因为这两笔钱来源完全不同：一笔是成本段的固定租金，一笔是分配段的剩余分配。
 *   合并显示的话，他看不出自己的钱哪部分有保障、哪部分随生意浮动。
 *
 *   **「凭什么」要写出来。** 每一行都带一句话说明这笔钱怎么算的，
 *   例如「营业收入的 5%」。只给一个数字，人没法核对。
 *
 *   **认不认只有本人点得了。** 发起方权限再大也不能替别人认这笔账。
 *
 * 钱不够付的时候（DR-051）多说两件事：
 *   每一行排第几顺位付；照顺序付的话这一行付得到多少——那是给各方商量用的参考。
 *   各方谈定了实付方案之后，这一行这一期实付多少、没付的那部分怎么办。
 *
 * 按三类权益核算之后（DR-059、DR-060）再多说一件：
 *   持股的那一方，这一期归股东的结果里按持股对应多少。这笔钱不付，留在项目里。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { Tag } from '../../../design/ui/Tag'
import { Textarea } from '../../../design/ui/Textarea'
import type { PayoutView } from '../service'

type PayoutTableProps = {
  payouts: PayoutView[]
  /** 表态的提交地址。 */
  respondAction: string
  /** 这一期还在确认中：确认中才给表态入口。 */
  confirming: boolean
}

const STATUS_LABELS: Record<PayoutView['status'], string> = {
  pending: '待确认',
  confirmed: '已认可',
  disputed: '有异议',
  paid: '已付'
}

const STAGE_LABELS: Record<PayoutView['stage'], string> = {
  cost: '成本段',
  distribution: '分配段'
}

/** 凭什么拿钱。切换到三类权益之前算的旧分账没有这一项，照旧标成本段、分配段。 */
const CLAIM_LABELS: Record<NonNullable<PayoutView['claim']>, string> = {
  cost: '成本段',
  debt: '债权本息',
  share: '收入分成',
  equity: '股权'
}

const REST_LABELS = {
  deferred: '记成欠款，以后各期有利润时先补',
  waived: '本人这一期不要了'
} as const

export function PayoutTable(props: PayoutTableProps) {
  return (
    <div class="space-y-4" data-payouts="true">
      {props.payouts.map((payout) => (
        <section class="border border-line bg-surface" data-payout={payout.id} key={payout.id}>
          <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h4 class="text-base font-medium text-ink">{payout.roleName}</h4>
                <Tag variant={payout.status === 'pending' ? 'outline' : 'soft'}>
                  {STATUS_LABELS[payout.status]}
                </Tag>
                {payout.mine && <Tag>你的</Tag>}
              </div>
              <p class="mt-1.5 text-xs text-ink-mute">
                {payout.subjectName} ·{' '}
                {payout.claim === null ? STAGE_LABELS[payout.stage] : CLAIM_LABELS[payout.claim]}
                {payout.rank !== null && (
                  <span data-rank={payout.rank}> · 第 {payout.rank} 顺位付</span>
                )} · {payout.basis}
              </p>
            </div>
            <div class="text-right">
              <p class="text-xs text-ink-mute">这一期应得</p>
              <p class="mt-1">
                <Money cents={payout.amountCents} />
              </p>
            </div>
          </header>

          <div class="space-y-3 px-5 py-4">
            {/* 分到零也要说清楚是为什么，不然人会以为系统漏了他。 */}
            {payout.amountCents === 0 && payout.claim !== 'equity' && (
              <p class="text-xs leading-relaxed text-ink-mute">
                这一期你分到 <span class="text-ink">0</span>
                ——不是漏了你，是按条款算下来就是零。
                {payout.stage === 'distribution'
                  ? '分配段排在成本段之后，这一期的钱付完前面几项就没有剩余了。'
                  : '这一项这一期没有发生金额。'}
              </p>
            )}

            {/* 股东的钱留在项目里（DR-057）。到手是 0 也要本人确认这个数（DR-060）。 */}
            {payout.equityCents !== null && (
              <p class="text-xs leading-relaxed text-ink-mute" data-equity={payout.equityCents}>
                按你的持股，这一期归股东的结果里对应{' '}
                <span class="text-ink">
                  <Money cents={payout.equityCents} size="sm" />
                </span>
                {payout.equityCents < 0 ? '（这一期是亏的）' : ''}
                。这笔钱<span class="text-ink">留在项目里，不在这一期付</span>
                ——确认的是这个数算得对不对。
              </p>
            )}

            {/* 钱不够、还没有方案：照顺序付的话这一行付得到多少。只是参考，不是决定。 */}
            {payout.referenceCents !== null && (
              <p class="text-xs leading-relaxed text-ink-mute" data-reference={payout.referenceCents}>
                这一期的钱不够付。照顺序付的话，这一行付得到{' '}
                <span class="text-ink">
                  <Money cents={payout.referenceCents} size="sm" />
                </span>
                。这只是参考——怎么付由各方商量。
              </p>
            )}

            {/* 各方谈定的方案里，这一行少付了。 */}
            {payout.rest !== null && (
              <p class="text-xs leading-relaxed text-ink-mute" data-planned-pay={payout.payCents}>
                照各方谈定的方案，这一期实付{' '}
                <span class="text-ink">
                  <Money cents={payout.payCents} size="sm" />
                </span>
                ，其余 <Money cents={payout.amountCents - payout.payCents} size="sm" />
                {REST_LABELS[payout.rest]}。
              </p>
            )}

            {payout.note !== '' && (
              <p class="border-l-2 border-ink-faint pl-3 text-xs leading-relaxed text-ink-soft">
                {payout.note}
              </p>
            )}

            {payout.status === 'paid' && (
              <div class="border-t border-line pt-3">
                <p class="text-xs text-ink">
                  已支付{payout.paidAt === null ? '' : ` · ${payout.paidAt.slice(0, 10)}`}
                </p>
                {payout.externalId !== '' && (
                  <p class="mt-1 font-mono text-[11px] break-all text-ink-faint">
                    流水号 {payout.externalId}
                  </p>
                )}
              </div>
            )}

            {/* 表态只有本人做得了。确认过之后还能改成异议——钱没付之前都还来得及。 */}
            {props.confirming && payout.mine && payout.status !== 'paid' && (
              <form method="post" action={props.respondAction} class="space-y-3 border-t border-line pt-4">
                <input type="hidden" name="payoutId" value={payout.id} />
                <Textarea
                  name="note"
                  label="有话要说"
                  rows={2}
                  value={payout.note}
                  placeholder="认可的话可以不填；有异议请写清楚哪里对不上"
                  hint="最多 500 字。平台不判谁对谁错，只把你的意见记下来。"
                />
                <div class="flex flex-wrap items-center gap-3">
                  <Button type="submit" name="agree" value="yes" variant="primary" size="sm">
                    我认可这一笔
                  </Button>
                  <Button type="submit" name="agree" value="no" size="sm">
                    我有异议
                  </Button>
                </div>
                <p class="text-xs leading-relaxed text-ink-mute">
                  有一个人提异议，<span class="text-ink">整一期都分不了</span>
                  ——分账是个整体，少付一行，剩下的钱算谁的？所以异议要先谈清楚。
                </p>
              </form>
            )}

            {props.confirming && !payout.mine && payout.status === 'pending' && (
              <p class="border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
                等 {payout.subjectName} 本人确认。谁也不能替别人认这笔账。
              </p>
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
