/**
 * 金额显示。全站的金额都通过它显示，不允许在页面里自己拼金额文字。
 *
 * 负责：等宽数字、千位分隔、小数部分略浅、负数带负号。
 * 不负责：金额怎么写成文字（见 ../format/money.ts）；金额怎么算（积木 B06 的 src/domain/money）。
 */
import { formatMoney, formatMoneyParts } from '../format/money'
import { cx } from './shared'

export type MoneySize = 'sm' | 'md' | 'lg' | 'xl'

type MoneyProps = {
  /** 金额，单位是分，必须是整数。 */
  cents: number
  /** 紧凑写法：一万元及以上写成“万”或“亿”。完整金额放在鼠标停留的提示里。 */
  compact?: boolean
  /** 正数是否带加号。用于显示差额。 */
  signed?: boolean
  /** 字号。默认 md，与正文一致。 */
  size?: MoneySize
  /** 是否用较浅的墨色。用于次要的金额。 */
  muted?: boolean
}

const SIZE: Record<MoneySize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-xl leading-none',
  xl: 'text-[2rem] leading-none tracking-tight'
}

export function Money(props: MoneyProps) {
  const parts = formatMoneyParts(props.cents, { compact: props.compact, signed: props.signed })
  const muted = props.muted === true
  return (
    <span
      class={cx(
        'font-mono whitespace-nowrap tabular-nums',
        SIZE[props.size ?? 'md'],
        muted ? 'text-ink-mute' : 'text-ink'
      )}
      title={props.compact === true ? formatMoney(props.cents, { signed: props.signed }) : undefined}
      data-money={props.cents}
    >
      <span>{parts.sign}</span>
      <span class={muted ? undefined : 'text-ink-soft'}>{parts.symbol}</span>
      <span>{parts.integer}</span>
      {parts.fraction !== '' && <span class={muted ? undefined : 'text-ink-mute'}>{parts.fraction}</span>}
      {parts.unit !== '' && <span class="ml-1 font-sans text-[0.72em] text-ink-soft">{parts.unit}</span>}
    </span>
  )
}
