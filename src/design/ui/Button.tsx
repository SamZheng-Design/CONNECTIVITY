/**
 * 按钮。两种元素、一套外观：
 *   Button      触发一个动作（提交表单、打开面板）
 *   ButtonLink  去另一个页面，外观与按钮相同
 *
 * 三种轻重：primary 是页面上最主要的那一个动作，一屏最多一个；
 * secondary 是次要动作；quiet 是不抢眼的文字动作。
 */
import type { Child } from 'hono/jsx'
import { cx, pickPassThrough } from './shared'
import type { PassThroughAttributes } from './shared'

export type ButtonVariant = 'primary' | 'secondary' | 'quiet'
export type ButtonSize = 'md' | 'sm'

type ButtonAppearance = {
  /** 轻重。默认 secondary。 */
  variant?: ButtonVariant
  /** 尺寸。默认 md。 */
  size?: ButtonSize
  /** 是否撑满所在容器的宽度。 */
  block?: boolean
  /** 是否不可用。 */
  disabled?: boolean
  /** 是否正在处理中。处理中的按钮不能再点，外观变淡，并告诉读屏软件它在忙。 */
  busy?: boolean
}

const BASE =
  'inline-flex items-center justify-center gap-2 border font-medium whitespace-nowrap transition-colors select-none aria-busy:cursor-progress aria-busy:opacity-60'

const SIZE: Record<ButtonSize, string> = {
  md: 'h-10 px-5 text-sm',
  sm: 'h-8 px-3 text-xs'
}

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border-ink bg-ink text-inverse hover:border-ink-soft hover:bg-ink-soft',
  secondary: 'border-ink text-ink hover:bg-ink hover:text-inverse',
  quiet: 'border-transparent text-ink-soft underline-offset-4 hover:text-ink hover:underline'
}

const DISABLED: Record<ButtonVariant, string> = {
  primary: 'cursor-not-allowed border-line bg-sunken text-ink-faint',
  secondary: 'cursor-not-allowed border-line text-ink-faint',
  quiet: 'cursor-not-allowed border-transparent text-ink-faint'
}

/**
 * 按钮外观对应的 class。
 * 单独给出，是为了让交互块在浏览器里新建按钮时也能用同一套外观。
 */
export function buttonClass(appearance: ButtonAppearance = {}): string {
  const variant = appearance.variant ?? 'secondary'
  return cx(
    BASE,
    SIZE[appearance.size ?? 'md'],
    appearance.disabled === true && appearance.busy !== true ? DISABLED[variant] : VARIANT[variant],
    appearance.block === true && 'w-full'
  )
}

type ButtonProps = ButtonAppearance &
  PassThroughAttributes & {
    /** 默认 button。放在表单里要提交时写 submit。 */
    type?: 'button' | 'submit'
    /** 随表单提交的字段名和值。 */
    name?: string
    value?: string
    children?: Child
  }

export function Button(props: ButtonProps) {
  return (
    <button
      type={props.type ?? 'button'}
      class={buttonClass(props)}
      disabled={props.disabled === true || props.busy === true}
      aria-busy={props.busy === true ? 'true' : undefined}
      name={props.name}
      value={props.value}
      {...pickPassThrough(props)}
    >
      {props.children}
    </button>
  )
}

type ButtonLinkProps = Omit<ButtonAppearance, 'busy'> &
  PassThroughAttributes & {
    href: string
    children?: Child
  }

/**
 * 外观是按钮的链接。
 * 不可用时输出的不是链接，而是一段带“不可用”说明的文字：不留点了没反应或者点了报错的入口。
 */
export function ButtonLink(props: ButtonLinkProps) {
  if (props.disabled === true) {
    return (
      <span class={buttonClass(props)} role="link" aria-disabled="true" {...pickPassThrough(props)}>
        {props.children}
      </span>
    )
  }
  return (
    <a href={props.href} class={buttonClass(props)} {...pickPassThrough(props)}>
      {props.children}
    </a>
  )
}
