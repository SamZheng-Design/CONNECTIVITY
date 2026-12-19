/**
 * 量：这个项目用什么描述自己的规模。
 *
 * 这里不写死任何一个量。网球的「场地数」和演唱会的「场次」在这一块代码里没有区别，
 * 都只是一个 key 和一个 label（docs/PRE-SETTING.md 第 1.1.1 节：
 * 接一门新行业的生意不该改代码）。
 *
 * 基准值和现在的取值分开显示：拉参数试算动的是后者，前者不动，
 * 所以随时看得出相对标准假设改了多少。
 *
 * 改得了的人在每个量下面多看到两样：改现在的取值，和删掉这个量。
 * 套用来的量也一样能改能删——抄过来之后它就是这个项目自己的（DR-049）。
 */
import { Button } from '../../../design/ui/Button'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import type { QuantityView } from '../service'

/** 改和删要用的东西。不给就是只读。 */
export type QuantityEdit = {
  setPath: string
  removePath: string
  /** 按行标的出错提示，键是 `quantity-<标识>`。 */
  errors: Record<string, string>
}

type QuantityPanelProps = {
  quantities: QuantityView[]
  edit?: QuantityEdit
}

export function QuantityPanel(props: QuantityPanelProps) {
  if (props.quantities.length === 0) {
    return <p class="text-xs leading-relaxed text-ink-mute">这个项目还没有定义任何量。</p>
  }
  const edit = props.edit
  return (
    <dl class="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3" data-block="model/QuantityPanel">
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
          {edit !== undefined && (
            <dd class="mt-3 flex flex-wrap items-end gap-2" data-quantity-edit={quantity.key}>
              <form method="post" action={edit.setPath} class="flex items-end gap-2">
                <input type="hidden" name="key" value={quantity.key} />
                <div class="w-24">
                  <TextInput
                    name="value"
                    id={`quantity-set-${quantity.key}`}
                    label={`改${quantity.label}`}
                    value={String(quantity.currentValue)}
                    inputmode="numeric"
                    error={edit.errors[`quantity-${quantity.key}`]}
                  />
                </div>
                <Button type="submit" size="sm" variant="quiet">
                  改
                </Button>
              </form>
              <form method="post" action={edit.removePath}>
                <input type="hidden" name="key" value={quantity.key} />
                <Button type="submit" size="sm" variant="quiet">
                  删除
                </Button>
              </form>
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}
