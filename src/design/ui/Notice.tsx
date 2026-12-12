/**
 * 提示条：页面里的一段提醒，例如“方案已更新，之前的确认已清零”。
 *
 * 四种语气靠图形标记和边框轻重区分，不靠颜色：
 *   info     空心方块、浅边框：一般说明
 *   success  实心方块、浅边框：一件事办成了
 *   warning  半实心方块、墨色边框：需要注意，但还能继续
 *   error    划线方块、墨色边框：没有办成，需要处理
 */
import type { Child } from 'hono/jsx'
import { Mark } from './Mark'
import type { MarkShape } from './Mark'
import { cx } from './shared'

export type NoticeTone = 'info' | 'success' | 'warning' | 'error'

/** 一条提示的内容：轻重、标题、可选的补充说明。各功能“办完一件事之后显示的那句话”都是这个形状。 */
export type NoticeMessage = {
  tone: NoticeTone
  title: string
  text?: string
}

type NoticeProps = {
  tone?: NoticeTone
  /** 一句话说清发生了什么。 */
  title: string
  /** 补充说明：原因、影响、下一步。 */
  children?: Child
  /** 可以做的下一步，通常是一个小按钮或链接。 */
  action?: Child
}

const SHAPE: Record<NoticeTone, MarkShape> = {
  info: 'hollow',
  success: 'solid',
  warning: 'half',
  error: 'cross'
}

const TONE_NAME: Record<NoticeTone, string> = {
  info: '说明',
  success: '已完成',
  warning: '请注意',
  error: '出错了'
}

export function Notice(props: NoticeProps) {
  const tone = props.tone ?? 'info'
  const heavy = tone === 'warning' || tone === 'error'
  return (
    <div
      class={cx(
        'flex items-start gap-3 border bg-surface px-4 py-3',
        heavy ? 'border-ink' : 'border-line-strong'
      )}
      role={tone === 'error' ? 'alert' : 'status'}
      data-notice={tone}
    >
      <span class="mt-1">
        <Mark shape={SHAPE[tone]} label={TONE_NAME[tone]} />
      </span>
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium text-ink">{props.title}</p>
        {props.children !== undefined && (
          <div class="mt-1 text-xs leading-relaxed text-ink-soft">{props.children}</div>
        )}
      </div>
      {props.action !== undefined && <div class="shrink-0">{props.action}</div>}
    </div>
  )
}
