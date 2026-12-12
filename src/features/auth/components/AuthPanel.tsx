/**
 * 登录流程的版面：一个窄栏，上面写这是第几步、这一步做什么，下面是表单。
 * 登录的两步共用它，所以两步看起来是同一件事的前后两页。
 */
import type { Child } from 'hono/jsx'
import { Notice } from '../../../design/ui/Notice'
import type { PageNotice } from '../notices'

type AuthPanelProps = {
  /** 第几步。登录一共两步。 */
  step: 1 | 2
  title: string
  /** 标题下面的一段说明。 */
  lead: string
  /** 标题上方的提示，例如“已退出登录”“请求得太频繁”。 */
  notice?: PageNotice | null
  children?: Child
}

const STEP_COUNT = 2

export function AuthPanel(props: AuthPanelProps) {
  return (
    <div class="mx-auto max-w-md pt-4" data-block="auth/AuthPanel">
      {props.notice !== undefined && props.notice !== null && (
        <div class="mb-8" data-page-notice>
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}
      <p class="font-mono text-xs text-ink-mute">
        第 {props.step} 步，共 {STEP_COUNT} 步
      </p>
      <h1 class="mt-2 text-title font-medium tracking-tight">{props.title}</h1>
      <p class="mt-3 text-sm leading-relaxed text-ink-soft">{props.lead}</p>
      <div class="mt-8">{props.children}</div>
    </div>
  )
}
