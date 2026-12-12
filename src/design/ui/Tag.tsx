/**
 * 标签：一小段分类或属性文字，例如行业、角色类型、收益形式。
 *
 * 表示“状态”时不用它，用 StatusTag（带图形标记）；表示“模拟”时用 Simulated 里的“示意”标签。
 */
import type { Child } from 'hono/jsx'
import { cx } from './shared'

export type TagVariant = 'outline' | 'solid' | 'soft'

type TagProps = {
  /** outline 描边（默认）；solid 实心，用于需要强调的一项；soft 浅底，用于次要信息。 */
  variant?: TagVariant
  children?: Child
}

const BASE = 'inline-flex h-6 items-center gap-1.5 border px-2 text-xs whitespace-nowrap'

const VARIANT: Record<TagVariant, string> = {
  outline: 'border-line-strong text-ink-soft',
  solid: 'border-ink bg-ink text-inverse',
  soft: 'border-transparent bg-sunken text-ink-soft'
}

export function Tag(props: TagProps) {
  const variant = props.variant ?? 'outline'
  return (
    <span class={cx(BASE, VARIANT[variant])} data-tag={variant}>
      {props.children}
    </span>
  )
}
