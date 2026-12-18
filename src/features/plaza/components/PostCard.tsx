/**
 * 广场上的一条帖子。
 *
 * 版面上要说清三件事：
 *
 *   **这是「我有」还是「我要」。** 两种帖子的读法完全不同：
 *   看「我有」的人在找资源，看「我要」的人在找活儿。标签放在最前面。
 *
 *   **谁发的。** 名字点得进公开名片（B13）——
 *   「这个人靠不靠谱」是看完帖子紧接着的那个问题，不该让人自己去翻。
 *
 *   **它通向哪个角色。** 这是广场存在的理由：一个帖子不只是
 *   「我有个场地」，而是「我这个场地可以去承担那个项目的房东角色」。
 *   关联了就给一条明路，点过去就到那个角色跟前。
 */
import { Button } from '../../../design/ui/Button'
import { DemoTag } from '../../../design/ui/Demo'
import { Tag } from '../../../design/ui/Tag'
import { POST_KIND_LABELS } from '../schema'
import type { PostView } from '../service'

type PostCardProps = {
  post: PostView
  /** 关闭帖子的提交地址。没有就不显示关闭按钮（例如未登录时）。 */
  closeAction?: string
  /** 正文显示全文还是截断。列表里截断，详情页全文。 */
  full?: boolean
}

const BODY_PREVIEW = 160

export function PostCard(props: PostCardProps) {
  const { post } = props
  const closed = post.status === 'closed'
  const body =
    props.full === true || post.body.length <= BODY_PREVIEW
      ? post.body
      : `${post.body.slice(0, BODY_PREVIEW)}…`

  return (
    <article
      class="border border-line bg-surface px-5 py-4"
      data-post={post.id}
      data-post-kind={post.kind}
      data-post-status={post.status}
    >
      <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Tag variant={post.kind === 'demand' ? 'outline' : 'soft'}>{POST_KIND_LABELS[post.kind]}</Tag>
          {post.demo && <DemoTag />}
          <a
            href={`/plaza/${post.id}`}
            class="text-sm font-medium text-ink underline-offset-4 hover:underline"
          >
            {post.title}
          </a>
          {closed && <Tag variant="soft">已关闭</Tag>}
        </div>
        <p class="text-xs text-ink-mute">
          <a href={`/u/${post.subjectId}`} class="underline-offset-4 hover:text-ink hover:underline">
            {post.subjectName}
          </a>
          <span class="ml-2">{post.createdAt.slice(0, 10)}</span>
        </p>
      </header>

      {body !== '' && <p class="mt-3 text-xs leading-relaxed whitespace-pre-line text-ink-soft">{body}</p>}

      {post.link !== null && (
        <p class="mt-3 border-t border-line pt-3 text-xs text-ink-mute" data-post-link="true">
          冲着{' '}
          <a
            href={post.link.roleId === null ? `/p/${post.link.projectId}` : `/p/${post.link.projectId}/roles`}
            class="text-ink underline-offset-4 hover:underline"
          >
            {post.link.projectName}
            {post.link.roleName !== null && ` · ${post.link.roleName}`}
          </a>{' '}
          来的。谈得拢就直接进这个角色。
        </p>
      )}

      {post.mine && !closed && props.closeAction !== undefined && (
        <form method="post" action={props.closeAction} class="mt-4 border-t border-line pt-3">
          <input type="hidden" name="postId" value={post.id} />
          <Button type="submit" size="sm" variant="secondary">
            谈成了，关掉它
          </Button>
          <span class="ml-3 text-xs text-ink-mute">
            关掉只是不再找人，帖子本身留着——别人可能是看了它才找上你的。
          </span>
        </form>
      )}
    </article>
  )
}
