/**
 * 状态标签：一个图形标记加一段文字，例如“■ 已签署”“◧ 确认中”。
 *
 * 状态的含义由形状承担（见 Mark.tsx），文字写明具体是什么状态。
 * 各功能把自己的状态对应到五种形状之一，全站读法一致。
 */
import type { Child } from 'hono/jsx'
import { Mark } from './Mark'
import type { MarkShape } from './Mark'
import { cx } from './shared'

type StatusTagProps = {
  shape: MarkShape
  /** 是否加描边，做成一枚独立的标签。默认不加，适合放在表格和列表里。 */
  framed?: boolean
  children?: Child
}

export function StatusTag(props: StatusTagProps) {
  return (
    <span
      class={cx(
        'inline-flex items-center gap-2 text-xs whitespace-nowrap text-ink-soft',
        props.framed === true && 'h-6 border border-line-strong px-2'
      )}
      data-status={props.shape}
    >
      <Mark shape={props.shape} />
      <span>{props.children}</span>
    </span>
  )
}
