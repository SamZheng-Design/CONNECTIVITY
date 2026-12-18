/**
 * 项目卡片。首页项目流、生意库的店型页、个人看板共用这一个。
 *
 * 卡片上不出现编出来的经营数字：主数字要到对应的积木建成才有（B07 起）。
 * 现在只写明这个阶段的主数字说的是什么，不拿 0 充数。
 */
import { DemoTag } from '../../../design/ui/Demo'
import { Mark } from '../../../design/ui/Mark'
import { StatusTag } from '../../../design/ui/StatusTag'
import { Tag } from '../../../design/ui/Tag'
import { PROJECT_ROLE_LABELS } from '../../../domain/lifecycle'
import type { ProjectStage } from '../../../domain/lifecycle'
import type { ProjectCard as Card } from '../service'

type ProjectCardProps = {
  card: Card
}

/** 阶段对应哪种形状：草稿最浅，进行中半实心，结束实心，终止划线。 */
const SHAPES: Record<ProjectStage, 'solid' | 'half' | 'hollow' | 'faint' | 'cross'> = {
  draft: 'faint',
  forming: 'half',
  confirming: 'half',
  funding: 'half',
  signing: 'half',
  funded: 'half',
  operating: 'solid',
  closed: 'solid',
  terminated: 'cross'
}

export function ProjectCard(props: ProjectCardProps) {
  const card = props.card
  return (
    <article
      class="flex h-full flex-col border border-line bg-surface p-5"
      data-block="projects/ProjectCard"
      data-project-card={card.id}
      data-project-stage={card.stage}
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <StatusTag shape={SHAPES[card.stage]}>{card.stageLabel}</StatusTag>
        {card.myRole !== null && card.myRole !== 'outsider' && (
          <Tag variant="soft">{PROJECT_ROLE_LABELS[card.myRole]}</Tag>
        )}
      </div>

      <h3 class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-medium tracking-tight">
        {card.demo && <DemoTag />}
        <a href={card.href} class="text-ink underline-offset-4 hover:underline">
          {card.name}
        </a>
      </h3>
      <p class="mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-ink-mute">{card.summary}</p>

      <dl class="mt-4 space-y-1.5 border-t border-line pt-3 text-xs">
        <div class="flex items-baseline justify-between gap-4">
          <dt class="text-ink-mute">发起方</dt>
          <dd class="truncate text-ink-soft">{card.initiatorName}</dd>
        </div>
        <div class="flex items-baseline justify-between gap-4">
          <dt class="text-ink-mute">生意</dt>
          <dd class="truncate text-ink-soft">
            {card.template === null ? '自建，未套用模型' : card.template.label}
          </dd>
        </div>
        <div class="flex items-baseline justify-between gap-4">
          <dt class="text-ink-mute">这一阶段看什么</dt>
          <dd class="flex items-center gap-1.5 text-ink-soft">
            <Mark shape="hollow" />
            {card.metricLabel}
          </dd>
        </div>
      </dl>

      <p class="mt-3 font-mono text-[11px] text-ink-faint">{card.code}</p>
    </article>
  )
}

type ProjectCardGridProps = {
  cards: Card[]
}

/** 一排项目卡片。手机一列，宽屏三列。 */
export function ProjectCardGrid(props: ProjectCardGridProps) {
  return (
    <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-block="projects/ProjectCardGrid">
      {props.cards.map((card) => (
        <li class="h-full">
          <ProjectCard card={card} />
        </li>
      ))}
    </ul>
  )
}
