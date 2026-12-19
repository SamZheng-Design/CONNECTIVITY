/**
 * 模板给一个角色的默认数：固定报酬和债权是金额，收入分成是比例，股权是权重。
 *
 * 模板可以不给。不给时写「由发起方定」，不写 0：
 * 0 元是一个确定的数，而「模板没给」的意思是这一项要发起方自己谈（同核心规则 R10 的道理）。
 */
import { Money } from '../../../design/ui/Money'
import { ROLE_BASE_LABELS } from '../labels'
import type { RoleView } from '../service'

function NotGiven() {
  return (
    <span class="text-xs text-ink-mute" data-role-default="none">
      由发起方定
    </span>
  )
}

export function RoleDefault(props: { role: RoleView }) {
  const role = props.role
  if (role.reward === 'fixed' || role.reward === 'debt') {
    return role.amountCents === null ? <NotGiven /> : <Money cents={role.amountCents} />
  }
  if (role.reward === 'revenue_share') {
    if (role.perMille === null) {
      return <NotGiven />
    }
    return (
      <span class="font-mono text-sm tabular-nums">
        {(role.perMille / 10).toFixed(1)}%
        {role.base !== null && (
          <span class="ml-1 font-sans text-xs text-ink-mute">× {ROLE_BASE_LABELS[role.base]}</span>
        )}
      </span>
    )
  }
  return role.weight === null ? (
    <NotGiven />
  ) : (
    <span class="text-xs text-ink-soft">分剩下的，权重 {role.weight}</span>
  )
}
