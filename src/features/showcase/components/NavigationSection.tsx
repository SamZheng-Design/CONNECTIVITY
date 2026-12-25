/**
 * 陈列页 · 页签与面包屑。
 */
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { Tabs } from '../../../design/ui/Tabs'
import type { ShowcaseSectionView, TabSample } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type NavigationSectionProps = {
  section: ShowcaseSectionView
  tabs: TabSample[]
  /** 当前选中的页签的名称。 */
  activeTabLabel: string
}

export function NavigationSection(props: NavigationSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/NavigationSection">
      <Specimen name="页签" note="点一下试试：网址会变，页面重新打开后仍停在这一项。">
        <Tabs label="页签样品" items={props.tabs} />
        <p class="mt-4 text-xs leading-relaxed text-ink-mute" data-active-tab>
          当前选中：<span class="text-ink">{props.activeTabLabel}</span>
          。页签下方本该是这一项的内容；这里只陈列页签本身。
        </p>
      </Specimen>

      {/*
        这一件不标当前项，也不放名叫“合约”的页签：走查脚本（tests/walkthrough/walk.ts）靠
        “当前项只有一个”“名叫合约的页签只有一个”来点上面那件样品。
      */}
      <Specimen
        name="分组的页签"
        note="相邻的几项写上同一个组名，就排在一起，组名写在上方。项目页签用它按模块分组。"
      >
        <Tabs
          label="分组页签样品"
          items={[
            { label: '概览', href: '/showcase#navigation' },
            { label: '生意', href: '/showcase#navigation', group: '商业' },
            { label: '各方', href: '/showcase#navigation', group: '利益' },
            { label: '方案', href: '/showcase#navigation', group: '利益', count: 2 },
            { label: '募资', href: '/showcase#navigation', group: '利益' },
            { label: '结算', href: '/showcase#navigation', group: '清结算' }
          ]}
        />
      </Specimen>

      <Specimen name="面包屑" note="从上级到本页。最后一级是本页，不带链接。">
        <Breadcrumbs
          items={[
            { label: '组件陈列', href: '/showcase' },
            { label: '页签与面包屑', href: '/showcase#navigation' },
            { label: '本页' }
          ]}
        />
      </Specimen>
    </SectionFrame>
  )
}
