/**
 * 卡片：一块有边框的白色面板，用来把一组相关内容收在一起。
 *
 * 页面的大分区用 Section（分区线），不用卡片；卡片只用于需要从底色上“浮”出来的一块，
 * 例如项目卡片、行动面板、表单。
 */
import type { Child } from 'hono/jsx'

type CardProps = {
  /** 卡片顶部的小标题。 */
  title?: string
  /** 小标题右侧的补充，例如数量或状态。 */
  aside?: Child
  /** 卡片底部的一栏，通常放按钮。 */
  footer?: Child
  children?: Child
}

export function Card(props: CardProps) {
  const hasHeader = props.title !== undefined || props.aside !== undefined
  return (
    <div class="border border-line bg-surface" data-card>
      {hasHeader && (
        <div class="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <h3 class="text-xs tracking-label text-ink-mute">{props.title}</h3>
          {props.aside !== undefined && <div class="text-xs text-ink-mute">{props.aside}</div>}
        </div>
      )}
      <div class="p-5">{props.children}</div>
      {props.footer !== undefined && (
        <div class="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">{props.footer}</div>
      )}
    </div>
  )
}
