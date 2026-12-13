/**
 * 行动面板：这个人在这个阶段，现在该做的那一件事。
 *
 * 面板上只放当前最该做的那一件，不把所有按钮堆上来。
 * 还没建成的动作（试算、确认方案、签约、出资）照实写明由哪块积木接上，不画假按钮。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { Textarea } from '../../../design/ui/Textarea'
import { PROJECT_ACTION_LABELS } from '../../../domain/lifecycle'
import type { ProjectAction, ProjectRole, ProjectStage } from '../../../domain/lifecycle'
import { PROJECT_PATHS } from '../paths'

type ActionPanelProps = {
  projectId: string
  role: ProjectRole
  stage: ProjectStage
  primary: { action: ProjectAction; text: string } | null
  /** 上一次申请填的内容和出错提示。 */
  applyDraft?: { value: string; error?: string }
}

/** 按当前最该做的那件事，给出对应的表单。 */
function PrimaryForm(props: ActionPanelProps) {
  const primary = props.primary
  if (primary === null) {
    return null
  }
  switch (primary.action) {
    case 'apply':
      return (
        <form method="post" action={PROJECT_PATHS.apply(props.projectId)} class="space-y-3">
          <Textarea
            name="note"
            id="apply-note"
            label="想说的话"
            rows={3}
            maxlength={200}
            hint="可以不写。发起方会看到它。"
            value={props.applyDraft?.value}
            error={props.applyDraft?.error}
          />
          <Button type="submit" variant="primary" size="sm" block>
            申请加入
          </Button>
        </form>
      )
    case 'publish':
      return (
        <p class="text-xs leading-relaxed text-ink-mute">
          在下面的“发布”一段里选好公开范围再发布。
        </p>
      )
    case 'advance':
      return (
        <p class="text-xs leading-relaxed text-ink-mute">在下面的“推进”一段里选下一个阶段。</p>
      )
    default:
      return null
  }
}

export function ActionPanel(props: ActionPanelProps) {
  const primary = props.primary
  return (
    <div data-block="projects/ActionPanel">
      <Card title="现在该做什么">
        {primary === null ? (
          <p class="text-xs leading-relaxed text-ink-mute">
            这一阶段你没有待办。项目有进展时，这里会显示该你做的那一件事。
          </p>
        ) : (
          <div class="space-y-3">
            <p class="text-sm text-ink">{PROJECT_ACTION_LABELS[primary.action]}</p>
            <p class="text-xs leading-relaxed text-ink-mute">{primary.text}</p>
            <PrimaryForm {...props} />
          </div>
        )}
      </Card>
    </div>
  )
}
