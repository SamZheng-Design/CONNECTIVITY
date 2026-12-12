/**
 * “示意”的标注。全站只有这一种样式：斜纹。
 *
 * 凡是模拟的环节（短信验证码、实名认证、电子签、支付与项目账户、示意经营数据、预置的生成结果），
 * 界面上都要用这里的组件标出来，不能让人把它当成真实发生的事。
 *   SimulatedTag     一枚小标签，贴在标题或数字旁边
 *   SimulatedRegion  把一整块内容框起来，顶上写明这一块模拟的是什么
 */
import type { Child } from 'hono/jsx'

type SimulatedTagProps = {
  /** 鼠标停留时显示的补充说明：具体模拟了什么。 */
  reason?: string
}

export function SimulatedTag(props: SimulatedTagProps) {
  return (
    <span
      class="hatch inline-flex shrink-0 border border-line-strong p-[3px] align-middle"
      title={props.reason}
      data-simulated="tag"
    >
      <span class="bg-surface px-1.5 text-[11px] leading-4 whitespace-nowrap text-ink-soft">示意</span>
    </span>
  )
}

type SimulatedRegionProps = {
  /** 这一块模拟的是什么，以及真实情况下会怎样。写给用户看。 */
  note: string
  children?: Child
}

export function SimulatedRegion(props: SimulatedRegionProps) {
  return (
    <div class="border border-line-strong" data-simulated="region">
      <div class="hatch flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-strong px-3 py-2">
        <SimulatedTag />
        <span class="bg-canvas px-1.5 text-xs leading-5 text-ink-soft">{props.note}</span>
      </div>
      <div class="bg-surface p-4">{props.children}</div>
    </div>
  )
}
