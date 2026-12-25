/**
 * 页签：同一个对象的几个并列页面之间切换，例如项目页的“概览、生意、角色与分配、合约、账户”。
 *
 * 每个页签是一个真实的网址，点了会打开对应的页面；所以刷新、分享链接、浏览器的前进后退都正常。
 * 手机上放不下时在页签内部横向滚动，不撑破页面。
 *
 * 页签可以分组：相邻的几项写上同一个组名，它们排在一起，组名写在上方。
 * 一项都没写组名时，就是一排平铺。
 */
import { cx } from './shared'

export type TabItem = {
  label: string
  href: string
  /** 页签右侧的数量，例如合约数。 */
  count?: number
  /** 是否是当前所在的页签。 */
  active?: boolean
  /** 这一项归在哪一组下，例如项目页签里的“利益”。不写就是不归组。 */
  group?: string
}

type TabsProps = {
  /** 这组页签是哪个对象的，例如“项目页签”。读给读屏软件。 */
  label: string
  items: TabItem[]
}

const TAB =
  'flex shrink-0 items-baseline gap-2 border-b-2 px-0.5 pb-2.5 text-sm whitespace-nowrap transition-colors'

/** 一个页签。 */
function TabLink(props: { item: TabItem }) {
  const item = props.item
  return (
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
  )
}

/** 把相邻而且同组的项归成一段。没写组名的项各自成一段。 */
function segmentsOf(items: TabItem[]): { group: string | undefined; items: TabItem[] }[] {
  const segments: { group: string | undefined; items: TabItem[] }[] = []
  for (const item of items) {
    const last = segments[segments.length - 1]
    if (last !== undefined && item.group !== undefined && last.group === item.group) {
      last.items.push(item)
    } else {
      segments.push({ group: item.group, items: [item] })
    }
  }
  return segments
}

export function Tabs(props: TabsProps) {
  const grouped = props.items.some((item) => item.group !== undefined)
  return (
    <nav class="scrollbar-none overflow-x-auto border-b border-line" aria-label={props.label} data-tabs>
      {grouped ? (
        <ul class="flex items-end gap-10">
          {segmentsOf(props.items).map((segment) => (
            <li class="shrink-0" data-tab-group={segment.group}>
              {segment.group !== undefined && (
                <p class="mb-1.5 text-[11px] whitespace-nowrap text-ink-mute">{segment.group}</p>
              )}
              <ul class="flex gap-7">
                {segment.items.map((item) => (
                  <TabLink item={item} />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <ul class="flex gap-7">
          {props.items.map((item) => (
            <TabLink item={item} />
          ))}
        </ul>
      )}
    </nav>
  )
}
