/**
 * 模块标签：一个指向某个模块页的小标签，用在流程、规则、积木、依赖关系里。
 */
import type { ModuleDefinition } from '../registry'
import { StatusMark } from './StatusMark'

type ModuleChipProps = {
  module: ModuleDefinition
}

export function ModuleChip(props: ModuleChipProps) {
  return (
    <a
      href={`/blueprint/modules/${props.module.id}`}
      class="inline-flex items-center gap-2 border border-line bg-surface px-2.5 py-1.5 text-xs text-ink-soft transition-colors hover:border-ink hover:text-ink"
      data-block="blueprint/ModuleChip"
    >
      <StatusMark status={props.module.status} />
      {props.module.name}
    </a>
  )
}

type ModuleChipListProps = {
  modules: ModuleDefinition[]
  /** 列表为空时显示的话。 */
  emptyText: string
}

/** 一组模块标签。为空时显示一句说明，而不是留白。 */
export function ModuleChipList(props: ModuleChipListProps) {
  if (props.modules.length === 0) {
    return <p class="text-xs text-ink-faint">{props.emptyText}</p>
  }
  return (
    <div class="flex flex-wrap gap-2">
      {props.modules.map((module) => (
        <ModuleChip module={module} />
      ))}
    </div>
  )
}
