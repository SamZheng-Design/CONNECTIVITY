/**
 * 成员名单：谁在这个项目里、是什么身份。
 *
 * 核心规则 R12：项目内成员之间全透明。所以这份名单对成员完整显示，项目外的人看不到。
 * 名单上只写身份（发起方、成员），不写角色条款——角色是 B07 的事。
 *
 * 依赖规则 5：这里只认 service 整理好的 MemberView，不认数据库的行。
 */
import { Mark } from '../../../design/ui/Mark'
import { Tag } from '../../../design/ui/Tag'
import { SUBJECT_KIND_LABELS } from '../../../platform/viewer'
import type { MemberView } from '../service'

type MemberListProps = {
  members: MemberView[]
}

export function MemberList(props: MemberListProps) {
  return (
    <ul class="border-t border-line" data-block="projects/MemberList">
      {props.members.map((member) => (
        <li
          class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3"
          data-member={member.subjectId}
        >
          <div class="flex min-w-0 items-center gap-3">
            <Mark shape={member.role === 'initiator' ? 'solid' : 'hollow'} />
            <div class="min-w-0">
              <p class="truncate text-sm text-ink">{member.subjectName}</p>
              <p class="mt-0.5 text-xs text-ink-mute">{SUBJECT_KIND_LABELS[member.subjectKind]}</p>
            </div>
          </div>
          <Tag variant={member.role === 'initiator' ? 'outline' : 'soft'}>{member.roleLabel}</Tag>
        </li>
      ))}
    </ul>
  )
}
