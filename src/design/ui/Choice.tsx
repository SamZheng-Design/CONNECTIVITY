/**
 * 勾选类控件：
 *   Checkbox    一个可以勾上或取消的选项，例如“我已阅读并同意”
 *   RadioGroup  一组里只能选一个，例如收益形式、参与方式
 */
import { describedBy, FieldMessages } from './Field'
import type { FieldTexts } from './Field'
import { cx } from './shared'

const BOX = 'mt-0.5 h-4 w-4 shrink-0 accent-ink'

type ChoiceLabelProps = {
  label: string
  /** 选项下方的补充说明。 */
  description?: string
  disabled?: boolean
}

function ChoiceText(props: ChoiceLabelProps) {
  return (
    <span class="min-w-0">
      <span class={props.disabled === true ? 'text-ink-faint' : 'text-ink'}>{props.label}</span>
      {props.description !== undefined && (
        <span class="mt-0.5 block text-xs leading-relaxed text-ink-mute">{props.description}</span>
      )}
    </span>
  )
}

type CheckboxProps = ChoiceLabelProps & {
  /** 随表单提交的字段名。 */
  name: string
  /** 勾上时提交的值。默认 "on"。 */
  value?: string
  checked?: boolean
  required?: boolean
}

export function Checkbox(props: CheckboxProps) {
  return (
    <label class={cx('flex items-start gap-3 text-sm', props.disabled === true && 'cursor-not-allowed')}>
      <input
        type="checkbox"
        name={props.name}
        value={props.value ?? 'on'}
        checked={props.checked === true}
        required={props.required === true}
        disabled={props.disabled === true}
        class={BOX}
      />
      <ChoiceText label={props.label} description={props.description} disabled={props.disabled} />
    </label>
  )
}

export type RadioOption = {
  value: string
  label: string
  description?: string
  disabled?: boolean
}

type RadioGroupProps = FieldTexts & {
  /** 随表单提交的字段名。同一组共用。 */
  name: string
  options: RadioOption[]
  /** 当前选中的值。 */
  value?: string
  /** 各选项横排还是竖排。默认竖排；选项文字都很短时可以横排。 */
  layout?: 'stack' | 'inline'
}

export function RadioGroup(props: RadioGroupProps) {
  const id = `field-${props.name}`
  return (
    <fieldset
      data-field={props.error !== undefined ? 'invalid' : 'valid'}
      aria-describedby={describedBy(id, props)}
    >
      <legend class="flex items-baseline gap-2 text-xs text-ink-soft">
        <span>{props.label}</span>
        {props.required === true && <span class="text-ink-faint">必填</span>}
      </legend>
      <div
        class={cx('mt-2.5', props.layout === 'inline' ? 'flex flex-wrap gap-x-6 gap-y-2.5' : 'space-y-2.5')}
      >
        {props.options.map((option) => (
          <label
            class={cx('flex items-start gap-3 text-sm', option.disabled === true && 'cursor-not-allowed')}
          >
            <input
              type="radio"
              name={props.name}
              value={option.value}
              checked={option.value === props.value}
              required={props.required === true}
              disabled={option.disabled === true}
              class={BOX}
            />
            <ChoiceText label={option.label} description={option.description} disabled={option.disabled} />
          </label>
        ))}
      </div>
      <FieldMessages id={id} hint={props.hint} error={props.error} />
    </fieldset>
  )
}
