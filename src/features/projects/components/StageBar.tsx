/**
 * 阶段条：项目走到哪一步了，接下来是什么。
 *
 * 主线八步横排，当前那一步标出来；走过的是实心，没到的是浅空心。
 * 已终止的项目不在主线上，单独显示一条说明和终止原因。
 */
import { Mark } from '../../../design/ui/Mark'
import { Notice } from '../../../design/ui/Notice'
import { cx } from '../../../design/ui/shared'
import { MAIN_LINE, STAGE_LABELS, STAGE_SUMMARIES, stepOf } from '../../../domain/lifecycle'
import type { ProjectStage } from '../../../domain/lifecycle'

type StageBarProps = {
  stage: ProjectStage
  /** 终止原因。没终止时为 null。 */
  terminatedReason: string | null
}

export function StageBar(props: StageBarProps) {
  if (props.stage === 'terminated') {
    return (
      <div data-block="projects/StageBar" data-stage="terminated">
        <Notice tone="error" title="这个项目已经终止。">
          {props.terminatedReason ?? '没有写明原因。'}
          <span class="mt-1 block text-ink-mute">记录保留、可查，不再接受任何操作。</span>
        </Notice>
      </div>
    )
  }

  const current = stepOf(props.stage) ?? 1
  return (
    <div data-block="projects/StageBar" data-stage={props.stage}>
      <ol class="scrollbar-none flex gap-x-6 overflow-x-auto border-b border-line pb-3">
        {MAIN_LINE.map((stage, index) => {
          const step = index + 1
          const passed = step < current
          const here = step === current
          return (
            <li
              class="flex shrink-0 items-center gap-2 text-xs whitespace-nowrap"
              data-stage-step={stage}
              aria-current={here ? 'step' : undefined}
            >
              <Mark shape={passed ? 'solid' : here ? 'half' : 'faint'} />
              <span class={cx(here ? 'font-medium text-ink' : passed ? 'text-ink-soft' : 'text-ink-faint')}>
                {STAGE_LABELS[stage]}
              </span>
            </li>
          )
        })}
      </ol>
      <p class="mt-3 max-w-2xl text-xs leading-relaxed text-ink-mute">{STAGE_SUMMARIES[props.stage]}</p>
    </div>
  )
}
