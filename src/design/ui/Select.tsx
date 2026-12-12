/**
 * 下拉选择，自带名称、填写说明和出错提示。
 *
 * 选项在七八个以内、并且需要一眼看全时，用单选组（Choice.tsx 里的 RadioGroup）更合适。
 */
import { controlClass, controlId, describedBy, FieldFrame } from './Field'
import type { FieldTexts } from './Field'
import { cx, pickPassThrough } from './shared'
import type { PassThroughAttributes } from './shared'

export type SelectOption = {
  value: string
  label: string
  disabled?: boolean
}

type SelectProps = FieldTexts &
  PassThroughAttributes & {
    /** 随表单提交的字段名。 */
    name: string
    /** 控件的 id。同一页有两个同名字段时才需要指定。 */
    id?: string
    options: SelectOption[]
    /** 当前选中的值。 */
    value?: string
    /** 还没选时显示的话，例如“请选择”。它本身不能被选中。 */
    placeholder?: string
    disabled?: boolean
  }

export function Select(props: SelectProps) {
  const id = controlId(props.name, props.id)
  const invalid = props.error !== undefined
  const nothingSelected = props.value === undefined || props.value === ''
  return (
    <FieldFrame id={id} label={props.label} hint={props.hint} error={props.error} required={props.required}>
      <div class="relative">
        <select
          id={id}
          name={props.name}
          required={props.required === true}
          disabled={props.disabled === true}
          aria-invalid={invalid ? 'true' : undefined}
          aria-describedby={describedBy(id, props)}
          class={cx(controlClass({ invalid, disabled: props.disabled }), 'h-10 appearance-none pr-9')}
          {...pickPassThrough(props)}
        >
          {props.placeholder !== undefined && (
            <option value="" disabled selected={nothingSelected}>
              {props.placeholder}
            </option>
          )}
          {props.options.map((option) => (
            <option
              value={option.value}
              disabled={option.disabled === true}
              selected={option.value === props.value}
            >
              {option.label}
            </option>
          ))}
        </select>
        <svg
          class="pointer-events-none absolute right-3 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-mute"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          aria-hidden="true"
        >
          <path d="M2 4.5l4 4 4-4" />
        </svg>
      </div>
    </FieldFrame>
  )
}
