/**
 * 消息页：有什么事等着你做。
 *
 * **这一页只放待办，不放广播。**
 *
 * 项目动态（谁做了什么、项目走到哪一步）在项目页上看，不往这里塞。
 * 要是把动态也堆进来，一个项目一天几十条，人就不看了；
 * 等到真有一条「你那份合约等你签」，它淹在里面，照样错过。
 *
 * 所以这一页的每一条都满足两个条件：**冲着你来的**、**要你亲自做**。
 * 每一条都点得动——一条点不动的通知等于没通知：
 * 它告诉你有事，却不告诉你去哪办。
 */
import { Button } from '../../../design/ui/Button'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Tag } from '../../../design/ui/Tag'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import type { InboxView, NoticeView } from '../service'

type InboxPageProps = {
  visit: Visit
  view: InboxView
  paths: { readAll: string }
}

const KIND_LABELS: Record<NoticeView['kind'], string> = {
  'contract.to_sign': '待签约',
  'contribution.to_deliver': '待出资交付',
  'payout.to_confirm': '待确认分账',
  'proposal.to_confirm': '待确认方案',
  'period.attention': '结算要商量'
}

function NoticeLine(props: { notice: NoticeView }) {
  const { notice } = props
  return (
    <a
      href={notice.href}
      class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border border-line bg-surface px-5 py-4 hover:border-ink-mute"
      data-notice-item={notice.id}
      data-notice-kind={notice.kind}
      data-notice-done={notice.done ? 'true' : 'false'}
    >
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Tag variant={notice.done ? 'soft' : 'outline'}>{KIND_LABELS[notice.kind]}</Tag>
          <span class="text-sm font-medium text-ink">{notice.title}</span>
          {!notice.read && !notice.done && (
            <span class="text-xs text-ink" data-notice-unread="true">
              未读
            </span>
          )}
        </div>
        <p class="mt-1.5 text-xs text-ink-mute">
          以「{notice.subjectName}」的名义
          {notice.projectName !== null && ` · ${notice.projectName}`} · {notice.createdAt.slice(0, 10)}
        </p>
      </div>
      <span class="text-xs text-ink-mute">{notice.done ? '已办完' : '去处理 →'}</span>
    </a>
  )
}

export function InboxPage(props: InboxPageProps) {
  const { view } = props
  const todo = view.notices.filter((item) => !item.done)
  const done = view.notices.filter((item) => item.done)

  return (
    <SiteShell title="消息" visit={props.visit}>
      <div data-block="notifications/Inbox">
        <PageHeading
          eyebrow="我的"
          title="消息"
          lead="这里只放需要你亲自做的事。别人做了什么、项目走到哪一步，在项目页上看——都堆进来的话，真正要紧的那条反而会被淹掉。"
          aside={
            view.unreadCount > 0 ? (
              <form method="post" action={props.paths.readAll}>
                <Button type="submit" variant="secondary" size="sm">
                  全部标为已读
                </Button>
              </form>
            ) : undefined
          }
        />
      </div>

      <div class="mt-10" data-inbox={view.todoCount}>
        <Section title="等你处理" description="办完之后自动不再提醒。">
          {todo.length === 0 ? (
            <EmptyState
              title="现在没有要你处理的事。"
              description="该你签的合约、该你出的资、该你确认的分账，都会出现在这里，并且直接点到那一页。没有待办就是真的没有——这一页不摆无关的消息凑数。"
            />
          ) : (
            <div class="space-y-3" data-inbox-todo="true">
              {todo.map((notice) => (
                <NoticeLine notice={notice} key={notice.id} />
              ))}
            </div>
          )}
        </Section>

        {done.length > 0 && (
          <Section title="已经办完的" description="留着可查，不再催你。">
            <div class="space-y-3" data-inbox-done="true">
              {done.map((notice) => (
                <NoticeLine notice={notice} key={notice.id} />
              ))}
            </div>
          </Section>
        )}
      </div>
    </SiteShell>
  )
}
