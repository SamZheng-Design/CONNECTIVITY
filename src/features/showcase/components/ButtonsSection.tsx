/**
 * 陈列页 · 按钮。
 */
import { Button, ButtonLink } from '../../../design/ui/Button'
import type { ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen, SpecimenRow } from './Specimen'

type ButtonsSectionProps = {
  section: ShowcaseSectionView
}

export function ButtonsSection(props: ButtonsSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/ButtonsSection">
      <Specimen
        name="三种轻重"
        note="主要按钮是这一屏最该做的那件事；次要按钮是其他动作；文字按钮用于“取消”“稍后再说”。"
      >
        <SpecimenRow>
          <Button variant="primary">确认方案</Button>
          <Button variant="secondary">保存草稿</Button>
          <Button variant="quiet">取消</Button>
        </SpecimenRow>
      </Specimen>

      <Specimen name="小号" note="用在表格行内、卡片底部这类紧凑的位置。">
        <SpecimenRow>
          <Button variant="primary" size="sm">
            确认
          </Button>
          <Button variant="secondary" size="sm">
            查看
          </Button>
          <Button variant="quiet" size="sm">
            撤回
          </Button>
        </SpecimenRow>
      </Specimen>

      <Specimen
        name="不可用与处理中"
        note="不可用的按钮变浅、点不动；处理中的按钮保持原样但变淡，防止重复提交。"
      >
        <SpecimenRow>
          <Button variant="primary" disabled>
            确认方案
          </Button>
          <Button variant="secondary" disabled>
            保存草稿
          </Button>
          <Button variant="quiet" disabled>
            取消
          </Button>
          <Button variant="primary" busy>
            正在提交
          </Button>
        </SpecimenRow>
      </Specimen>

      <Specimen
        name="去另一个页面"
        note="外观是按钮，实际是链接。目标还没开放时不输出链接，不留点了报错的入口。"
      >
        <SpecimenRow>
          <ButtonLink href="/blueprint" variant="secondary">
            打开工程图
          </ButtonLink>
          <ButtonLink href="/showcase#buttons" variant="quiet">
            回到本节开头
          </ButtonLink>
          <ButtonLink href="/showcase/not-built" variant="secondary" disabled>
            还没建成的页面（尚未开放）
          </ButtonLink>
        </SpecimenRow>
      </Specimen>

      <Specimen name="撑满宽度" note="用在手机宽度下的表单底部，以及右侧的行动面板里。">
        <div class="max-w-xs space-y-2">
          <Button variant="primary" block>
            确认并继续
          </Button>
          <Button variant="secondary" block>
            返回上一步
          </Button>
        </div>
      </Specimen>
    </SectionFrame>
  )
}
