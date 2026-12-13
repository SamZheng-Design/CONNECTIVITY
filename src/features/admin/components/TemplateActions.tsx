/**
 * 一个模板版本上可以做的事：发布、丢弃（草稿），停用（已发布）。
 * 已停用的版本没有可做的事，只写一句说明。
 */
import { Button } from '../../../design/ui/Button'
import type { TemplateStatus } from '../../library'
import { TEMPLATE_PATHS } from '../templates.paths'

type TemplateActionsProps = {
  versionId: string
  status: TemplateStatus
  /** 现在有几个角色。一个都没有时发布按钮不可用。 */
  roleCount: number
}

export function TemplateActions(props: TemplateActionsProps) {
  if (props.status === 'retired') {
    return (
      <p class="text-xs leading-relaxed text-ink-mute" data-block="admin/TemplateActions">
        这一版已经停用，新项目选不到它。已经引用它的项目照旧，所以它不会被删除。
      </p>
    )
  }
  if (props.status === 'published') {
    return (
      <div class="space-y-3" data-block="admin/TemplateActions">
        <p class="text-xs leading-relaxed text-ink-mute">
          这一版已经发布，内容固定不变。要改请基于它另起一版。
        </p>
        <form method="post" action={TEMPLATE_PATHS.retire(props.versionId)} data-template-action="retire">
          <Button type="submit" size="sm">
            停用这一版
          </Button>
        </form>
      </div>
    )
  }
  return (
    <div class="space-y-3" data-block="admin/TemplateActions">
      <p class="text-xs leading-relaxed text-ink-mute">
        {props.roleCount === 0
          ? '还没有角色。至少加一个角色才能发布。'
          : '发布之后这一版就固定了，改不动也删不掉。'}
      </p>
      <div class="flex flex-wrap gap-3">
        <form method="post" action={TEMPLATE_PATHS.publish(props.versionId)} data-template-action="publish">
          <Button type="submit" variant="primary" size="sm" disabled={props.roleCount === 0}>
            发布这一版
          </Button>
        </form>
        <form method="post" action={TEMPLATE_PATHS.discard(props.versionId)} data-template-action="discard">
          <Button type="submit" size="sm">
            丢弃草稿
          </Button>
        </form>
      </div>
    </div>
  )
}
