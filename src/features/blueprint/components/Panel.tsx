/**
 * 带小标题的内容区块。工程图各详情页用它来分段。
 */
import type { Child } from 'hono/jsx'

type PanelProps = {
  title: string
  /** 标题右侧的补充说明，例如数量。 */
  note?: string
  children?: Child
}

export function Panel(props: PanelProps) {
  return (
    <section class="border-t border-line pt-4" data-block="blueprint/Panel">
      <h2 class="flex items-baseline justify-between text-xs tracking-[0.14em] text-ink-mute">
        <span>{props.title}</span>
        {props.note !== undefined && <span class="font-mono tracking-normal">{props.note}</span>}
      </h2>
      <div class="mt-3">{props.children}</div>
    </section>
  )
}
