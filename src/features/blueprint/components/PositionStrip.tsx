/**
 * 当前位置：上一步、这一步、下一步。
 *
 * 用在总览页和积木页的顶部，让任何人一打开就知道现在做到哪一块。
 * “这一步”用实线墨色边框，另外两格用浅线，靠边框轻重区分，不靠颜色。
 */
import type { BrickDefinition } from '../registry'
import type { PositionView } from '../service'

type PositionStripProps = {
  position: PositionView
}

type SlotProps = {
  label: string
  brick: BrickDefinition | null
  /** 这一格没有积木时显示的话。 */
  emptyText: string
  /** 是否是“这一步”。 */
  emphasized?: boolean
}

function Slot(props: SlotProps) {
  const frame = props.emphasized === true ? 'border-ink bg-surface' : 'border-line'
  return (
    <div class={`border p-4 ${frame}`} data-position-slot={props.label}>
      <p class="text-xs tracking-[0.14em] text-ink-mute">{props.label}</p>
      {props.brick === null ? (
        <p class="mt-2 text-sm text-ink-faint">{props.emptyText}</p>
      ) : (
        <div>
          <p class="mt-2 flex items-baseline gap-3">
            <span class="font-mono text-sm text-ink">{props.brick.id}</span>
            <span class={`text-sm ${props.emphasized === true ? 'font-medium text-ink' : 'text-ink-soft'}`}>
              {props.brick.name}
            </span>
          </p>
          <p class="mt-2 text-xs leading-relaxed text-ink-mute">{props.brick.outcome}</p>
        </div>
      )}
    </div>
  )
}

export function PositionStrip(props: PositionStripProps) {
  const position = props.position
  return (
    <section data-block="blueprint/PositionStrip" aria-label="当前位置">
      <div class="grid gap-3 md:grid-cols-3">
        <Slot label="上一步 · 已完成" brick={position.previous} emptyText="还没有完成的积木。" />
        <Slot label="这一步" brick={position.current} emptyText="全部积木都已完成。" emphasized />
        <Slot label="下一步" brick={position.next} emptyText="这是最后一块。" />
      </div>
      <p class="mt-2 text-xs text-ink-mute">
        <a href="/blueprint/bricks" class="underline underline-offset-4 hover:text-ink">
          全部积木与六道工序
        </a>
        <span class="mx-2 text-ink-faint">/</span>
        <a href="/blueprint/flows/delivery" class="underline underline-offset-4 hover:text-ink">
          一块积木怎样交付
        </a>
      </p>
    </section>
  )
}
