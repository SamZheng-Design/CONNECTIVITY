/**
 * 加载状态：
 *   Spinner   一个转动的小圆环加一句话，用在按钮旁边或一小块区域里
 *   Skeleton  几条灰色的占位横条，用在内容还没到的整块区域里，位置与将要出现的内容大致对应
 *
 * 用户在系统里关掉了动画时，两者都保持静止，文字说明仍然在。
 */

type SpinnerProps = {
  /** 正在做什么，例如“正在计算”。必须写，不能只有一个转圈。 */
  label: string
}

export function Spinner(props: SpinnerProps) {
  return (
    <span class="inline-flex items-center gap-2.5 text-xs text-ink-mute" role="status" data-loading="spinner">
      <span
        class="block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border border-line-strong border-t-ink motion-reduce:animate-none"
        aria-hidden="true"
      ></span>
      <span>{props.label}</span>
    </span>
  )
}

type SkeletonProps = {
  /** 正在加载什么。页面上不显示，读给读屏软件。 */
  label: string
  /** 占位横条的数量。默认 3。 */
  lines?: number
}

/** 各条的宽度依次取用，让占位看起来像一段长短不一的文字。 */
const LINE_WIDTHS = ['w-full', 'w-11/12', 'w-4/5', 'w-2/3'] as const

export function Skeleton(props: SkeletonProps) {
  const lines = Math.max(1, Math.floor(props.lines ?? 3))
  return (
    <div class="space-y-3" role="status" data-loading="skeleton">
      <span class="sr-only">{props.label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <span
          class={`block h-3 animate-pulse bg-sunken motion-reduce:animate-none ${LINE_WIDTHS[index % LINE_WIDTHS.length]}`}
          aria-hidden="true"
        ></span>
      ))}
    </div>
  )
}
