/**
 * 量：这个项目用什么描述自己的规模。
 *
 * 这里不写死任何一个量。网球的「场地数」和演唱会的「场次」在这一块代码里没有区别，
 * 都只是一个 key 和一个 label（docs/PRE-SETTING.md 第 1.1.1 节：
 * 接一门新行业的生意不该改代码）。
 *
 * 基准值和现在的取值分开显示：拉参数试算动的是后者，前者不动，
 * 所以随时看得出相对标准假设改了多少。
 */
import { Tag } from '../../../design/ui/Tag'
import type { QuantityView } from '../service'

type QuantityPanelProps = {
  quantities: QuantityView[]
}

export function QuantityPanel(props: QuantityPanelProps) {
  if (props.quantities.length === 0) {
    return <p class="text-xs leading-relaxed text-ink-mute">这个项目还没有定义任何量。</p>
  }
  return (
    <dl class="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3" data-block="model/QuantityPanel">
      {props.quantities.map((quantity) => (
        <div data-quantity={quantity.key}>
          <dt class="text-xs text-ink-mute">{quantity.label}</dt>
          <dd class="mt-1 flex items-baseline gap-2">
            <span class="font-mono text-lg leading-none text-ink tabular-nums">{quantity.currentValue}</span>
            {quantity.unit !== '' && <span class="text-xs text-ink-mute">{quantity.unit}</span>}
            {quantity.changed && <Tag variant="soft">改过</Tag>}
          </dd>
          {quantity.changed && (
            <dd class="mt-1 font-mono text-xs text-ink-faint tabular-nums">基准 {quantity.baseValue}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}
