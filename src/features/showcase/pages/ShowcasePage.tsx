/**
 * 组件陈列页。把全部通用组件按用途分成十个分区摆出来，供设计走查和对照使用。
 *
 * 这一页本身就是整页骨架的第一个使用者：页头、版心、页面标题、分区、页脚都来自通用层。
 * 样品里出现的角色、金额、状态都是为展示版式而编的，不代表任何真实项目。
 */
import { Notice } from '../../../design/ui/Notice'
import { PageHeading } from '../../../design/ui/Page'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ButtonsSection } from '../components/ButtonsSection'
import { DataSection } from '../components/DataSection'
import { DebugSection } from '../components/DebugSection'
import { FeedbackSection } from '../components/FeedbackSection'
import { FiguresSection } from '../components/FiguresSection'
import { FormsSection } from '../components/FormsSection'
import { FoundationSection } from '../components/FoundationSection'
import { NavigationSection } from '../components/NavigationSection'
import { StatusSection } from '../components/StatusSection'
import { StructureSection } from '../components/StructureSection'
import type { ShowcaseView } from '../service'

type ShowcasePageProps = {
  view: ShowcaseView
  /** 这次访问：谁在看、他在哪一页。 */
  visit: Visit
}

export function ShowcasePage(props: ShowcasePageProps) {
  const view = props.view
  const sections = view.sectionById
  return (
    <SiteShell title="组件陈列" visit={props.visit} scripts={['islands/showcase/token-values.js']}>
      <div data-block="showcase/Intro">
        <PageHeading
          eyebrow="内部页面 · 设计底座"
          title="组件陈列"
          lead="全站页面都用这里的组件搭建。要改某个组件的样子，在这一页找到它，左侧写着它对应的文件；改完回到这一页，就能看到它在各种状态下是否都还正常。"
          aside={
            <StatGroup label="陈列页概要">
              <Stat label="分区" value={String(view.sections.length)} />
              <Stat label="源文件" value={String(view.fileCount)} />
            </StatGroup>
          }
        />
        <div class="mt-6 max-w-3xl">
          <Notice title="这一页的样品内容都是编的。">
            角色、金额、状态只用来展示版式，不代表任何真实的项目。平台上的真实内容从后面的积木开始出现。
          </Notice>
        </div>
        <nav class="mt-8" aria-label="本页目录">
          <ol class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {view.sections.map((section) => (
              <li>
                <a
                  href={`#${section.id}`}
                  class="flex items-baseline gap-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline"
                >
                  <span class="font-mono text-xs text-ink-mute">
                    {String(section.number).padStart(2, '0')}
                  </span>
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <div class="mt-10">
        <FoundationSection section={sections.foundation} colorGroups={view.colorGroups} />
        <ButtonsSection section={sections.buttons} />
        <StatusSection section={sections.status} />
        <FiguresSection section={sections.figures} timeSamples={view.timeSamples} />
        <FormsSection section={sections.forms} />
        <DataSection section={sections.data} allocations={view.allocations} totals={view.allocationTotals} />
        <FeedbackSection section={sections.feedback} />
        <NavigationSection
          section={sections.navigation}
          tabs={view.tabs}
          activeTabLabel={view.activeTabLabel}
        />
        <StructureSection
          section={sections.structure}
          navigation={view.navigation}
          sampleViewer={view.sampleViewer}
        />
        <DebugSection section={sections.debug} />
      </div>
    </SiteShell>
  )
}
