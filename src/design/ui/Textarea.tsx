/**
 * 多行输入框，自带名称、填写说明和出错提示。用于项目背景、备注、帖子正文这类成段的文字。
 */
import { controlClass, controlId, describedBy, FieldFrame } from './Field'
import type { FieldTexts } from './Field'
import { cx, pickPassThrough } from './shared'
import type { PassThroughAttributes } from './shared'

type TextareaProps = FieldTexts &
  PassThroughAttributes & {
    /** 随表单提交的字段名。 */
    name: string
    /** 控件的 id。同一页有两个同名字段时才需要指定。 */
    id?: string
    value?: string
    placeholder?: string
    /** 初始显示几行。默认 4 行，用户可以向下拉高。 */
    rows?: number
    disabled?: boolean
    readonly?: boolean
    maxlength?: number
  }

export function Textarea(props: TextareaProps) {
  const id = controlId(props.name, props.id)
  const invalid = props.error !== undefined
  return (
    <FieldFrame id={id} label={props.label} hint={props.hint} error={props.error} required={props.required}>
      <textarea
        id={id}
        name={props.name}
        rows={props.rows ?? 4}
        placeholder={props.placeholder}
        required={props.required === true}
        disabled={props.disabled === true}
        readonly={props.readonly === true}
        maxlength={props.maxlength}
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={describedBy(id, props)}
        class={cx(
          controlClass({ invalid, disabled: props.disabled, readonly: props.readonly }),
          'resize-y py-2.5 leading-relaxed'
        )}
        {...pickPassThrough(props)}
      >
        {props.value ?? ''}
      </textarea>
    </FieldFrame>
  )
}
