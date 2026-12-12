/**
 * 陈列页 · 调试开关。
 */
import { ButtonLink } from '../../../design/ui/Button'
import type { ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen, SpecimenRow } from './Specimen'

type DebugSectionProps = {
  section: ShowcaseSectionView
}

const STEPS: string[] = [
  '在任何页面的网址后面加上 ?debug=1。',
  '每个功能块出现虚线外框，左上角是它的名字，例如 showcase/ButtonsSection。',
  '点一下名字就复制了。把它和想改的内容一起发给开发者。',
  '名字里斜杠前面是功能目录，后面是组件名，据此能直接找到文件。',
  '开关在当前标签页里一直开着，点到别的页面也保持。网址后面加 ?debug=0，或点左下角的“关闭”，才会关掉。'
]

export function DebugSection(props: DebugSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/DebugSection">
      <Specimen name="怎么用">
        <ol class="max-w-3xl space-y-2 text-sm leading-relaxed text-ink-soft">
          {STEPS.map((step, index) => (
            <li class="flex gap-3">
              <span class="shrink-0 font-mono text-xs leading-6 text-ink-mute">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </Specimen>

      <Specimen name="在这一页上试试">
        <SpecimenRow>
          <ButtonLink href="/showcase?debug=1#debug" variant="secondary" data-debug-open>
            打开调试开关
          </ButtonLink>
          <ButtonLink href="/showcase?debug=0#debug" variant="quiet" data-debug-off>
            关闭
          </ButtonLink>
        </SpecimenRow>
      </Specimen>
    </SectionFrame>
  )
}
