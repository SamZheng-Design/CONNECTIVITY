/**
 * 模块方块：总览页和系统页上代表一个模块的那一格。
 *
 * 待建的模块用虚线边框，已有代码的模块用实线边框。
 * 方块左上角留了一个步骤角标的位置，由总览页的交互块在选中流程时填入。
 */
import type { ModuleDefinition } from '../registry'
import { formatDirectory } from './format'
import { StatusMark } from './StatusMark'

type ModuleTileProps = {
  module: ModuleDefinition
}

const TILE_BASE =
  'group relative flex min-h-[7.5rem] flex-col border p-4 transition-[opacity,border-color,background-color] duration-200 data-[dimmed=true]:opacity-20'
const TILE_WITH_CODE = 'border-ink bg-surface hover:bg-sunken'
const TILE_PLANNED = 'border-dashed border-line-strong hover:border-ink hover:border-solid'

export function ModuleTile(props: ModuleTileProps) {
  const module = props.module
  const hasCode = module.status !== 'planned'
  return (
    <a
      href={`/blueprint/modules/${module.id}`}
      class={`${TILE_BASE} ${hasCode ? TILE_WITH_CODE : TILE_PLANNED}`}
      data-module-id={module.id}
      data-block="blueprint/ModuleTile"
    >
      <span
        class="absolute -left-px -top-px bg-ink px-1.5 py-0.5 font-mono text-[11px] leading-none text-inverse"
        data-step-badge
        hidden
      ></span>
      <span class="flex items-start justify-between gap-3">
        <span class={`text-sm font-medium leading-snug ${hasCode ? 'text-ink' : 'text-ink-soft'}`}>
          {module.name}
        </span>
        <span class="mt-1">
          <StatusMark status={module.status} />
        </span>
      </span>
      <span class="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-mute">{module.summary}</span>
      <span class="mt-auto flex items-end justify-between gap-3 pt-3 font-mono text-[11px] text-ink-mute">
        <span class="truncate">{formatDirectory(module.directory)}</span>
        <span class="shrink-0">{module.bricks.join(' ')}</span>
      </span>
    </a>
  )
}
