/**
 * 广场：项目还不存在的时候，人怎么碰上。
 *
 * 项目页只对项目里的人开放（R12），Marketplace 只列在募资的项目。
 * 可是大量的碰头发生在更早——「我有个空场地」「我想找人一起干」，
 * 这时候连项目都还没有。广场就是这一步的地方。
 *
 * **浏览不拦任何人，发帖要登录**（PRE-SETTING 第 3.3 节）。
 * 拦住浏览的话，路过的人连「这里有没有人」都看不到，广场就立不起来。
 */
import { Button } from '../../../design/ui/Button'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { Notice as NoticeBox } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Select } from '../../../design/ui/Select'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Textarea } from '../../../design/ui/Textarea'
import { TextInput } from '../../../design/ui/TextInput'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PostCard } from '../components/PostCard'
import { POST_KIND_HINTS, POST_KIND_LABELS, POST_KINDS } from '../schema'
import type { PlazaView } from '../service'

type PlazaPageProps = {
  visit: Visit
  view: PlazaView
  paths: { post: string; close: string }
  /** 够不够格发帖（已登录且已注册）。不够的话给一句说明，不拦浏览。 */
  canPost: boolean
  /** 没登录。和「登录了但级别不够」要说不同的话。 */
  signedOut: boolean
  notice?: NoticeMessage | null
}

export function PlazaPage(props: PlazaPageProps) {
  const { view } = props
  const open = view.posts.filter((post) => post.status === 'open')
  const closed = view.posts.filter((post) => post.status === 'closed')

  return (
    <SiteShell title="广场" visit={props.visit}>
      <div data-block="plaza/Plaza">
        <PageHeading
          eyebrow="广场"
          title="谁手上有什么，谁在找什么"
          lead="项目还没成形的时候，碰头先发生在这里。手上有场地、资金、手艺的发「我有」；要办一件事缺某一方的发「我要」。谈得拢，再去开项目。"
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
        <Section title="现在有多少" description="还开着的帖子。">
          <div class="border border-line bg-surface px-5 py-4" data-plaza-counts="true">
            <StatGroup label="广场概要">
              <Stat
                label="我有"
                value={<span data-supply-count={view.supplyCount}>{view.supplyCount}</span>}
                note="手上有东西，想找地方用起来"
              />
              <Stat
                label="我要"
                value={<span data-demand-count={view.demandCount}>{view.demandCount}</span>}
                note="要办一件事，缺某一方"
              />
            </StatGroup>
          </div>
        </Section>

        {props.canPost ? (
          <Section title="发一条" description="以你当前代表的身份发。想换身份发，先在页头切换。">
            <form
              method="post"
              action={props.paths.post}
              class="space-y-4 border border-line bg-surface px-5 py-5"
              data-post-form="true"
            >
              <Select
                name="kind"
                label="这是哪一种"
                required
                options={POST_KINDS.map((kind) => ({
                  value: kind,
                  label: `${POST_KIND_LABELS[kind]} · ${POST_KIND_HINTS[kind]}`
                }))}
              />
              <TextInput
                name="title"
                label="一句话说清楚"
                required
                maxlength={60}
                placeholder="例如：城西有一块 1200 平的空地，可做室内球馆"
                hint="最多 60 个字。详细的写在下面。"
              />
              <Textarea
                name="body"
                label="详细说明"
                rows={4}
                maxlength={2000}
                placeholder="位置、条件、你期望怎么合作。谈判在线下进行，这里只是让对方知道该不该找你。"
                hint="最多 2000 字。可以不写。"
              />

              <div class="border-t border-line pt-4">
                <TextInput
                  name="projectId"
                  label="关联到某个项目（选填）"
                  placeholder="公开项目的编号"
                  hint="填了之后，看帖的人能直接点进那个项目。只能填公开项目——仅邀请的项目连存在都不该让外人知道。"
                />
                <div class="mt-4">
                  <TextInput
                    name="roleId"
                    label="关联到那个项目里的某个角色（选填）"
                    placeholder="角色编号"
                    hint="填了角色就必须填项目。关联之后，这条帖子就是在说「我可以去承担那一项」。"
                  />
                </div>
              </div>

              <Button type="submit" variant="primary">
                发到广场
              </Button>
            </form>
          </Section>
        ) : (
          <div class="mt-8">
            <NoticeBox tone="info" title={props.signedOut ? '发帖要先登录。' : '发帖要先注册。'}>
              {props.signedOut
                ? '看帖不用登录——路过的人也该看得到这里有没有人。但发帖要知道是谁发的，所以得先登录。'
                : '手机号验证之后就能发帖。实名要等到发起项目、认购那几步才需要。'}
            </NoticeBox>
          </div>
        )}

        <Section title="还开着的" description="新的在前面。">
          {open.length === 0 ? (
            <EmptyState
              title="广场上还没有人发帖。"
              description="手上有东西的发「我有」，缺某一方的发「我要」。演示示例会带着 Demo 标记出现在这里，和真实的帖子分得开。"
            />
          ) : (
            <div class="space-y-3" data-plaza-open="true">
              {open.map((post) => (
                <PostCard post={post} closeAction={props.paths.close} key={post.id} />
              ))}
            </div>
          )}
        </Section>

        {closed.length > 0 && (
          <Section title="已经关掉的" description="谈成了或者不找了。内容留着，线索不断。">
            <div class="space-y-3" data-plaza-closed="true">
              {closed.map((post) => (
                <PostCard post={post} key={post.id} />
              ))}
            </div>
          </Section>
        )}
      </div>
    </SiteShell>
  )
}
