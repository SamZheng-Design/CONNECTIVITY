/**
 * 首页的「广场最新供需」：最近几条还开着的帖子。
 *
 * 为什么首页要有这一块：首页上的项目流列的是**已经成形的项目**。
 * 可是一个刚来的人，多半还没有项目——他有的是一块场地、一笔钱、一门手艺。
 * 项目流对他来说是别人的事；这一块才是他能插进来的地方。
 *
 * 只列还开着的：关掉的帖子和被平台拿下来的帖子都不在这里，
 * 首页不该把人引到一条已经没人管的线索上。
 */
import { DemoTag } from '../../../design/ui/Demo'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Tag } from '../../../design/ui/Tag'
import type { HomePost } from '../service'

type PlazaLatestProps = {
  posts: HomePost[]
  /** 去广场那一页。 */
  href: string
}

export function PlazaLatest(props: PlazaLatestProps) {
  if (props.posts.length === 0) {
    return (
      <div data-block="home/PlazaLatest">
        <EmptyState
          title="广场上还没有人发帖"
          description="手上有场地、资金、手艺、渠道的发「我有」；要办一件事缺某一方的发「我要」。项目还没成形的时候，碰头先发生在那里。"
        />
      </div>
    )
  }
  return (
    <div data-block="home/PlazaLatest">
      <ul class="border-t border-line" data-home-plaza="true">
        {props.posts.map((post) => (
          <li class="border-b border-line py-3.5" data-home-post={post.id}>
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Tag variant={post.kind === 'demand' ? 'outline' : 'soft'}>{post.kindLabel}</Tag>
              {post.demo && <DemoTag />}
              <a
                href={post.href}
                class="text-sm text-ink underline-offset-4 hover:underline"
                data-home-post-title
              >
                {post.title}
              </a>
              <span class="text-xs text-ink-mute">{post.authorName}</span>
            </div>
            {/*
              关联了项目角色的帖子，把那条线直接显示出来。
              这是广场存在的理由：不只是「我有个场地」，
              而是「我这个场地可以去承担那个项目的房东角色」。
            */}
            {post.roleHint !== null && (
              <p class="mt-1 text-xs text-ink-mute" data-home-post-role>
                可承担：{post.roleHint}
              </p>
            )}
          </li>
        ))}
      </ul>
      <p class="mt-4 text-xs">
        <a href={props.href} class="text-ink-soft underline-offset-4 hover:text-ink hover:underline">
          去广场看全部
        </a>
      </p>
    </div>
  )
}
