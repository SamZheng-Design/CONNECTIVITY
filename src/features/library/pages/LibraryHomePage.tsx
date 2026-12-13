/**
 * 生意库首页：全部行业大类。所有人都能看，不用登录。
 */
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { DirectoryList } from '../components/DirectoryList'
import type { LibraryHomeView } from '../service'

type LibraryHomePageProps = {
  visit: Visit
  view: LibraryHomeView
}

export function LibraryHomePage(props: LibraryHomePageProps) {
  const templates = props.view.sectors.reduce((total, sector) => total + sector.templates, 0)
  return (
    <SiteShell title="生意库" visit={props.visit} current="library">
      <div data-block="library/Home">
        <PageHeading
          eyebrow="生意库"
          title="生意库"
          lead="平台按行业、业务、店型三层整理生意的做法。每个店型下面是一套模板：建议的经营账参数，和一组默认角色及条款。发起项目时从这里选一版，再按自己的情况改。"
        />
      </div>
      <div class="mt-10">
        <Section
          id="sectors"
          eyebrow="01"
          title="行业"
          description={`共 ${props.view.sectors.length} 个行业，${templates} 个已发布的模板。`}
        >
          {props.view.sectors.length === 0 ? (
            <EmptyState
              title="生意库里还没有内容。"
              description="行业、业务、店型和模板由 DeepConnect 运营人员在后台维护。等第一个模板发布之后，这里就会列出来。"
            />
          ) : (
            <DirectoryList entries={props.view.sectors} childLabel="业务" />
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
