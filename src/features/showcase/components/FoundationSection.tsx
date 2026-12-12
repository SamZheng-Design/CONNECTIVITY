/**
 * 陈列页 · 颜色与字体。
 *
 * 色块旁边的数值一开始是空的：页面打开后由交互块 ../islands/token-values.ts 从实际生效的样式里读出来填上。
 * 所以这里显示的永远是当前真正在用的值，换肤之后不用改这个文件。
 */
import type { ShowcaseSectionView, ShowcaseView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type FoundationSectionProps = {
  section: ShowcaseSectionView
  colorGroups: ShowcaseView['colorGroups']
}

/** 字号层级的样品。class 必须写成完整的字面量，构建时才会生成对应的样式。 */
const TYPE_SCALE: { name: string; rule: string; sample: string; class: string }[] = [
  {
    name: '页面标题',
    rule: '一个页面只有一个',
    sample: '围绕项目的协作',
    class: 'text-title font-medium tracking-tight text-ink'
  },
  {
    name: '分区标题',
    rule: '页面里的每个分区',
    sample: '角色与分配',
    class: 'text-lg font-medium tracking-tight text-ink'
  },
  {
    name: '正文',
    rule: '成段的内容',
    sample: '条件谈定后，在平台上按标准合约签约。',
    class: 'text-sm leading-relaxed text-ink'
  },
  {
    name: '说明',
    rule: '比正文浅一级',
    sample: '说明性文字比正文浅一级。',
    class: 'text-xs leading-relaxed text-ink-mute'
  },
  {
    name: '小标题',
    rule: '栏目名、卡片标题',
    sample: '当前位置',
    class: 'text-xs tracking-label text-ink-mute'
  },
  {
    name: '等宽',
    rule: '编号、路径、数字',
    sample: 'B01 · src/design/ui · 12,345.67',
    class: 'font-mono text-xs text-ink'
  }
]

export function FoundationSection(props: FoundationSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/FoundationSection">
      {props.colorGroups.map((group) => (
        <Specimen name={group.name}>
          <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {group.tokens.map((token) => (
              <li class="flex gap-3 border border-line bg-surface p-3">
                <span class={`block h-12 w-12 shrink-0 border border-line-strong ${token.swatch}`}></span>
                <span class="min-w-0 text-xs leading-relaxed">
                  <span class="block font-medium text-ink">{token.name}</span>
                  <span class="block text-ink-mute">{token.usage}</span>
                  <span class="mt-1 block font-mono text-[11px] text-ink-mute">
                    <span class="block break-all">{token.variable}</span>
                    <span class="block whitespace-nowrap text-ink" data-token-value={token.variable}></span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Specimen>
      ))}

      <Specimen name="字号层级" note="层级靠字号、字重、墨色深浅三者配合拉开，不靠把一切加粗。">
        <ul class="border-t border-line">
          {TYPE_SCALE.map((item) => (
            <li class="grid gap-x-6 gap-y-1 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] sm:items-baseline">
              <span class="text-xs text-ink-mute">
                {item.name}
                <span class="ml-2 text-ink-faint">{item.rule}</span>
              </span>
              <span class={item.class}>{item.sample}</span>
            </li>
          ))}
        </ul>
      </Specimen>

      <Specimen name="斜纹" note="只有一个用途：标出模拟的内容。">
        <div class="hatch h-12 border border-line-strong"></div>
      </Specimen>
    </SectionFrame>
  )
}
