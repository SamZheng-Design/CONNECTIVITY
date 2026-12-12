/**
 * 运营后台首页。只有运营人员能看。列出后台的全部栏目，以及各自有多少件事等着处理。
 */
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { SectionList } from '../components/SectionList'
import type { AdminHomeEntry } from '../service'

type AdminHomePageProps = {
  visit: Visit
  entries: AdminHomeEntry[]
}

export function AdminHomePage(props: AdminHomePageProps) {
  const open = props.entries.filter((entry) => entry.available).length
  return (
    <SiteShell title="运营后台" visit={props.visit}>
      <div data-block="admin/Home">
        <PageHeading
          eyebrow="DeepConnect 内部"
          title="运营后台"
          lead="运营人员的工作台。这里做的每一件事都会留下操作记录：谁、什么时候、对什么、做了什么。"
        />
      </div>
      <div class="mt-10">
        <Section
          id="sections"
          eyebrow="01"
          title="栏目"
          description={`共 ${props.entries.length} 个栏目，已开放 ${open} 个。没开放的不是链接。`}
        >
          <SectionList entries={props.entries} />
        </Section>
      </div>
    </SiteShell>
  )
}
