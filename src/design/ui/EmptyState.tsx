/**
 * 空状态：一个列表或区域里还没有内容时显示的那一块。
 *
 * 全站不留空白区域。每个空状态都要说清两件事：这里为什么是空的，接下来可以做什么。
 */
import type { Child } from 'hono/jsx'
import { Mark } from './Mark'

type EmptyStateProps = {
  /** 一句话：这里还没有什么。 */
  title: string
  /** 为什么是空的，或者什么时候会有内容。 */
  description?: string
  /** 可以做的下一步，通常是一个按钮。没有可做的事时不传。 */
  action?: Child
}

export function EmptyState(props: EmptyStateProps) {
  return (
    <div
      class="flex flex-col items-center border border-dashed border-line-strong px-6 py-12 text-center"
      data-empty-state
    >
      <Mark shape="faint" />
      <p class="mt-4 text-sm font-medium text-ink">{props.title}</p>
      {props.description !== undefined && (
        <p class="mt-2 max-w-md text-xs leading-relaxed text-ink-mute">{props.description}</p>
      )}
      {props.action !== undefined && <div class="mt-5">{props.action}</div>}
    </div>
  )
}
