/**
 * 首页的「最近分账」：最近几期已经把钱分下去的结算。
 *
 * **这一块是整个首页上最硬的一块。**
 *
 * 别的部分都在说平台能做什么——介绍、步骤、入口。只有这一块说的是
 * **平台上真的分出过钱**：哪个项目、哪一期、分了多少、分给几方。
 * 一个来看「这东西到底成不成」的人，眼睛最后会落在这里。
 *
 * 所以这里有两条不让步的：
 *
 *   只列**已经执行分配**的期。算出来但还没分的，钱没到任何人手上，
 *   摆在这里就是夸大。
 *
 *   只列**公开项目**。仅邀请的项目连存在都不该让外人知道（R12）。
 */
import { DemoTag } from '../../../design/ui/Demo'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import type { HomeSettlement } from '../service'

type RecentSettlementsProps = {
  settlements: HomeSettlement[]
  /** 去 Track record 那一页。 */
  href: string
}

export function RecentSettlements(props: RecentSettlementsProps) {
  if (props.settlements.length === 0) {
    return (
      <div data-block="home/RecentSettlements">
        <EmptyState
          title="平台上还没有分过账"
          description="项目走完一期经营、按合约把钱分给各方之后，会出现在这里。在那之前这一块是空的——没分过就是没分过。"
        />
      </div>
    )
  }
  return (
    <div data-block="home/RecentSettlements">
      <ul class="border-t border-line" data-home-settlements="true">
        {props.settlements.map((item) => (
          <li
            class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-3.5"
            data-home-settlement={item.projectId}
          >
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              {item.demo && <DemoTag />}
              <a href={item.href} class="text-sm text-ink underline-offset-4 hover:underline">
                {item.projectName}
              </a>
              <span class="text-xs text-ink-mute">{item.periodLabel}</span>
            </div>
            <span class="shrink-0 text-xs text-ink-mute tabular-nums">
              分出 <Money cents={item.totalCents} size="sm" /> · {item.parties} 方
            </span>
          </li>
        ))}
      </ul>
      <p class="mt-4 text-xs">
        <a href={props.href} class="text-ink-soft underline-offset-4 hover:text-ink hover:underline">
          去 Track record 看全部
        </a>
      </p>
    </div>
  )
}
