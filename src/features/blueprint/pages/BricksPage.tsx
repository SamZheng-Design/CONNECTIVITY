/**
 * 工程图 · 积木进度页。每块积木做什么、做到哪一步，以及每块积木要过的六道工序。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { ModuleChipList } from '../components/ModuleChip'
import { PositionStrip } from '../components/PositionStrip'
import { StatusMark } from '../components/StatusMark'
import type { GateDefinition } from '../registry'
import type { BrickView, PositionView } from '../service'

type BricksPageProps = {
  bricks: BrickView[]
  gates: GateDefinition[]
  position: PositionView
}

export function BricksPage(props: BricksPageProps) {
  const builtCount = props.bricks.filter((brickView) => brickView.brick.status === 'built').length
  return (
    <BlueprintShell title="积木进度" section="bricks">
      <section data-block="blueprint/BricksPage">
        <h1 class="text-[28px] font-medium leading-tight tracking-tight">积木进度</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          产品按积木一块一块搭。前一块是后一块的地基。已完成 {builtCount} 块，共 {props.bricks.length} 块。
        </p>
      </section>

      <div class="mt-8">
        <PositionStrip position={props.position} />
      </div>

      <section class="mt-8 border border-line bg-surface p-5" data-block="blueprint/Gates">
        <h2 class="text-xs tracking-[0.14em] text-ink-mute">每块积木要过的六道工序</h2>
        <ol class="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {props.gates.map((gate) => (
            <li class="border-t border-ink pt-3">
              <p class="font-mono text-xs text-ink-mute">{gate.id}</p>
              <p class="mt-1 text-sm font-medium">{gate.name}</p>
              <p class="mt-2 text-xs leading-relaxed text-ink-soft">{gate.question}</p>
              <p class="mt-2 text-xs leading-relaxed text-ink-mute">凭据：{gate.evidence}</p>
            </li>
          ))}
        </ol>
      </section>

      <ol class="mt-10 border-t border-ink">
        {props.bricks.map((brickView) => (
          <li class="grid gap-x-10 gap-y-3 border-b border-line py-5 lg:grid-cols-[220px_1fr]">
            <div>
              <p class="flex items-center gap-3">
                <span class="font-mono text-lg leading-none text-ink">{brickView.brick.id}</span>
                <StatusMark status={brickView.brick.status} withLabel />
              </p>
              <h2 class="mt-2 text-base font-medium tracking-tight">{brickView.brick.name}</h2>
            </div>
            <div>
              <p class="max-w-3xl text-sm leading-relaxed text-ink-soft">{brickView.brick.scope}</p>
              <p class="mt-2 max-w-3xl text-xs leading-relaxed text-ink-mute">
                做完能看到：{brickView.brick.outcome}
              </p>
              <div class="mt-3">
                <ModuleChipList modules={brickView.modules} emptyText="还没有模块登记到这块积木。" />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </BlueprintShell>
  )
}
