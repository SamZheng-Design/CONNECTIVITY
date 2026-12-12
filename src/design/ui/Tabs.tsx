/**
 * 页签：同一个对象的几个并列页面之间切换，例如项目页的“概览、生意、角色与分配、合约、账户”。
 *
 * 每个页签是一个真实的网址，点了会打开对应的页面；所以刷新、分享链接、浏览器的前进后退都正常。
 * 手机上放不下时在页签内部横向滚动，不撑破页面。
 */
import { cx } from './shared'

export type TabItem = {
  label: string
  href: string
  /** 页签右侧的数量，例如合约数。 */
  count?: number
  /** 是否是当前所在的页签。 */
  active?: boolean
}

type TabsProps = {
  /** 这组页签是哪个对象的，例如“项目页签”。读给读屏软件。 */
  label: string
  items: TabItem[]
}

const TAB =
  'flex shrink-0 items-baseline gap-2 border-b-2 px-0.5 pb-2.5 text-sm whitespace-nowrap transition-colors'

export function Tabs(props: TabsProps) {
  return (
    <nav class="scrollbar-none overflow-x-auto border-b border-line" aria-label={props.label} data-tabs>
      <ul class="flex gap-7">
        {props.items.map((item) => (
          <li>
            <a
              href={item.href}
              class={cx(
                TAB,
                item.active === true
                  ? 'border-ink font-medium text-ink'
                  : 'border-transparent text-ink-mute hover:text-ink'
              )}
              aria-current={item.active === true ? 'page' : undefined}
            >
              {item.label}
              {item.count !== undefined && (
                <span class="font-mono text-xs text-ink-mute tabular-nums">{item.count}</span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
