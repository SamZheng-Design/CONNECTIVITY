/**
 * 后台的栏目，一行一个：名称、做什么、开没开、有多少件事等着处理。
 * 开放的栏目是链接；没开放的不是链接，前面是浅色空心方块，与页头里的写法一致。
 */
import { Mark } from '../../../design/ui/Mark'
import { UNAVAILABLE_TEXT } from '../../../layouts/navigation'
import type { AdminHomeEntry } from '../service'

type SectionListProps = {
  entries: AdminHomeEntry[]
}

export function SectionList(props: SectionListProps) {
  return (
    <ul class="border-t border-line" data-block="admin/SectionList">
      {props.entries.map((entry) => (
        <li
          class="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line py-3.5"
          data-admin-section={entry.key}
          data-available={entry.available ? 'true' : 'false'}
        >
          <div class="flex min-w-0 items-start gap-3">
            <span class="mt-1">
              <Mark shape={entry.available ? 'solid' : 'faint'} />
            </span>
            <div class="min-w-0">
              {entry.available ? (
                <a
                  href={entry.href}
                  class="text-sm text-ink underline underline-offset-4 hover:text-ink-soft"
                >
                  {entry.label}
                </a>
              ) : (
                <p class="text-sm text-ink-mute">{entry.label}</p>
              )}
              <p class="mt-1 max-w-xl text-xs leading-relaxed text-ink-mute">{entry.description}</p>
            </div>
          </div>
          <span class="shrink-0 text-xs text-ink-mute" data-admin-waiting>
            {!entry.available
              ? UNAVAILABLE_TEXT
              : entry.waiting === null
                ? '已开放'
                : `待处理 ${entry.waiting} 件`}
          </span>
        </li>
      ))}
    </ul>
  )
}
