/**
 * 目录列表：生意库前三层共用的一个列表，一行一个条目。
 * 每行写明名称、一句话说明，右边是下级和已发布模板的数目。
 */
import { Mark } from '../../../design/ui/Mark'
import type { DirectoryEntry } from '../service'

type DirectoryListProps = {
  entries: DirectoryEntry[]
  /** 下级叫什么，例如“业务”“店型”。SBU 没有下级时不传。 */
  childLabel?: string
}

export function DirectoryList(props: DirectoryListProps) {
  return (
    <ul class="border-t border-line" data-block="library/DirectoryList">
      {props.entries.map((entry) => (
        <li
          class="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line py-3.5"
          data-library-entry={entry.id}
        >
          <div class="flex min-w-0 items-start gap-3">
            <span class="mt-1">
              <Mark shape={entry.templates > 0 ? 'solid' : 'hollow'} />
            </span>
            <div class="min-w-0">
              <a href={entry.href} class="text-sm text-ink underline underline-offset-4 hover:text-ink-soft">
                {entry.name}
              </a>
              <p class="mt-1 max-w-xl text-xs leading-relaxed text-ink-mute">{entry.summary}</p>
            </div>
          </div>
          <span class="shrink-0 text-xs text-ink-mute">
            {entry.children !== null && props.childLabel !== undefined
              ? `${entry.children} 个${props.childLabel} · `
              : ''}
            {entry.templates} 个模板
          </span>
        </li>
      ))}
    </ul>
  )
}
