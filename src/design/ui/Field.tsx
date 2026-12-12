/**
 * 表单项的外框：名称、输入控件、填写说明、出错提示。
 *
 * 负责：把这四样按固定的位置排好，并把说明和出错提示与控件关联起来，读屏软件能连着读出来。
 * 不负责：输入控件本身（见 TextInput、Textarea、Select、Choice）。
 *
 * 出错不靠颜色表示：控件的边框加重，提示文字前面有一个划线的方块。
 */
import type { Child } from 'hono/jsx'
import { Mark } from './Mark'
import { cx } from './shared'

/** 每种输入控件都有的几项。 */
export type FieldTexts = {
  /** 这一项的名称。 */
  label: string
  /** 填写说明：格式、范围、用途。 */
  hint?: string
  /** 出错提示。有值时这一项按出错显示。写清哪里不对、怎么改。 */
  error?: string
  /** 是否必填。 */
  required?: boolean
}

/** 控件的 id。不指定时按字段名生成。 */
export function controlId(name: string, id?: string): string {
  return id ?? `field-${name}`
}

/**
 * 控件应当关联的说明文字的 id，写进控件的 aria-describedby。
 * @returns 没有说明也没有出错提示时返回 undefined
 */
export function describedBy(id: string, texts: Pick<FieldTexts, 'hint' | 'error'>): string | undefined {
  const ids = [
    texts.error !== undefined ? `${id}-error` : null,
    texts.hint !== undefined ? `${id}-hint` : null
  ].filter((value): value is string => value !== null)
  return ids.length === 0 ? undefined : ids.join(' ')
}

type ControlState = {
  invalid?: boolean
  disabled?: boolean
  /** 只读：值看得清，但底色是凹陷的，让人一眼看出这里不能改。 */
  readonly?: boolean
}

const CONTROL_BASE = 'block w-full min-w-0 border px-3 text-sm transition-colors placeholder:text-ink-faint'

/** 输入框、多行输入、下拉选择共用的外观。 */
export function controlClass(state: ControlState = {}): string {
  if (state.disabled === true) {
    return cx(CONTROL_BASE, 'cursor-not-allowed border-line bg-sunken text-ink-faint')
  }
  if (state.readonly === true) {
    return cx(CONTROL_BASE, 'cursor-default border-line-strong bg-sunken text-ink')
  }
  return cx(
    CONTROL_BASE,
    'bg-surface text-ink',
    state.invalid === true
      ? 'border-ink ring-1 ring-ink ring-inset'
      : 'border-line-strong hover:border-ink-mute'
  )
}

type FieldMessagesProps = Pick<FieldTexts, 'hint' | 'error'> & {
  id: string
}

/** 控件下方的出错提示和填写说明。两样都没有时不输出任何东西。 */
export function FieldMessages(props: FieldMessagesProps) {
  return (
    <>
      {props.error !== undefined && (
        <p id={`${props.id}-error`} class="mt-1.5 flex items-start gap-2 text-xs leading-relaxed text-ink">
          <span class="mt-1">
            <Mark shape="cross" />
          </span>
          <span>{props.error}</span>
        </p>
      )}
      {props.hint !== undefined && (
        <p id={`${props.id}-hint`} class="mt-1.5 text-xs leading-relaxed text-ink-mute">
          {props.hint}
        </p>
      )}
    </>
  )
}

type FieldFrameProps = FieldTexts & {
  /** 控件的 id，名称标签通过它指向控件。 */
  id: string
  children?: Child
}

export function FieldFrame(props: FieldFrameProps) {
  return (
    <div data-field={props.error !== undefined ? 'invalid' : 'valid'}>
      <label for={props.id} class="flex items-baseline gap-2 text-xs text-ink-soft">
        <span>{props.label}</span>
        {props.required === true && <span class="text-ink-faint">必填</span>}
      </label>
      <div class="mt-1.5">{props.children}</div>
      <FieldMessages id={props.id} hint={props.hint} error={props.error} />
    </div>
  )
}
