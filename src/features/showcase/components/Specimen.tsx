/**
 * 一件样品：上面一行写它是什么、什么时候用，下面是组件本身。
 */
import type { Child } from 'hono/jsx'

type SpecimenProps = {
  /** 样品的名称。 */
  name: string
  /** 什么时候用它，或者它有什么约定。 */
  note?: string
  children?: Child
}

export function Specimen(props: SpecimenProps) {
  return (
    <div data-specimen={props.name}>
      <p class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
        <span class="font-medium text-ink">{props.name}</span>
        {props.note !== undefined && <span class="leading-relaxed text-ink-mute">{props.note}</span>}
      </p>
      <div class="mt-3">{props.children}</div>
    </div>
  )
}

type SpecimenRowProps = {
  children?: Child
}

/** 把几件小样品横着排开，放不下时自动换行。 */
export function SpecimenRow(props: SpecimenRowProps) {
  return <div class="flex flex-wrap items-center gap-x-4 gap-y-3">{props.children}</div>
}
