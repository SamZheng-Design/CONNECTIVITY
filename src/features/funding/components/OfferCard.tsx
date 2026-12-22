/**
 * 一份募资要约：条件、进度、已认名单，以及认购入口。
 *
 * 界面上要说清楚的三件事：
 *
 *   **认购人只选份数，选不了条件。** 每份多少钱是角色条款定的（R1），
 *   认 2 份就是认 1 份的两倍（R2）。所以表单里只有一个「认几份」的框，
 *   没有「你想出多少钱」「你想要什么条件」。
 *
 *   **先到先得。** 已认名单按时间先后排，这个顺序本身就是凭据。
 *   剩余份数写在最显眼的地方，因为它随时会被别人认走。
 *
 *   **认购不是付款。** 认下的是一个承诺，钱什么时候进项目账户是后面的事，
 *   而且走第三方支付机构（PRE-SETTING 第 12.0 节）。这句话必须写出来。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import type { OfferView } from '../service'

type OfferCardProps = {
  offer: OfferView
  /** 认购的提交地址。 */
  subscribeAction: string
  /** 撤回的提交地址。 */
  withdrawAction: string
  /** 停止认购的提交地址。 */
  closeAction: string
  /** 访问者是不是发起方。 */
  canManage: boolean
  /** 访问者是不是项目外的人。是的话要说清「认购即加入」。 */
  outsider: boolean
}

/** 这份要约现在是什么状态，一个词说清。 */
function statusOf(offer: OfferView): { label: string; soft: boolean } {
  if (offer.status === 'closed') {
    return { label: '已停止', soft: false }
  }
  if (offer.full) {
    return { label: '已认满', soft: true }
  }
  if (offer.pastDue) {
    return { label: '已过期', soft: false }
  }
  return { label: '认购中', soft: true }
}

export function OfferCard(props: OfferCardProps) {
  const offer = props.offer
  const status = statusOf(offer)

  return (
    <section class="border border-line bg-surface" data-offer={offer.id}>
      <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 class="text-base font-medium text-ink">{offer.roleName}</h3>
            <Tag variant={status.soft ? 'soft' : 'outline'}>{status.label}</Tag>
            {offer.mine !== null && <Tag>你认了</Tag>}
          </div>
          <p class="mt-1.5 text-xs text-ink-mute" data-unit-price={offer.unitPriceCents}>
            每份 <Money cents={offer.unitPriceCents} size="sm" /> · 起认 {offer.minUnits} 份 · 截止{' '}
            {offer.closesAt}
          </p>
          {/* 认一份换到什么：出钱的人最先要看清的一句。 */}
          <p class="mt-1.5 text-xs leading-relaxed text-ink-soft" data-offer-rights="true">
            {offer.rights}
          </p>
        </div>
        <div class="text-right">
          <p class="text-xs text-ink-mute">还剩</p>
          <p class="mt-1 text-xl leading-none text-ink tabular-nums" data-left-units={offer.leftUnits}>
            {offer.leftUnits} 份
          </p>
        </div>
      </header>

      <div class="space-y-4 px-5 py-4">
        <div>
          <ProgressBar
            label="募资进度"
            value={offer.takenUnits}
            max={offer.totalUnits}
            figure={`${offer.takenUnits} / ${offer.totalUnits} 份`}
          />
          <p class="mt-2 text-xs text-ink-mute">
            已认 <Money cents={offer.takenCents} size="sm" />
            ，目标 <Money cents={offer.targetCents} size="sm" muted />
          </p>
        </div>

        {offer.note !== '' && (
          <p class="text-xs leading-relaxed whitespace-pre-wrap text-ink-soft">{offer.note}</p>
        )}

        {/* 已认名单。项目内部全透明（R12）：谁认了多少，成员都看得到。 */}
        {offer.subscriptions.length > 0 && (
          <ul class="space-y-1.5 border-t border-line pt-3" data-subscriptions={offer.id}>
            {offer.subscriptions.map((item) => (
              <li class="flex flex-wrap items-baseline justify-between gap-x-4 text-xs" key={item.id}>
                <span class="text-ink-soft">
                  {item.subjectName}
                  {item.mine && <span class="ml-1.5 text-ink-faint">（你）</span>}
                </span>
                <span class="text-ink-mute tabular-nums">
                  {item.units} 份 · <Money cents={item.amountCents} size="sm" />
                </span>
              </li>
            ))}
          </ul>
        )}

        {/* 认购表单。只有一个框：认几份。条件不在这里谈（R1）。 */}
        {offer.canSubscribe && (
          <form method="post" action={props.subscribeAction} class="space-y-3 border-t border-line pt-4">
            <input type="hidden" name="offerId" value={offer.id} />
            <TextInput
              name="units"
              label="认几份"
              type="number"
              inputmode="numeric"
              value={String(offer.minUnits)}
              required
              hint={`起认 ${offer.minUnits} 份，还剩 ${offer.leftUnits} 份。每份的条件完全一样，认得多只是份数多。`}
            />
            <TextInput
              name="note"
              label="附言"
              placeholder="可不填，例如「按线下谈定的额度」"
              hint="最多 200 字。"
            />
            <p class="text-xs leading-relaxed text-ink-mute">
              认购记下的是一个<span class="text-ink">承诺</span>
              ，不是付款。钱什么时候进项目账户，到位那一步再说。
              {props.outsider && (
                <>
                  {' '}
                  你现在还不是这个项目的成员，<span class="text-ink">认购的同时会把你加进来</span>。
                </>
              )}
            </p>
            <Button type="submit" variant="primary" size="sm">
              认购
            </Button>
          </form>
        )}

        {/* 自己认过的那一笔，可以撤回。只有本人撤得了。 */}
        {offer.mine !== null && offer.status === 'open' && (
          <form method="post" action={props.withdrawAction} class="border-t border-line pt-4 space-y-2">
            <input type="hidden" name="subscriptionId" value={offer.mine.id} />
            <p class="text-xs leading-relaxed text-ink-mute">
              你认了 {offer.mine.units} 份，计 <Money cents={offer.mine.amountCents} size="sm" />。
              要加认或者减认，先撤回再重新认一个份数。停止认购之后就撤不了了。
            </p>
            <Button type="submit" size="sm">
              撤回认购
            </Button>
          </form>
        )}

        {offer.status === 'open' && !offer.canSubscribe && offer.mine === null && (
          <p class="border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
            {offer.full
              ? '这一份已经认满了。要参与的话，看看还有没有别的角色在募。'
              : offer.pastDue
                ? '已经过了截止日。要继续募的话，由发起方停掉这一份、重开一份新的。'
                : '你现在认不了这一份。认购需要先完成实名或企业认证。'}
          </p>
        )}

        {offer.status === 'closed' && (
          <p class="border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
            已经停止认购。已认下的 {offer.takenUnits} 份不受影响，接下来按方案生成合约。
          </p>
        )}

        {props.canManage && offer.status === 'open' && (
          <form method="post" action={props.closeAction} class="border-t border-line pt-4 space-y-2">
            <input type="hidden" name="offerId" value={offer.id} />
            <p class="text-xs leading-relaxed text-ink-mute">
              认够了、或者到了截止日，就把它停掉。
              <span class="text-ink">停止不等于募满</span>
              ——没募满也要停得掉，停了之后才好决定是延期、缩减规模，还是终止。
            </p>
            <Button type="submit" size="sm">
              停止认购
            </Button>
          </form>
        )}
      </div>
    </section>
  )
}
