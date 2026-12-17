/**
 * 内容管理：广场上的全部帖子。
 *
 * 和上架审核是同一个形状（只有拿下来的手），但有一处必须分清楚：
 *
 *   **「已关闭」和「已下架」是两回事，页面上要分开显示。**
 *
 *   关闭是发帖人自己说「我不找了」；下架是平台说「这条不该挂在这里」。
 *   要是在界面上混成一个状态，发帖人打开一看自己的帖子没了，
 *   会以为是自己手滑点的——他连申诉的由头都找不到。
 *
 * 排序按时间倒序，不按热度：运营要找的是刚冒出来的那条，不是最多人看的那条。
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
import type { ContentView } from '../moderation.service'
import { ADMIN_PATHS } from '../paths'

type ContentPageProps = {
  visit: Visit
  view: ContentView
  notice?: NoticeMessage | null
}

/** 帖子类型的说法。和广场那一边用的是同一套词，这里只取显示用的三个字。 */
const KIND_LABELS: Record<string, string> = { supply: '我有', demand: '我要', update: '动态' }

const BODY_PREVIEW = 200

export function ContentPage(props: ContentPageProps) {
  const { view } = props
  return (
    <SiteShell title="内容管理 · 运营后台" visit={props.visit}>
      <Breadcrumbs items={[{ label: '运营后台', href: ADMIN_PATHS.home }, { label: '内容管理' }]} />

      <div data-block="admin/Content">
        <PageHeading
          eyebrow="DeepConnect 内部"
          title="内容管理"
          lead="广场上的全部帖子，新的在前。发帖不需要审核——拦在前面，广场就没人用了。这一页只做一件事：把明显不该挂在广场上的拿下来。"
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
          id="posts"
          eyebrow="01"
          title="广场帖子"
          description={`共 ${view.posts.length} 条，其中 ${view.removedCount} 条已被平台拿下来。「已关闭」是发帖人自己关的，与平台无关。`}
        >
          {view.posts.length === 0 ? (
            <EmptyState
              title="广场上还没有帖子。"
              description="注册用户在广场上发了「我有」或「我要」之后，会出现在这一页。"
            />
          ) : (
            <ul class="space-y-4" data-content-list="true">
              {view.posts.map((post) => (
                <li
                  class="border border-line bg-surface px-5 py-4"
                  key={post.id}
                  data-content-post={post.id}
                  data-content-removed={post.removed ? 'true' : 'false'}
                >
                  <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Mark shape={post.removed ? 'cross' : 'solid'} />
                      <Tag variant="soft">{KIND_LABELS[post.kind] ?? post.kind}</Tag>
                      <a
                        href={`/plaza/${post.id}`}
                        class="text-sm text-ink underline underline-offset-4 hover:text-ink-soft"
                      >
                        {post.title}
                      </a>
                      {/* 两个状态分开显示，各说各的来源。 */}
                      {post.closed && <Tag variant="outline">发帖人已关闭</Tag>}
                      {post.removed && <Tag variant="outline">平台已下架</Tag>}
                    </div>
                    <span class="shrink-0 text-xs text-ink-mute">
                      {post.authorName} · <span class="font-mono">{formatDateTime(post.createdAt)}</span>
                    </span>
                  </header>

                  {post.body !== '' && (
                    <p class="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink-soft">
                      {post.body.length <= BODY_PREVIEW ? post.body : `${post.body.slice(0, BODY_PREVIEW)}…`}
                    </p>
                  )}

                  {post.removed && post.removedReason !== null && (
                    <p class="mt-2 text-xs leading-relaxed text-ink-mute" data-content-reason>
                      下架理由：{post.removedReason}
                    </p>
                  )}

                  <ModerationForm
                    action={MODERATION_PATHS.decidePost(post.id)}
                    removed={post.removed}
                    id={post.id}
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
