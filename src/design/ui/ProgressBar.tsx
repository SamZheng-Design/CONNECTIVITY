/**
 * 进度条：一件事完成了多少。
 *
 * 用在成局进度（已确认的角色占全部角色的比例）、募资进度、到位进度上。
 * 进度的数字始终同时用文字写出来，不让人只靠条的长短去估。
 */

type ProgressBarProps = {
  /** 这条进度说的是什么，例如“成局进度”。 */
  label: string
  /** 已完成的量。 */
  value: number
  /** 总量。 */
  max: number
  /** 条的右侧显示的文字。默认显示百分比；可以改成“3 / 5 个角色”这类更具体的说法。 */
  figure?: string
}

/**
 * 算出完成的百分比，取整，并限制在 0 到 100 之间。
 * 总量不是正数时算作 0：没有目标就谈不上进度。
 */
export function progressPercent(value: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(value)) {
    return 0
  }
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)))
}

export function ProgressBar(props: ProgressBarProps) {
  const percent = progressPercent(props.value, props.max)
  return (
    <div data-progress={percent}>
      <div class="flex items-baseline justify-between gap-4 text-xs">
        <span class="text-ink-mute">{props.label}</span>
        <span class="font-mono text-ink tabular-nums">{props.figure ?? `${percent}%`}</span>
      </div>
      <div
        class="mt-2 h-1.5 bg-sunken"
        role="progressbar"
        aria-label={props.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div class="h-full bg-ink" style={`width: ${percent}%`}></div>
      </div>
    </div>
  )
}
