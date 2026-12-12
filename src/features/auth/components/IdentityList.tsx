/**
 * 账户可以代表的全部身份，一行一个。当前身份标出来，其余的各带一个“切换”按钮。
 */
import { ACCESS_LEVEL_LABELS } from '../../../domain/permissions/levels'
import { IDENTITY_SCOPE_LABELS } from '../../../domain/permissions/representation'
import { Button } from '../../../design/ui/Button'
import { Mark } from '../../../design/ui/Mark'
import { Tag } from '../../../design/ui/Tag'
import { RETURN_TO_PARAMETER } from '../../../platform/return-to'
import { SUBJECT_KIND_LABELS } from '../../../platform/viewer'
import type { ViewerSubject } from '../../../platform/viewer'
import { AUTH_PATHS } from '../paths'

type IdentityListProps = {
  subjects: ViewerSubject[]
  /** 当前身份的编号。 */
  actingId: string
  /** 切换之后回到哪一页。 */
  returnTo: string
}

export function IdentityList(props: IdentityListProps) {
  return (
    <ul class="border-t border-line" data-block="auth/IdentityList">
      {props.subjects.map((subject) => {
        const current = subject.id === props.actingId
        return (
          <li
            class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line py-3.5"
            data-identity={subject.id}
            data-identity-current={current ? 'true' : 'false'}
          >
            <div class="flex min-w-0 items-start gap-3">
              <span class="mt-1">
                <Mark shape={current ? 'solid' : 'hollow'} label={current ? '当前身份' : '可以切换'} />
              </span>
              <div class="min-w-0">
                <p class="break-words text-sm text-ink">{subject.name}</p>
                <p class="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Tag>{SUBJECT_KIND_LABELS[subject.kind]}</Tag>
                  <Tag>{IDENTITY_SCOPE_LABELS[subject.scope]}</Tag>
                  <Tag variant="soft">{ACCESS_LEVEL_LABELS[subject.level]}</Tag>
                </p>
              </div>
            </div>
            {current ? (
              <span class="text-xs text-ink-mute">当前身份</span>
            ) : (
              <form method="post" action={AUTH_PATHS.identity}>
                <input type="hidden" name={RETURN_TO_PARAMETER} value={props.returnTo} />
                <Button type="submit" size="sm" name="subject" value={subject.id}>
                  切换到这个身份
                </Button>
              </form>
            )}
          </li>
        )
      })}
    </ul>
  )
}
