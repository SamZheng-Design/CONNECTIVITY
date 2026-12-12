/**
 * 认证级别的说明：三个级别各自的条件、从这一级起能做的事，以及当前身份走到了哪一级。
 */
import { Mark } from '../../../design/ui/Mark'
import { Tag } from '../../../design/ui/Tag'
import type { LevelStep } from '../service'

type LevelGuideProps = {
  levels: LevelStep[]
}

export function LevelGuide(props: LevelGuideProps) {
  return (
    <ol class="border-t border-line" data-block="verification/LevelGuide">
      {props.levels.map((step) => (
        <li
          class="flex items-start gap-3 border-b border-line py-3.5"
          data-level={step.level}
          data-level-reached={step.reached ? 'true' : 'false'}
        >
          <span class="mt-1">
            <Mark shape={step.reached ? 'solid' : 'hollow'} label={step.reached ? '已达到' : '未达到'} />
          </span>
          <div class="min-w-0">
            <p class="flex flex-wrap items-center gap-2 text-sm text-ink">
              {step.label}
              {step.current && <Tag variant="solid">当前</Tag>}
            </p>
            <p class="mt-1.5 text-xs text-ink-mute">条件：{step.condition}</p>
            <p class="mt-1 text-xs leading-relaxed text-ink-soft">可以做：{step.actions.join('、')}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
