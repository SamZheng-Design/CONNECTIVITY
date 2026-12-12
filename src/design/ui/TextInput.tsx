/**
 * 单行输入框，自带名称、填写说明和出错提示。
 *
 * 前后可以各带一段固定的文字，例如前面的“¥”、后面的“万元”“%”，
 * 用来写明单位，避免用户不知道该填元还是万元。
 */
import { controlClass, controlId, describedBy, FieldFrame } from './Field'
import type { FieldTexts } from './Field'
import { cx, pickPassThrough } from './shared'
import type { PassThroughAttributes } from './shared'

type TextInputProps = FieldTexts &
  PassThroughAttributes & {
    /** 随表单提交的字段名。 */
    name: string
    /** 控件的 id。同一页有两个同名字段时才需要指定。 */
    id?: string
    type?: 'text' | 'tel' | 'email' | 'password' | 'search' | 'number'
    value?: string
    placeholder?: string
    disabled?: boolean
    readonly?: boolean
    /** 手机上弹出哪种键盘。 */
    inputmode?: 'text' | 'tel' | 'email' | 'numeric' | 'decimal' | 'search'
    /** 浏览器自动填充的提示，例如 tel、one-time-code。 */
    autocomplete?: string
    maxlength?: number
    /** 输入框前面的固定文字。 */
    prefix?: string
    /** 输入框后面的固定文字。 */
    suffix?: string
  }

const AFFIX = 'flex h-10 shrink-0 items-center border border-line-strong bg-sunken px-3 text-sm text-ink-mute'

export function TextInput(props: TextInputProps) {
  const id = controlId(props.name, props.id)
  const invalid = props.error !== undefined
  const input = (
    <input
      id={id}
      name={props.name}
      type={props.type ?? 'text'}
      value={props.value}
      placeholder={props.placeholder}
      required={props.required === true}
      disabled={props.disabled === true}
      readonly={props.readonly === true}
      inputmode={props.inputmode}
      autocomplete={props.autocomplete}
      maxlength={props.maxlength}
      aria-invalid={invalid ? 'true' : undefined}
      aria-describedby={describedBy(id, props)}
      class={cx(controlClass({ invalid, disabled: props.disabled, readonly: props.readonly }), 'h-10')}
      {...pickPassThrough(props)}
    />
  )
  const hasAffix = props.prefix !== undefined || props.suffix !== undefined
  return (
    <FieldFrame id={id} label={props.label} hint={props.hint} error={props.error} required={props.required}>
      {hasAffix ? (
        <div class="flex">
          {props.prefix !== undefined && <span class={cx(AFFIX, 'border-r-0')}>{props.prefix}</span>}
          {input}
          {props.suffix !== undefined && <span class={cx(AFFIX, 'border-l-0')}>{props.suffix}</span>}
        </div>
      ) : (
        input
      )}
    </FieldFrame>
  )
}
