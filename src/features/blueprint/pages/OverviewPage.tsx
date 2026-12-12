/**
 * 工程图 · 总览页。
 *
 * 从上到下列出八个系统和它们的模块。上方可以选一条流程，
 * 选中后由交互块 islands/flow-highlight.ts 高亮这条流程经过的模块。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { formatOrdinal } from '../components/format'
import { ModuleTile } from '../components/ModuleTile'
import { PositionStrip } from '../components/PositionStrip'
import { StatusMark } from '../components/StatusMark'
import { formatModuleIds } from '../schema'
import type { FlowView, OverviewView, SystemView } from '../service'

type OverviewPageProps = {
  view: OverviewView
}

const FLOW_BUTTON =
  'border border-line px-3 py-1.5 text-xs text-ink-soft transition-colors hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-inverse'
const STEP_BUTTON =
  'flex items-center gap-2 border border-line px-2.5 py-1.5 text-xs text-ink-soft transition-colors hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-sunken aria-pressed:text-ink'

function Summary(props: { view: OverviewView }) {
  const view = props.view
  const figures = [
    { label: '系统', value: String(view.systems.length) },
    { label: '模块', value: String(view.moduleCount) },
    { label: '已建成', value: String(view.counts.built) },
    { label: '建设中', value: String(view.counts.building) },
    { label: '待建', value: String(view.counts.planned) },
    { label: '积木', value: `${view.bricksBuilt}/${view.bricksTotal}` }
  ]
  return (
    <section class="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end" data-block="blueprint/Summary">
      <div>
        <h1 class="text-[28px] font-medium leading-tight tracking-tight">产品结构总览</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          这张图列出产品的全部部件。点一个模块，能看到它负责什么、有哪些页面和文件、依赖谁、建到哪一步。
          要改某个地方时，先在这里找到它。
        </p>
        <div class="mt-5 flex flex-wrap gap-x-6 gap-y-2">
          <StatusMark status="built" withLabel />
          <StatusMark status="building" withLabel />
          <StatusMark status="planned" withLabel />
        </div>
      </div>
      <dl class="grid grid-cols-3 gap-x-8 gap-y-4 sm:grid-cols-6">
        {figures.map((figure) => (
          <div>
            <dd class="font-mono text-2xl leading-none">{figure.value}</dd>
            <dt class="mt-2 text-xs text-ink-mute">{figure.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  )
}

function FlowSelector(props: { flows: FlowView[] }) {
  return (
    <section class="mt-10 border border-line bg-surface" data-block="blueprint/FlowSelector">
      <div class="flex flex-wrap items-center gap-2 px-4 py-3">
        <span class="mr-2 text-xs tracking-[0.14em] text-ink-mute">按流程查看</span>
        {props.flows.map((flowView) => (
          <button type="button" class={FLOW_BUTTON} data-flow-button={flowView.flow.id} aria-pressed="false">
            {flowView.flow.name}
          </button>
        ))}
        <button
          type="button"
          class="ml-auto text-xs text-ink-mute underline underline-offset-4 hover:text-ink"
          data-flow-clear
          hidden
        >
          清除
        </button>
      </div>
      {props.flows.map((flowView) => (
        <div class="border-t border-line px-4 py-4" data-flow-panel={flowView.flow.id} hidden>
          <p class="max-w-3xl text-xs leading-relaxed text-ink-soft">{flowView.flow.summary}</p>
          <ol class="mt-3 flex flex-wrap gap-2">
            {flowView.steps.map((step) => (
              <li>
                <button
                  type="button"
                  class={STEP_BUTTON}
                  data-step-number={step.number}
                  data-step-description={step.description}
                  data-module-ids={formatModuleIds(step.modules.map((module) => module.id))}
                  aria-pressed="false"
                >
                  <span class="font-mono text-[11px] text-ink-mute">{formatOrdinal(step.number)}</span>
                  {step.name}
                </button>
              </li>
            ))}
          </ol>
          <p class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-mute">
            <span data-step-hint data-default-text="点一个步骤，只看这一步经过的模块。">
              点一个步骤，只看这一步经过的模块。
            </span>
            <a
              href={`/blueprint/flows/${flowView.flow.id}`}
              class="underline underline-offset-4 hover:text-ink"
            >
              查看完整流程
            </a>
          </p>
        </div>
      ))}
    </section>
  )
}

function SystemRow(props: { systemView: SystemView }) {
  const systemView = props.systemView
  return (
    <section
      class="grid gap-x-10 gap-y-4 border-t border-ink py-6 lg:grid-cols-[220px_1fr]"
      data-block="blueprint/SystemRow"
    >
      <div>
        <p class="font-mono text-xs text-ink-mute">{formatOrdinal(systemView.number)}</p>
        <h2 class="mt-1 text-lg font-medium tracking-tight">
          <a href={`/blueprint/systems/${systemView.system.id}`} class="underline-offset-4 hover:underline">
            {systemView.system.name}
          </a>
        </h2>
        <p class="mt-2 text-xs leading-relaxed text-ink-mute">{systemView.system.summary}</p>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {systemView.modules.map((module) => (
          <ModuleTile module={module} />
        ))}
      </div>
    </section>
  )
}

export function OverviewPage(props: OverviewPageProps) {
  return (
    <BlueprintShell title="工程图" section="overview" scripts={['islands/blueprint/flow-highlight.js']}>
      <Summary view={props.view} />
      <div class="mt-10">
        <PositionStrip position={props.view.position} />
      </div>
      <FlowSelector flows={props.view.flows} />
      <div class="mt-10">
        {props.view.systems.map((systemView) => (
          <SystemRow systemView={systemView} />
        ))}
      </div>
    </BlueprintShell>
  )
}
