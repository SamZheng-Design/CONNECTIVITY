/**
 * 陈列页 · 提示、空状态与加载。
 */
import { Button, ButtonLink } from '../../../design/ui/Button'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Skeleton, Spinner } from '../../../design/ui/Loading'
import { Notice } from '../../../design/ui/Notice'
import type { ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type FeedbackSectionProps = {
  section: ShowcaseSectionView
}

export function FeedbackSection(props: FeedbackSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/FeedbackSection">
      <Specimen
        name="提示条"
        note="四种语气靠方块的形状和边框的轻重区分。每条都说清发生了什么、下一步是什么。"
      >
        <div class="max-w-3xl space-y-3">
          <Notice title="方案在所有成员确认之前可以随时修改。">修改后会生成一个新版本。</Notice>
          <Notice tone="success" title="你已确认当前方案。">
            其他成员确认后，项目进入下一阶段。
          </Notice>
          <Notice
            tone="warning"
            title="方案已更新，之前的确认已清零。"
            action={
              <Button size="sm" variant="secondary">
                查看改动
              </Button>
            }
          >
            请查看新版本后重新确认。
          </Notice>
          <Notice tone="error" title="这次操作没有完成。">
            请稍后再试。如果反复出现，请把页面底部的请求编号发给我们。
          </Notice>
        </div>
      </Specimen>

      <Specimen name="空状态" note="说清这里为什么是空的。有下一步可做时给出入口，没有就不放按钮。">
        <div class="grid gap-4 md:grid-cols-2">
          <EmptyState
            title="还没有任何内容"
            description="这是空状态带一个入口的样子。按钮指向接下来最该做的那一件事。"
            action={
              <ButtonLink href="/showcase#feedback" size="sm">
                回到本节开头
              </ButtonLink>
            }
          />
          <EmptyState
            title="这一期还没有结算"
            description="结算完成后，分账单会出现在这里。现在不需要做任何事。"
          />
        </div>
      </Specimen>

      <Specimen
        name="加载"
        note="小范围的等待用转圈加一句话；整块内容还没到时用占位条。系统里关掉了动画时两者保持静止。"
      >
        <div class="grid max-w-3xl gap-x-10 gap-y-6 sm:grid-cols-[auto_1fr] sm:items-start">
          <Spinner label="正在计算" />
          <Skeleton label="正在加载内容" lines={4} />
        </div>
      </Specimen>
    </SectionFrame>
  )
}
