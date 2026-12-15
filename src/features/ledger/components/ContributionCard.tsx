/**
 * 一项应到位：该出什么、到没到、以及对应那个人的操作入口。
 *
 * 界面上要说清楚的三件事：
 *
 *   **出钱和出东西是两种事。** 出钱的要打到项目账户、带流水号；
 *   出场地出时间的不经过账户，交付之后标一下就行。所以两种的文案完全不同。
 *
 *   **「我交了」只有本人点得了。** 发起方权限再大也不能替别人宣布他出了钱，
 *   所以界面上连入口都不给。
 *
 *   **核验过的就定了。** 核验之后这一项谁也改不动，所以核验按钮旁边要写明这一点。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import type { ContributionView } from '../service'

type ContributionCardProps = {
  contribution: ContributionView
  /** 标「我交了」的提交地址。 */
  deliverAction: string
  /** 核验的提交地址。 */
  verifyAction: string
  /** 打回的提交地址。 */
  returnAction: string
  /** 访问者是不是发起方。 */
  canManage: boolean
  /** 支付是不是模拟的。 */
  paymentSimulated: boolean
}

const STATUS_LABELS: Record<ContributionView['status'], string> = {
  pending: '还没到位',
  delivered: '待核验',
  verified: '已到位'
}

export function ContributionCard(props: ContributionCardProps) {
  const item = props.contribution
  const cash = item.kind === 'cash'

  return (
    <section class="border border-line bg-surface" data-contribution={item.id}>
      <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 class="text-base font-medium text-ink">{item.roleName}</h3>
            <Tag variant={item.status === 'verified' ? 'soft' : 'outline'}>{STATUS_LABELS[item.status]}</Tag>
            {item.mine && <Tag>你的</Tag>}
          </div>
          <p class="mt-1.5 text-xs text-ink-mute">
            {item.subjectName} · {cash ? '出钱' : '出场地、时间或手艺'}
          </p>
        </div>
        <div class="text-right">
          {cash ? (
            <>
              <p class="text-xs text-ink-mute">应出</p>
              <p class="mt-1">
                <Money cents={item.amountCents} />
              </p>
            </>
          ) : (
            <p class="text-xs text-ink-mute">不经过项目账户</p>
          )}
        </div>
      </header>

      <div class="space-y-4 px-5 py-4">
        {item.what !== '' && <p class="text-xs leading-relaxed text-ink-soft">{item.what}</p>}

        {/* 已经标过的：写明什么时候标的、以及支付机构给的流水号。 */}
        {item.status !== 'pending' && (
          <div class="space-y-1.5 border-t border-line pt-3" data-delivered={item.id}>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p class="text-xs text-ink">
                {item.subjectName} 于 {(item.deliveredAt ?? '').slice(0, 10)}
                {cash ? ' 出资' : ' 交付'}
              </p>
              {cash && props.paymentSimulated && (
                <SimulatedTag reason="没有真的收钱。资金由第三方支付机构托管，平台只发指令、接结果。" />
              )}
            </div>
            {item.deliveredNote !== '' && (
              <p class="text-xs leading-relaxed text-ink-soft">{item.deliveredNote}</p>
            )}
            {item.externalId !== '' && (
              <p class="font-mono text-[11px] break-all text-ink-faint">流水号 {item.externalId}</p>
            )}
            {item.status === 'verified' && (
              <p class="text-xs text-ink-mute">
                发起方已核验，{(item.verifiedAt ?? '').slice(0, 10)}。这一项定了，谁也改不动。
              </p>
            )}
          </div>
        )}

        {/* 「我交了」只有本人点得了。 */}
        {item.status === 'pending' && item.mine && (
          <form method="post" action={props.deliverAction} class="space-y-3 border-t border-line pt-4">
            <input type="hidden" name="contributionId" value={item.id} />
            <TextInput
              name="note"
              label={cash ? '打款说明' : '交付说明'}
              placeholder={cash ? '可不填，例如「已从公司账户转出」' : '例如「场地已清空，钥匙已交」'}
              hint="最多 200 字。"
            />
            <p class="text-xs leading-relaxed text-ink-mute">
              {cash
                ? '点一下表示你已经把这笔钱打到项目账户。平台不碰钱——收款在第三方支付机构，这里只记一笔。'
                : '点一下表示你已经交付。发起方核验之后这一项就定了。'}
            </p>
            <Button type="submit" variant="primary" size="sm">
              {cash ? '我已出资' : '我已交付'}
            </Button>
          </form>
        )}

        {item.status === 'pending' && !item.mine && (
          <p class="border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
            等 {item.subjectName} 本人来标。别人替不了他宣布他出了钱。
          </p>
        )}

        {/* 核验和打回是发起方的事。 */}
        {item.status === 'delivered' && props.canManage && (
          <div class="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <form method="post" action={props.verifyAction}>
              <input type="hidden" name="contributionId" value={item.id} />
              <Button type="submit" variant="primary" size="sm">
                确认到位
              </Button>
            </form>
            <form method="post" action={props.returnAction}>
              <input type="hidden" name="contributionId" value={item.id} />
              <Button type="submit" size="sm">
                没收到，打回
              </Button>
            </form>
            <p class="w-full text-xs leading-relaxed text-ink-mute">
              核验之后这一项<span class="text-ink">就定了</span>
              ，改不动。真要撤只能另记一笔反向的，不能抹掉历史。
            </p>
          </div>
        )}

        {item.status === 'delivered' && !props.canManage && (
          <p class="border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
            等发起方核验。核验通过之后这一项就定了。
          </p>
        )}
      </div>
    </section>
  )
}
