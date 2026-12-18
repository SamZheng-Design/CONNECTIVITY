/**
 * 陈列页 · 标签与状态。
 */
import { DemoTag } from '../../../design/ui/Demo'
import { Mark } from '../../../design/ui/Mark'
import type { MarkShape } from '../../../design/ui/Mark'
import { SimulatedRegion, SimulatedTag } from '../../../design/ui/Simulated'
import { StatusTag } from '../../../design/ui/StatusTag'
import { Tag } from '../../../design/ui/Tag'
import type { ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen, SpecimenRow } from './Specimen'

type StatusSectionProps = {
  section: ShowcaseSectionView
}

/** 五种形状各自的含义和一个用例。 */
const SHAPES: { shape: MarkShape; meaning: string; example: string }[] = [
  { shape: 'solid', meaning: '实心：已完成、已生效', example: '已签署' },
  { shape: 'half', meaning: '半实心：进行中', example: '确认中' },
  { shape: 'hollow', meaning: '空心：等待中', example: '待确认' },
  { shape: 'faint', meaning: '浅空心：还没开始', example: '未开始' },
  { shape: 'cross', meaning: '划线：终止、驳回', example: '已终止' }
]

export function StatusSection(props: StatusSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/StatusSection">
      <Specimen name="五种形状" note="全站的状态都对应到这五种形状之一，读法处处一致。">
        <ul class="grid gap-x-8 gap-y-3 text-xs text-ink-soft sm:grid-cols-2 xl:grid-cols-3">
          {SHAPES.map((item) => (
            <li class="flex items-center gap-3">
              <Mark shape={item.shape} />
              <span>{item.meaning}</span>
            </li>
          ))}
        </ul>
      </Specimen>

      <Specimen name="状态标签" note="放在表格和列表里时不加边框；单独出现时加边框。">
        <div class="space-y-3">
          <SpecimenRow>
            {SHAPES.map((item) => (
              <StatusTag shape={item.shape}>{item.example}</StatusTag>
            ))}
          </SpecimenRow>
          <SpecimenRow>
            {SHAPES.map((item) => (
              <StatusTag shape={item.shape} framed>
                {item.example}
              </StatusTag>
            ))}
          </SpecimenRow>
        </div>
      </Specimen>

      <Specimen name="标签" note="表示分类和属性，不表示状态。">
        <SpecimenRow>
          <Tag>固定报酬</Tag>
          <Tag>收入分成</Tag>
          <Tag variant="soft">资金</Tag>
          <Tag variant="soft">专业技能</Tag>
          <Tag variant="solid">发起方</Tag>
        </SpecimenRow>
      </Specimen>

      <Specimen name="“示意”标签" note="贴在模拟内容的标题或数字旁边。鼠标停留时说明具体模拟了什么。">
        <p class="flex flex-wrap items-center gap-3 text-sm text-ink">
          <span>项目账户余额</span>
          <SimulatedTag reason="项目账户是平台内部的台账，没有真实资金流动。" />
        </p>
      </Specimen>

      <Specimen
        name="“演示”标签"
        note="放在项目、参与方、帖子的名字前面，说明这个对象是演示示例。和“示意”不是一回事：示意说的是某个环节是模拟的。"
      >
        <p class="flex flex-wrap items-center gap-2 text-sm text-ink">
          <DemoTag />
          <span>城西室内网球馆</span>
        </p>
      </Specimen>

      <Specimen name="“示意”区域" note="一整块内容都是模拟的时候，把它框起来，顶上写明模拟的是什么。">
        <SimulatedRegion note="短信验证码是模拟的：验证码直接显示在页面上，不会真的发出短信。">
          <p class="text-xs text-ink-mute">本次验证码</p>
          <p class="mt-1 font-mono text-xl tracking-[0.3em] text-ink">000000</p>
        </SimulatedRegion>
      </Specimen>
    </SectionFrame>
  )
}
