/**
 * 一个模板版本的规模项：这门生意用什么描述规模。
 *
 * 这里不写死任何一个规模项。网球的「场地数」和演唱会的「场次」在这一块代码里没有区别，
 * 都只是一个标识和一个名字（docs/PRE-SETTING.md 第 1.1.1 节）。
 */
import type { QuantityView } from '../service'

type QuantityListProps = {
  quantities: QuantityView[]
}

export function QuantityList(props: QuantityListProps) {
  if (props.quantities.length === 0) {
    return (
      <p class="text-xs leading-relaxed text-ink-mute" data-block="library/QuantityList">
        这一版没有定义规模项：每一项参数都不随规模变。
      </p>
    )
  }
  return (
    <dl class="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4" data-block="library/QuantityList">
      {props.quantities.map((quantity) => (
        <div data-quantity={quantity.key}>
          <dt class="text-xs text-ink-mute">{quantity.label}</dt>
          <dd class="mt-1 flex items-baseline gap-2">
            <span class="font-mono text-lg leading-none text-ink tabular-nums">{quantity.value}</span>
            {quantity.unit !== '' && <span class="text-xs text-ink-mute">{quantity.unit}</span>}
          </dd>
          <dd class="mt-1 font-mono text-xs text-ink-faint">{quantity.key}</dd>
        </div>
      ))}
    </dl>
  )
}
