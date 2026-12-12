/**
 * 平台的入口，一行一个：名称、里面有什么、开没开。
 * 开放的入口是链接；没开放的不是链接，前面是浅色空心方块，与页头里的写法一致。
 */
import { Mark } from '../../../design/ui/Mark'
import { UNAVAILABLE_TEXT } from '../../../layouts/navigation'
import type { HomeEntry } from '../service'

type EntryListProps = {
  entries: HomeEntry[]
}

export function EntryList(props: EntryListProps) {
  return (
    <ul class="border-t border-line" data-block="home/EntryList">
      {props.entries.map((entry) => (
        <li
          class="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line py-3.5"
          data-home-entry={entry.key}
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
          <span class="shrink-0 text-xs text-ink-mute">{entry.available ? '已开放' : UNAVAILABLE_TEXT}</span>
        </li>
      ))}
    </ul>
  )
}
