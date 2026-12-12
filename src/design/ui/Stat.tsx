/**
 * 关键数字：一个大号的数，下面一行说明它是什么。
 *
 * 用在页面顶部的概要、项目卡片的主数字、Track record 的累计数据上。
 * 数字本身由调用方传入：金额传 <Money />，其余传文字。
 */
import type { Child } from 'hono/jsx'

type StatProps = {
  /** 这个数是什么。 */
  label: string
  /** 数字本身。 */
  value: Child
  /** 说明下方的补充，例如口径或截止时间。 */
  note?: string
}

/**
 * 文档里的顺序是“名称、数字、补充”，符合键值列表的规范；
 * 显示时把数字排到最上面，靠 order 调整，不改文档顺序。
 */
export function Stat(props: StatProps) {
  return (
    <div class="flex flex-col" data-stat>
      <dt class="order-2 mt-2 text-xs text-ink-mute">{props.label}</dt>
      <dd class="order-1 font-mono text-2xl leading-none text-ink tabular-nums">{props.value}</dd>
      {props.note !== undefined && (
        <dd class="order-3 mt-1 text-xs leading-relaxed text-ink-faint">{props.note}</dd>
      )}
    </div>
  )
}

type StatGroupProps = {
  /** 这一组数字说的是什么，读给看不见版面的人听。 */
  label: string
  children?: Child
}

/** 一组关键数字。手机上两列，宽屏上自动排成一行。 */
export function StatGroup(props: StatGroupProps) {
  return (
    <dl class="grid grid-cols-2 gap-x-8 gap-y-6 sm:flex sm:flex-wrap sm:gap-x-12" aria-label={props.label}>
      {props.children}
    </dl>
  )
}
