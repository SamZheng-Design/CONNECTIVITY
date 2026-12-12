/**
 * 工程图 · 系统页。列出一个系统下的全部模块，以及前后相邻的系统。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { formatOrdinal } from '../components/format'
import { ModuleTile } from '../components/ModuleTile'
import { STATUS_LABEL } from '../components/StatusMark'
import type { SystemView } from '../service'

type SystemPageProps = {
  view: SystemView
  /** 工程图上的上一个系统。第一个系统没有。 */
  previous?: SystemView
  /** 工程图上的下一个系统。最后一个系统没有。 */
  next?: SystemView
}

export function SystemPage(props: SystemPageProps) {
  const view = props.view
  return (
    <BlueprintShell
      title={view.system.name}
      section="overview"
      trail={[{ label: '总览', href: '/blueprint' }, { label: view.system.name }]}
    >
      <section data-block="blueprint/SystemPage">
        <p class="font-mono text-xs text-ink-mute">系统 {formatOrdinal(view.number)}</p>
        <h1 class="mt-1 text-[28px] font-medium leading-tight tracking-tight">{view.system.name}</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">{view.system.summary}</p>
        <p class="mt-4 font-mono text-xs text-ink-mute">
          {view.modules.length} 个模块 · {STATUS_LABEL.built} {view.counts.built} · {STATUS_LABEL.building}{' '}
          {view.counts.building} · {STATUS_LABEL.planned} {view.counts.planned}
        </p>
      </section>

      <div class="mt-8 grid gap-3 border-t border-ink pt-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {view.modules.map((module) => (
          <ModuleTile module={module} />
        ))}
      </div>

      <nav class="mt-12 flex justify-between gap-6 border-t border-line pt-5 text-sm" aria-label="相邻系统">
        {props.previous !== undefined ? (
          <a href={`/blueprint/systems/${props.previous.system.id}`} class="text-ink-mute hover:text-ink">
            ← {props.previous.system.name}
          </a>
        ) : (
          <span></span>
        )}
        {props.next !== undefined ? (
          <a href={`/blueprint/systems/${props.next.system.id}`} class="text-ink-mute hover:text-ink">
            {props.next.system.name} →
          </a>
        ) : (
          <span></span>
        )}
      </nav>
    </BlueprintShell>
  )
}
