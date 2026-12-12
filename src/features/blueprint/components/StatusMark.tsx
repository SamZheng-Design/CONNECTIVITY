/**
 * 建设状态的标记。
 *
 * 实心方块：已建成。半实心方块：建设中。空心方块：待建。
 * 只用形状区分，不依赖颜色，换肤后依然成立。
 */
import { Mark } from '../../../design/ui/Mark'
import type { MarkShape } from '../../../design/ui/Mark'
import type { BuildStatus } from '../registry'

/** 各状态的中文名，全工程图统一用这里的叫法。 */
export const STATUS_LABEL: Record<BuildStatus, string> = {
  built: '已建成',
  building: '建设中',
  planned: '待建'
}

/** 各状态用哪种形状。形状本身的画法在通用组件 Mark 里，全站一致。 */
const STATUS_SHAPE: Record<BuildStatus, MarkShape> = {
  built: 'solid',
  building: 'half',
  planned: 'faint'
}

type StatusMarkProps = {
  status: BuildStatus
  /** 是否在方块后面显示文字。默认不显示。 */
  withLabel?: boolean
}

export function StatusMark(props: StatusMarkProps) {
  const label = STATUS_LABEL[props.status]
  return (
    <span class="inline-flex shrink-0 items-center gap-2" title={label}>
      <Mark shape={STATUS_SHAPE[props.status]} />
      {props.withLabel === true ? (
        <span class="text-xs text-ink-soft">{label}</span>
      ) : (
        <span class="sr-only">{label}</span>
      )}
    </span>
  )
}
