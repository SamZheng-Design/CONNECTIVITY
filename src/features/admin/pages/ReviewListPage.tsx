/**
 * 认证审核 · 列表。按状态分三个页签：待审核、已通过、已驳回。
 * 待审核的先来的排前面；审过的最近审的排前面。
 */
import { REQUEST_KIND_LABELS, REQUEST_STATUS_LABELS, REVIEW_LIST_LIMIT } from '../../verification'
import type { ReviewItem } from '../../verification'
import { formatDateTime } from '../../../design/format/datetime'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { PageHeading } from '../../../design/ui/Page'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tabs } from '../../../design/ui/Tabs'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ADMIN_PATHS } from '../paths'
import type { ReviewListView } from '../service'

type ReviewListPageProps = {
  visit: Visit
  view: ReviewListView
}

const COLUMNS: TableColumn<ReviewItem>[] = [
  {
    key: 'time',
    header: '提交时间',
    cell: (item) => <span class="font-mono text-xs">{formatDateTime(item.submittedAt)}</span>
  },
  { key: 'kind', header: '认证', cell: (item) => REQUEST_KIND_LABELS[item.kind] },
  {
    key: 'name',
    header: '申请认证的名称',
    // 名称也是链接：手机上“查看”在最右边，要横向滑动才看得到，名称在第一屏。
    cell: (item) => (
      <a href={ADMIN_PATHS.verification(item.id)} class="text-ink underline-offset-4 hover:underline">
        {item.legalName}
      </a>
    )
  },
  {
    key: 'document',
    header: '证件号码',
    cell: (item) => <span class="font-mono text-xs">{item.documentDisplay}</span>
  },
  {
    key: 'submitter',
    header: '提交人',
    cell: (item) => (
      <span class="font-mono text-xs">
        {item.submitterPhoneMasked}
        {item.ownSubmission && <span class="ml-1 font-sans text-ink-mute">（你）</span>}
      </span>
    )
  },
  {
    key: 'open',
    header: '操作',
    align: 'right',
    cell: (item) => (
      <a
        href={ADMIN_PATHS.verification(item.id)}
        class="text-ink underline underline-offset-4 hover:text-ink-soft"
        data-review-open={item.id}
      >
        查看
      </a>
    )
  }
]

export function ReviewListPage(props: ReviewListPageProps) {
  const { view } = props
  const label = REQUEST_STATUS_LABELS[view.status]
  return (
    <SiteShell title="认证审核" visit={props.visit}>
      <div data-block="admin/ReviewList" data-review-status={view.status}>
        <Breadcrumbs items={[{ label: '运营后台', href: ADMIN_PATHS.home }, { label: '认证审核' }]} />
        <div class="mt-4">
          <PageHeading
            eyebrow="运营后台"
            title="认证审核"
            lead="核对申请人填的名称和证件号码，通过或者驳回。自己提交的申请不能自己审。"
          />
        </div>
        <div class="mt-8">
          <Tabs
            label="认证申请的状态"
            items={view.tabs.map((tab) => ({
              label: tab.label,
              href: tab.href,
              count: tab.count,
              active: tab.active
            }))}
          />
        </div>
        <div class="mt-6">
          <Table
            caption={`${label}的认证申请`}
            columns={COLUMNS}
            rows={view.items}
            emptyText={`没有${label}的申请。`}
          />
          {view.counts[view.status] > view.items.length && (
            <p class="mt-3 text-xs text-ink-mute" data-review-truncated>
              共 {view.counts[view.status]} 份，这里列出前 {REVIEW_LIST_LIMIT} 份。
            </p>
          )}
        </div>
      </div>
    </SiteShell>
  )
}
