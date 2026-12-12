/**
 * 一家企业的代表名单，以及授权和撤销经办人。只在当前身份是企业时显示。
 *
 * 管理员可以授权和撤销经办人；经办人只能看名单。企业通过认证之前不能授权经办人。
 */
import type { Representative } from '../../auth'
import { ACCESS_LEVEL_LABELS } from '../../../domain/permissions/levels'
import { IDENTITY_SCOPE_LABELS } from '../../../domain/permissions/representation'
import { formatDateTime } from '../../../design/format/datetime'
import { Button } from '../../../design/ui/Button'
import { Mark } from '../../../design/ui/Mark'
import { Notice } from '../../../design/ui/Notice'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import { VERIFY_PATHS } from '../paths'

type OperatorsPanelProps = {
  representatives: Representative[]
  /** 访问者是不是这家企业的管理员。 */
  isAdmin: boolean
  /** 这家企业是不是已经通过认证。 */
  companyVerified: boolean
  /** 最多可以有多少位经办人。 */
  maxOperators: number
  /** 授权表单上一次提交的手机号和出错提示。 */
  draft?: { phone: string; error: string }
}

export function OperatorsPanel(props: OperatorsPanelProps) {
  const operatorCount = props.representatives.filter((person) => person.scope === 'operator').length
  return (
    <div class="max-w-3xl space-y-6" data-block="verification/OperatorsPanel">
      <ul class="border-t border-line">
        {props.representatives.map((person) => (
          <li
            class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line py-3.5"
            data-representative={person.representationId}
            data-representative-scope={person.scope}
          >
            <div class="flex min-w-0 items-start gap-3">
              <span class="mt-1">
                <Mark shape={person.scope === 'admin' ? 'solid' : 'hollow'} />
              </span>
              <div class="min-w-0">
                <p class="break-words text-sm text-ink">
                  {person.name}
                  {person.self && <span class="ml-2 text-xs text-ink-mute">（你）</span>}
                </p>
                <p class="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Tag>{IDENTITY_SCOPE_LABELS[person.scope]}</Tag>
                  <Tag variant="soft">{ACCESS_LEVEL_LABELS[person.level]}</Tag>
                  <span class="font-mono text-xs text-ink-mute">{person.phoneMasked}</span>
                  <span class="text-xs text-ink-faint">自 {formatDateTime(person.since)}</span>
                </p>
              </div>
            </div>
            {props.isAdmin && person.scope === 'operator' && (
              <form method="post" action={VERIFY_PATHS.operatorRevoke}>
                <Button type="submit" size="sm" name="representation" value={person.representationId}>
                  撤销
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <p class="text-xs leading-relaxed text-ink-mute">
        共 {props.representatives.length} 位代表，其中经办人 {operatorCount} 位，最多 {props.maxOperators}{' '}
        位。 经办人可以用这家企业的名义办事，但不能授权别人，也不能替企业提交认证。
      </p>

      {!props.isAdmin ? (
        <Notice title="只有管理员可以授权和撤销经办人。">你是这家企业的经办人。</Notice>
      ) : !props.companyVerified ? (
        <Notice title="企业通过认证之后，才能授权经办人。" />
      ) : (
        <form
          method="post"
          action={VERIFY_PATHS.operators}
          class="max-w-md space-y-4"
          data-verify-form="operator"
        >
          <TextInput
            name="phone"
            id="operator-phone"
            label="经办人的手机号"
            type="tel"
            inputmode="tel"
            maxlength={20}
            required
            value={props.draft?.phone}
            error={props.draft?.error}
            hint="对方要先用这个手机号注册，并完成个人实名。"
          />
          <Button type="submit">授权经办人</Button>
        </form>
      )}
    </div>
  )
}
