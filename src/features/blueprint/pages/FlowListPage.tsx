/**
 * 工程图 · 流程列表页。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { formatOrdinal } from '../components/format'
import type { FlowView } from '../service'

type FlowListPageProps = {
  flows: FlowView[]
}

export function FlowListPage(props: FlowListPageProps) {
  return (
    <BlueprintShell title="流程" section="flows">
      <section data-block="blueprint/FlowListPage">
        <h1 class="text-[28px] font-medium leading-tight tracking-tight">流程</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          每条流程说明一件事怎样依次经过各个模块。看结构用总览，看流转用这里。
        </p>
      </section>
      <div class="mt-8">
        {props.flows.map((flowView, index) => (
          <a
            href={`/blueprint/flows/${flowView.flow.id}`}
            class="group grid gap-x-10 gap-y-3 border-t border-ink py-6 lg:grid-cols-[220px_1fr]"
          >
            <div>
              <p class="font-mono text-xs text-ink-mute">{formatOrdinal(index + 1)}</p>
              <h2 class="mt-1 text-lg font-medium tracking-tight underline-offset-4 group-hover:underline">
                {flowView.flow.name}
              </h2>
              <p class="mt-1 font-mono text-xs text-ink-mute">{flowView.steps.length} 步</p>
            </div>
            <div>
              <p class="max-w-3xl text-sm leading-relaxed text-ink-soft">{flowView.flow.summary}</p>
              <ol class="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 text-xs text-ink-mute">
                {flowView.steps.map((step, stepIndex) => (
                  <li class="flex items-center gap-2">
                    {stepIndex > 0 && <span class="text-ink-faint">→</span>}
                    <span class="border border-line bg-surface px-2 py-1 text-ink-soft">{step.name}</span>
                  </li>
                ))}
              </ol>
            </div>
          </a>
        ))}
      </div>
    </BlueprintShell>
  )
}
