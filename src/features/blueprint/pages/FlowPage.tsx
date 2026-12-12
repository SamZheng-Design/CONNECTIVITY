/**
 * 工程图 · 流程页。一条流程的每一步，以及每一步经过的模块。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { formatOrdinal } from '../components/format'
import { ModuleChipList } from '../components/ModuleChip'
import type { FlowView } from '../service'

type FlowPageProps = {
  view: FlowView
}

export function FlowPage(props: FlowPageProps) {
  const view = props.view
  return (
    <BlueprintShell
      title={view.flow.name}
      section="flows"
      trail={[{ label: '流程', href: '/blueprint/flows' }, { label: view.flow.name }]}
    >
      <section data-block="blueprint/FlowPage">
        <h1 class="text-[28px] font-medium leading-tight tracking-tight">{view.flow.name}</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">{view.flow.summary}</p>
        <p class="mt-4 text-xs">
          <a
            href={`/blueprint#flow=${view.flow.id}`}
            class="text-ink-mute underline underline-offset-4 hover:text-ink"
          >
            在总览上高亮这条流程
          </a>
        </p>
      </section>

      <ol class="mt-8 border-t border-ink">
        {view.steps.map((step) => (
          <li class="grid gap-x-10 gap-y-3 border-b border-line py-6 lg:grid-cols-[220px_1fr]">
            <div class="flex items-baseline gap-4 lg:block">
              <p class="font-mono text-2xl leading-none text-ink">{formatOrdinal(step.number)}</p>
              <h2 class="text-base font-medium tracking-tight lg:mt-3">{step.name}</h2>
            </div>
            <div>
              <p class="max-w-3xl text-sm leading-relaxed text-ink-soft">{step.description}</p>
              <div class="mt-4">
                <ModuleChipList modules={step.modules} emptyText="这一步没有登记模块。" />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </BlueprintShell>
  )
}
