/**
 * 图形标记：用形状表示状态的小方块。
 *
 * 全站的状态都靠形状区分，不靠颜色，所以换肤之后含义不变，色弱用户也能分辨。
 *   solid   实心：已完成、已生效
 *   half    半实心：进行中
 *   hollow  空心：等待中、尚未轮到
 *   faint   浅空心：还没开始
 *   cross   划线：终止、驳回、出错
 */
import { cx } from './shared'

export type MarkShape = 'solid' | 'half' | 'hollow' | 'faint' | 'cross'

type MarkProps = {
  shape: MarkShape
  /** 这个形状代表的意思，读给看不见图形的人听。不传时标记纯作装饰，旁边必须另有文字。 */
  label?: string
}

const BOX = 'relative block h-2.5 w-2.5 shrink-0 overflow-hidden'

const FRAME: Record<MarkShape, string> = {
  solid: 'bg-ink',
  half: 'border border-ink',
  hollow: 'border border-ink',
  faint: 'border border-ink-faint',
  cross: 'border border-ink'
}

export function Mark(props: MarkProps) {
  return (
    <span class="relative inline-flex shrink-0 items-center" data-mark={props.shape}>
      <span class={cx(BOX, FRAME[props.shape])} aria-hidden="true">
        {props.shape === 'half' && <span class="block h-full w-1/2 bg-ink"></span>}
        {props.shape === 'cross' && (
          <span class="absolute left-1/2 top-1/2 block h-px w-[150%] -translate-x-1/2 -translate-y-1/2 rotate-45 bg-ink"></span>
        )}
      </span>
      {props.label !== undefined && <span class="sr-only">{props.label}</span>}
    </span>
  )
}
