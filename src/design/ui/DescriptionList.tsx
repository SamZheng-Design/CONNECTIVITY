/**
 * 键值列表：一组“名称 — 内容”。
 *
 * 用来展示条款、参数、账户信息这类一项一项的内容。
 *   rows     每项一行，名称在左、内容在右（默认）
 *   inline   各项横向排开，名称在上、内容在下，适合页面顶部的几项概要
 */
import type { Child } from 'hono/jsx'

export type DescriptionItem = {
  label: string
  value: Child
}

type DescriptionListProps = {
  items: DescriptionItem[]
  layout?: 'rows' | 'inline'
}

export function DescriptionList(props: DescriptionListProps) {
  if (props.layout === 'inline') {
    return (
      <dl class="flex flex-wrap gap-x-10 gap-y-4 text-sm" data-description-list="inline">
        {props.items.map((item) => (
          <div>
            <dt class="text-xs text-ink-mute">{item.label}</dt>
            <dd class="mt-1 text-ink">{item.value}</dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <dl class="border-t border-line text-sm" data-description-list="rows">
      {props.items.map((item) => (
        <div class="grid gap-x-6 gap-y-1 border-b border-line py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <dt class="text-ink-mute">{item.label}</dt>
          <dd class="text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
