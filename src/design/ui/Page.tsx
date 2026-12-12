/**
 * 页面骨架的三个部件。各页用它们搭出一致的版式：
 *   Container    版心：内容的最大宽度和左右留白
 *   PageHeading  页面顶部：全页唯一的大标题，加一段导语
 *   Section      页面里的一个分区：上方一条墨色分区线，左边是标题列，右边是内容列
 *
 * 桌面宽度下，标题列固定 220 像素，所以各页的内容列左边缘落在同一条竖线上。
 */
import type { Child } from 'hono/jsx'
import { pickPassThrough } from './shared'
import type { PassThroughAttributes } from './shared'

type ContainerProps = {
  children?: Child
}

export function Container(props: ContainerProps) {
  return <div class="mx-auto w-full max-w-page px-5 sm:px-8 lg:px-12">{props.children}</div>
}

type PageHeadingProps = {
  /** 标题上方的一行小字，例如所属栏目或编号。 */
  eyebrow?: string
  /** 页面标题。一个页面只有一个。 */
  title: string
  /** 标题右侧同一行的内容，例如状态标签。 */
  badge?: Child
  /** 标题下方的导语：这个页面是什么、能做什么。 */
  lead?: string
  /** 右侧的内容，例如几个关键数字或主要按钮。手机上排到导语下面。 */
  aside?: Child
}

export function PageHeading(props: PageHeadingProps) {
  return (
    <div class="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
      <div>
        {props.eyebrow !== undefined && <p class="mb-1 font-mono text-xs text-ink-mute">{props.eyebrow}</p>}
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 class="text-title font-medium tracking-tight">{props.title}</h1>
          {props.badge}
        </div>
        {props.lead !== undefined && (
          <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">{props.lead}</p>
        )}
      </div>
      {props.aside !== undefined && <div>{props.aside}</div>}
    </div>
  )
}

type SectionProps = PassThroughAttributes & {
  /** 分区的锚点，用于页内跳转。 */
  id?: string
  /** 标题上方的一行小字，例如序号。 */
  eyebrow?: string
  title: string
  /** 标题下方的说明。 */
  description?: string
  /** 标题列里、说明下方的附加内容，例如一组链接或文件位置。 */
  aside?: Child
  children?: Child
}

export function Section(props: SectionProps) {
  return (
    <section
      id={props.id}
      class="grid scroll-mt-6 gap-x-10 gap-y-5 border-t border-ink py-8 lg:grid-cols-[220px_minmax(0,1fr)]"
      {...pickPassThrough(props)}
    >
      <div>
        {props.eyebrow !== undefined && <p class="mb-1 font-mono text-xs text-ink-mute">{props.eyebrow}</p>}
        <h2 class="text-lg font-medium tracking-tight">{props.title}</h2>
        {props.description !== undefined && (
          <p class="mt-2 text-xs leading-relaxed text-ink-mute">{props.description}</p>
        )}
        {props.aside !== undefined && <div class="mt-4">{props.aside}</div>}
      </div>
      <div class="min-w-0">{props.children}</div>
    </section>
  )
}
