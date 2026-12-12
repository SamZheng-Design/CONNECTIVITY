/**
 * 登录第一步：填手机号。新号码和老号码走同一条路，新号码在第二步核对通过后自动注册。
 */
import { Button } from '../../../design/ui/Button'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { TextInput } from '../../../design/ui/TextInput'
import { SiteShell } from '../../../layouts/SiteShell'
import { RETURN_TO_PARAMETER } from '../../../platform/return-to'
import type { Visit } from '../../../platform/viewer'
import { AuthPanel } from '../components/AuthPanel'
import type { PageNotice } from '../notices'
import { AUTH_PATHS } from '../paths'

type LoginPageProps = {
  visit: Visit
  /** 登录之后回到哪里。已经核对过是本站内部的路径；没有时为 null。 */
  returnTo: string | null
  /** 上一次提交时填的手机号，出错后原样带回。 */
  phone?: string
  /** 手机号这一项的出错提示。 */
  phoneError?: string
  notice?: PageNotice | null
}

export function LoginPage(props: LoginPageProps) {
  return (
    <SiteShell title="登录" visit={props.visit}>
      <AuthPanel
        step={1}
        title="登录或注册"
        lead="用手机号加验证码登录。第一次登录的手机号会自动注册，不需要另外填资料。"
        notice={props.notice}
      >
        <form method="post" action={AUTH_PATHS.login} class="space-y-6" data-login-form="phone">
          {props.returnTo !== null && (
            <input type="hidden" name={RETURN_TO_PARAMETER} value={props.returnTo} />
          )}
          <TextInput
            name="phone"
            label="手机号"
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            maxlength={20}
            placeholder="11 位手机号"
            required
            value={props.phone}
            error={props.phoneError}
            hint="只用于登录和接收通知，不会公开。"
          />
          <Button type="submit" variant="primary" block>
            获取验证码
          </Button>
        </form>
        <p class="mt-6 flex items-start gap-2 text-xs leading-relaxed text-ink-mute">
          <SimulatedTag reason="短信验证码是模拟的" />
          <span>演示版本不会真的发出短信。验证码会直接显示在下一步的页面上。</span>
        </p>
      </AuthPanel>
    </SiteShell>
  )
}
