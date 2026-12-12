/**
 * 陈列页一个分区的外框：序号、名称、说明、对应的源文件，以及右侧摆样品的地方。
 */
import type { Child } from 'hono/jsx'
import { Section } from '../../../design/ui/Page'
import { pickPassThrough } from '../../../design/ui/shared'
import type { PassThroughAttributes } from '../../../design/ui/shared'
import type { ShowcaseSectionView } from '../service'

/** 调用时要带上 data-block，写明这个分区的功能块名字，供调试开关显示。 */
type SectionFrameProps = PassThroughAttributes & {
  section: ShowcaseSectionView
  children?: Child
}

/** 把序号写成两位数字。 */
function formatNumber(number: number): string {
  return String(number).padStart(2, '0')
}

export function SectionFrame(props: SectionFrameProps) {
  const section = props.section
  return (
    <Section
      id={section.id}
      eyebrow={formatNumber(section.number)}
      title={section.title}
      description={section.summary}
      {...pickPassThrough(props)}
      aside={
        <ul class="space-y-1 font-mono text-[11px] leading-relaxed text-ink-mute" aria-label="对应的源文件">
          {section.files.map((file) => (
            <li class="break-all">{file}</li>
          ))}
        </ul>
      }
    >
      <div class="space-y-8">{props.children}</div>
    </Section>
  )
}
