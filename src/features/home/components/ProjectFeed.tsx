/**
 * 首页的项目流。
 *
 * 现在只有空状态：项目功能在积木 B05 建成，在那之前平台上没有项目，这里照实说，不放样品。
 * B05 把它换成真实的项目卡片流和筛选。
 */
import { EmptyState } from '../../../design/ui/EmptyState'

export function ProjectFeed() {
  return (
    <div data-block="home/ProjectFeed">
      <EmptyState
        title="还没有公开的项目"
        description="项目功能尚未开放。开放之后，公开的项目以卡片的形式排在这里，每张卡片一个主数字，可以按行业和阶段筛选。"
      />
    </div>
  )
}
