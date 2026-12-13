/**
 * 个人主页：这个人在平台上的全部事务。
 *
 * B05 先做项目看板：按参与方式分四组（我发起的、我参与的、申请中、我关注的）。
 * 待办（待我确认、签署、出资、核对）要等对应的积木建成才有内容，现在照实写明，不画假清单。
 * 我的权益在 B12 加入。
 */
import { ButtonLink } from '../../../design/ui/Button'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ProjectCardGrid } from '../../projects'
import type { BoardGroup } from '../../projects'
import { PROJECT_PATHS } from '../../projects'

type MePageProps = {
  visit: Visit
  /** 当前代表的身份的名称。 */
  actingName: string
  /** 这个人可以代表几个身份。 */
  subjectCount: number
  groups: BoardGroup[]
}

export function MePage(props: MePageProps) {
  const total = props.groups.reduce((sum, group) => sum + group.cards.length, 0)
  return (
    <SiteShell title="个人主页" visit={props.visit}>
      <div data-block="me/Intro">
        <PageHeading
          eyebrow="我的"
          title="个人主页"
          lead={`你名下有 ${props.subjectCount} 个身份，现在代表「${props.actingName}」。下面列的是你全部身份参与的项目，不只是当前这一个身份的。`}
          aside={<ButtonLink href={PROJECT_PATHS.create} variant="primary">发起项目</ButtonLink>}
        />
      </div>

      <div class="mt-10">
        <Section
          id="todo"
          eyebrow="01"
          title="待办"
          description="需要你处理的事。"
        >
          <EmptyState
            title="现在没有待办。"
            description="确认方案、签署合约、出资、核对分账单这些事，随对应的功能建成之后出现在这里（B08 起）。"
          />
        </Section>

        <Section
          id="board"
          eyebrow="02"
          title="项目看板"
          description={
            total === 0 ? '按参与方式分组。' : `按参与方式分组，共 ${total} 个项目。`
          }
        >
          {total === 0 ? (
            <EmptyState
              title="你还没有参与任何项目。"
              description="你可以自己发起一个，或者从首页的项目流里找一个公开的项目申请加入。"
              action={
                <ButtonLink href={PROJECT_PATHS.create} size="sm">
                  发起项目
                </ButtonLink>
              }
            />
          ) : (
            <div class="space-y-10">
              {props.groups
                .filter((group) => group.cards.length > 0)
                .map((group) => (
                  <div data-board-group={group.key}>
                    <h3 class="text-xs tracking-label text-ink-mute">
                      {group.label}（{group.cards.length}）
                    </h3>
                    <p class="mt-1 mb-4 text-xs leading-relaxed text-ink-mute">{group.description}</p>
                    <ProjectCardGrid cards={group.cards} />
                  </div>
                ))}
            </div>
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
