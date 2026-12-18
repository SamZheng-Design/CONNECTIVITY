/**
 * 认证页上“开户”那一块：可以办时给一个按钮，不能办时说清原因。
 *
 * 开户现在是模拟的，所以办理的按钮整块用“示意”框起来：
 * 看演示的人不能以为平台真的替他在电子签服务商和支付机构那里开了户。
 */
import { Button } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeTone } from '../../../design/ui/Notice'
import { SimulatedRegion } from '../../../design/ui/Simulated'
import { RETURN_TO_PARAMETER } from '../../../platform/return-to'
import type { OnboardingBlock, OnboardingState } from '../onboard.service'
import { VERIFY_PATHS } from '../paths'

type OnboardPanelProps = {
  state: OnboardingState
  /** 当前身份的名称。 */
  subjectName: string
  /** 办完之后回到哪里。已经核对过是站内路径；没有时为 null。 */
  returnTo: string | null
}

/** 不能办的时候，每种原因各说什么。 */
const BLOCKED: Record<OnboardingBlock, { tone: NoticeTone; title: string; text: string }> = {
  unverified: {
    tone: 'info',
    title: '先完成上面的认证，再办开户。',
    text: '级别一级一级升：已实名之后，这里会出现办理开户的入口。'
  },
  done: {
    tone: 'success',
    title: '已经开户。',
    text: '签约、出资、收款都可以做了。'
  },
  operator: {
    tone: 'warning',
    title: '只有管理员可以替这家企业办理开户。',
    text: '你是这家企业的经办人。请联系这家企业的管理员办理。'
  },
  unavailable: {
    tone: 'warning',
    title: '开户现在办不了。',
    text: '真实的电子签和支付机构开户流程还没有接入。'
  }
}

export function OnboardPanel(props: OnboardPanelProps) {
  const { state, returnTo } = props
  if (state.block === null) {
    return (
      <div class="max-w-3xl" data-onboard-state="open">
        <SimulatedRegion note="开户是模拟的：没有联系电子签服务商，也没有联系支付机构，点一下即视为办完。真实情况下，要在他们那边完成人脸识别和绑卡。">
          <p class="text-sm leading-relaxed text-ink-soft">
            给“{props.subjectName}”办理电子签和支付机构开户。办完之后，这个身份升为“已开户”，
            可以签约、出资、收款。
          </p>
          <form method="post" action={VERIFY_PATHS.onboard} class="mt-4" data-verify-form="onboard">
            {returnTo !== null && <input type="hidden" name={RETURN_TO_PARAMETER} value={returnTo} />}
            <Button type="submit" variant="primary" data-verify-onboard>
              办理开户
            </Button>
          </form>
        </SimulatedRegion>
      </div>
    )
  }
  const message = BLOCKED[state.block]
  return (
    <div class="max-w-3xl" data-onboard-state={state.block}>
      <Notice tone={message.tone} title={message.title}>
        {message.text}
      </Notice>
    </div>
  )
}
