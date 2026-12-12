/**
 * 协作怎样进行：按先后排开的几步，每步一个序号、一个名称、一段说明。
 * 手机宽度下排成一列，宽屏排成两列。
 */
import type { HomeStep } from '../service'

type CollaborationStepsProps = {
  steps: HomeStep[]
}

export function CollaborationSteps(props: CollaborationStepsProps) {
  return (
    <ol class="grid gap-px border border-line bg-line sm:grid-cols-2" data-block="home/CollaborationSteps">
      {props.steps.map((step) => (
        <li class="bg-surface p-5" data-home-step={String(step.number)}>
          <p class="font-mono text-xs text-ink-mute">{String(step.number).padStart(2, '0')}</p>
          <p class="mt-2 text-sm font-medium text-ink">{step.title}</p>
          <p class="mt-2 text-xs leading-relaxed text-ink-soft">{step.text}</p>
        </li>
      ))}
    </ol>
  )
}
