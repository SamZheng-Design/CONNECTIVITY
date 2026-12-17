/**
 * 上架审核：开着要约、因而会出现在 Marketplace 上的公开项目。
 *
 * **这一页上只有一个动作：把东西拿下来。没有「批准上架」这个按钮。**
 *
 * 项目一旦开了要约就自动在 Marketplace 上，不等任何人点头——
 * 能不能干、条件合不合算是各方线下谈的事（R13）。
 * 要是还得等运营批，平台就成了审批机关，而且没人值班时项目就死在队列里。
 *
 * 那运营在这里干什么：Marketplace 是**平台主动把项目推到陌生人面前**的橱窗。
 * 真冒出一个明显是假的，平台的名字在上面。所以给一只拿下来的手，只给这一只。
 *
 * 下了架的也列在这里、排在后面：下架不是删除。运营得看得见自己拿过什么、
 * 为什么拿的，也得能把拿错的放回去——只列「还在架上的」，下架就成了单程票。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Mark } from '../../../design/ui/Mark'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Tag } from '../../../design/ui/Tag'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ModerationForm } from '../components/ModerationForm'
import { MODERATION_PATHS } from '../moderation.paths'
import type { ListingsView } from '../moderation.service'
import { ADMIN_PATHS } from '../paths'

type ListingsPageProps = {
  visit: Visit
  view: ListingsView
  notice?: NoticeMessage | null
}

export function ListingsPage(props: ListingsPageProps) {
  const { view } = props
  return (
    <SiteShell title="上架审核 · 运营后台" visit={props.visit}>
      <Breadcrumbs items={[{ label: '运营后台', href: ADMIN_PATHS.home }, { label: '上架审核' }]} />

      <div data-block="admin/Listings">
        <PageHeading
          eyebrow="DeepConnect 内部"
          title="上架审核"
          lead="开着要约的公开项目会自动出现在 Marketplace，不需要谁批准。这一页只做一件事：把明显不该挂在橱窗里的拿下来，拿错了再放回去。平台不判断一门生意好不好。"
        />
      </div>

      {props.notice !== null && props.notice !== undefined && (
        <div class="mt-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      <div class="mt-10">
        <Section
          id="listings"
          eyebrow="01"
          title="在募资的项目"
          description={`共 ${view.items.length} 个，其中 ${view.removedCount} 个已被平台拿下来。`}
        >
          {view.items.length === 0 ? (
            <EmptyState
              title="现在没有项目在募资。"
              description="项目走到募资那一步、并且把出钱的角色开放认购之后，才会出现在 Marketplace 上，也才会出现在这一页。"
            />
          ) : (
            <ul class="space-y-4" data-listing-list="true">
              {view.items.map((item) => (
                <li
                  class="border border-line bg-surface px-5 py-4"
                  key={item.projectId}
                  data-listing={item.projectId}
                  data-listing-listed={item.listed ? 'true' : 'false'}
                >
                  <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Mark shape={item.listed ? 'solid' : 'cross'} />
                      <a
                        href={`/p/${item.projectId}`}
                        class="text-sm text-ink underline underline-offset-4 hover:text-ink-soft"
                      >
                        {item.name}
                      </a>
                      <span class="font-mono text-xs text-ink-mute">{item.code}</span>
                      {!item.listed && <Tag variant="outline">已下架</Tag>}
                    </div>
                    <span class="shrink-0 text-xs text-ink-mute">
                      发起方 {item.initiatorName} · {item.openOffers} 个角色在募
                    </span>
                  </header>

                  {item.decided && item.reason !== null && (
                    <p class="mt-2 text-xs leading-relaxed text-ink-mute" data-listing-reason>
                      {item.listed ? '放回理由：' : '下架理由：'}
                      {item.reason}
                      {item.decidedAt !== null && (
                        <span class="ml-2 font-mono">{formatDateTime(item.decidedAt)}</span>
                      )}
                    </p>
                  )}

                  <ModerationForm
                    action={MODERATION_PATHS.decideListing(item.projectId)}
                    removed={!item.listed}
                    id={item.projectId}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
