/**
 * 登录第二步：填验证码。核对通过就登录；这个手机号第一次登录时同时完成注册。
 *
 * 验证码已经不能用（用过、被新的取代、过期、试错次数用完）时不显示表单，
 * 说明原因，并给出重新获取的入口。
 */
import { Button, ButtonLink } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import { SimulatedRegion } from '../../../design/ui/Simulated'
import { TextInput } from '../../../design/ui/TextInput'
import { SiteShell } from '../../../layouts/SiteShell'
import { RETURN_TO_PARAMETER, withReturnTo } from '../../../platform/return-to'
import type { Visit } from '../../../platform/viewer'
import { AuthPanel } from '../components/AuthPanel'
import { AUTH_PATHS } from '../paths'
import { LOGIN_CODE_LENGTH } from '../schema'
import type { ClosedState, LoginChallenge } from '../service'

type LoginCodePageProps = {
  visit: Visit
  /** 登录之后回到哪里。已经核对过是本站内部的路径；没有时为 null。 */
  returnTo: string | null
  challenge: LoginChallenge
  /** 验证码这一项的出错提示。 */
  codeError?: string
}

const CLOSED_TITLE: Record<ClosedState, string> = {
  used: '这个验证码已经用过了。',
  revoked: '这个验证码已经被新的验证码取代。',
  expired: '这个验证码已经过期。',
  exhausted: '这个验证码的试错次数已经用完。'
}

export function LoginCodePage(props: LoginCodePageProps) {
  const { challenge } = props
  const restartHref = withReturnTo(AUTH_PATHS.login, props.returnTo)
  const simulated = challenge.simulatedCode !== null
  return (
    <SiteShell title="输入验证码" visit={props.visit}>
      <AuthPanel
        step={2}
        title="输入验证码"
        lead={
          simulated
            ? `手机号 ${challenge.phoneMasked}。演示版本不发短信，验证码显示在下方。`
            : `手机号 ${challenge.phoneMasked}。`
        }
      >
        {challenge.state === 'open' ? (
          <div class="space-y-6">
            {challenge.simulatedCode !== null && (
              <SimulatedRegion note="短信验证码是模拟的：没有任何短信发出，验证码直接显示在这里。">
                <p class="text-xs text-ink-mute">本次验证码</p>
                <p class="mt-1 font-mono text-2xl tracking-[0.3em] text-ink" data-simulated-code>
                  {challenge.simulatedCode}
                </p>
              </SimulatedRegion>
            )}
            <form method="post" action={AUTH_PATHS.loginCode} class="space-y-6" data-login-form="code">
              <input type="hidden" name="id" value={challenge.id} />
              {props.returnTo !== null && (
                <input type="hidden" name={RETURN_TO_PARAMETER} value={props.returnTo} />
              )}
              <TextInput
                name="code"
                label="验证码"
                inputmode="numeric"
                autocomplete="one-time-code"
                maxlength={LOGIN_CODE_LENGTH + 4}
                placeholder={`${LOGIN_CODE_LENGTH} 位数字`}
                required
                error={props.codeError}
                hint={`还可以试 ${challenge.attemptsLeft} 次。`}
              />
              <Button type="submit" variant="primary" block>
                登录
              </Button>
            </form>
            <p class="text-xs text-ink-mute">
              <a href={restartHref} class="underline underline-offset-4 hover:text-ink">
                换一个手机号，或重新获取验证码
              </a>
            </p>
          </div>
        ) : (
          <div data-login-closed={challenge.state}>
            <Notice
              tone="warning"
              title={CLOSED_TITLE[challenge.state]}
              action={
                <ButtonLink href={restartHref} size="sm">
                  重新获取验证码
                </ButtonLink>
              }
            >
              请重新获取一个验证码再登录。
            </Notice>
          </div>
        )}
      </AuthPanel>
    </SiteShell>
  )
}
