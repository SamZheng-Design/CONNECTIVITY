/**
 * 首页的项目流：公开的项目，新发布的在前。
 *
 * 卡片本身由项目功能提供（src/features/projects），首页、生意库、个人看板用的是同一个，
 * 所以改卡片只改一处。平台上还没有公开项目时给空状态。演示项目的卡片带 Demo 标记。
 */
import { EmptyState } from '../../../design/ui/EmptyState'
import { ProjectCardGrid } from '../../projects'
import type { ProjectCardData } from '../../projects'

type ProjectFeedProps = {
  cards: ProjectCardData[]
}

export function ProjectFeed(props: ProjectFeedProps) {
  return (
    <div data-block="home/ProjectFeed">
      {props.cards.length === 0 ? (
        <EmptyState
          title="还没有公开的项目"
          description="已经发布并选择“公开到首页”的项目会排在这里。仅邀请的项目不在其中，只有拿到邀请链接的人进得去。"
        />
      ) : (
        <ProjectCardGrid cards={props.cards} />
      )}
    </div>
  )
}
