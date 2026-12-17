/**
 * 一条帖子的详情页。
 *
 * 为什么单独做一页而不是只在列表里展开：帖子要能**被单独分享**。
 * 「你看看这个」发过去是一条链接，对方点开就是这一条，
 * 不用在广场上翻。关联的角色也在这一页给足说明。
 */
import { ButtonLink } from '../../../design/ui/Button'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PostCard } from '../components/PostCard'
import { POST_KIND_LABELS } from '../schema'
import type { PostView } from '../service'

type PostPageProps = {
  visit: Visit
  post: PostView
  paths: { plaza: string; close: string }
  /** 刚发完帖子跳到这一页时，把那句「发出去了」带过来。 */
  notice?: NoticeMessage | null
}

export function PostPage(props: PostPageProps) {
  const { post } = props
  return (
    <SiteShell title={`${post.title} · 广场`} visit={props.visit}>
      <div data-block="plaza/Post">
        <PageHeading
          eyebrow={`广场 · ${POST_KIND_LABELS[post.kind]}`}
          title={post.title}
          lead={`${post.subjectName} 发于 ${post.createdAt.slice(0, 10)}。谈判在线下进行——这一页只是让你知道该不该找他。`}
          aside={
            <ButtonLink href={props.paths.plaza} variant="quiet" size="sm">
              ← 回广场
            </ButtonLink>
          }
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
        <Section title="内容" description="原文。">
          <PostCard post={post} closeAction={props.paths.close} full />
        </Section>

        {post.link !== null && (
          <Section title="它通向哪里" description="这是广场和项目之间唯一的一条线。">
            <div class="border border-line bg-surface px-5 py-4" data-post-target="true">
              <p class="text-sm text-ink">
                这条帖子冲着{' '}
                <a href={`/p/${post.link.projectId}`} class="font-medium underline-offset-4 hover:underline">
                  {post.link.projectName}
                </a>{' '}
                <span class="font-mono text-xs text-ink-mute">{post.link.projectCode}</span>
                {post.link.roleName !== null && (
                  <>
                    {' '}
                    的「<span class="font-medium">{post.link.roleName}</span>」这一项
                  </>
                )}{' '}
                来的。
              </p>
              <p class="mt-2 text-xs leading-relaxed text-ink-mute">
                点进去先看条款：这一项要承担什么、能拿多少，都写在项目的「生意」那一页，
                条件挂在角色上，不因人而异（R1）。谈得拢，由发起方把你指派到这个角色上。
              </p>
              <div class="mt-4">
                <ButtonLink
                  href={
                    post.link.roleId === null
                      ? `/p/${post.link.projectId}`
                      : `/p/${post.link.projectId}/roles`
                  }
                  size="sm"
                >
                  去看这一项的条款
                </ButtonLink>
              </div>
            </div>
          </Section>
        )}
      </div>
    </SiteShell>
  )
}
