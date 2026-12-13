/**
 * 版本记录：这个店型此前出过哪些版本。
 *
 * 模板版本只增不改：改动产生新版本，旧项目仍引用旧版本。所以这里列的每一版都还有意义，
 * 不是“历史痕迹”，而是仍在被老项目引用的东西。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { StatusTag } from '../../../design/ui/StatusTag'
import { TEMPLATE_STATUS_LABELS, TEMPLATE_STATUS_SHAPES } from '../labels'
import type { TemplateStatus } from '../labels'

type HistoryItem = {
  id: string
  version: number
  status: TemplateStatus
  summary: string
  publishedAt: string | null
}

type VersionHistoryProps = {
  items: HistoryItem[]
}

export function VersionHistory(props: VersionHistoryProps) {
  return (
    <ul class="border-t border-line" data-block="library/VersionHistory">
      {props.items.map((item) => (
        <li
          class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-3"
          data-template-version={item.id}
        >
          <div class="flex min-w-0 items-baseline gap-3">
            <span class="font-mono text-xs text-ink-mute">v{item.version}</span>
            <span class="min-w-0 text-sm text-ink-soft">{item.summary}</span>
          </div>
          <div class="flex shrink-0 items-center gap-4">
            <StatusTag shape={TEMPLATE_STATUS_SHAPES[item.status]}>
              {TEMPLATE_STATUS_LABELS[item.status]}
            </StatusTag>
            <span class="text-xs text-ink-mute">
              {item.publishedAt === null ? '未发布' : formatDateTime(item.publishedAt)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}
