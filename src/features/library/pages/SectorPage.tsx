/**
 * Sector 页：一个行业下面有哪几类生意。
 */
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { DirectoryList } from '../components/DirectoryList'
import { LIBRARY_PATHS } from '../paths'
import type { SectorView } from '../service'

type SectorPageProps = {
  visit: Visit
  view: SectorView
}

export function SectorPage(props: SectorPageProps) {
  return (
    <SiteShell title={`${props.view.sector.name} · 生意库`} visit={props.visit} current="library">
      <div class="mb-6">
        <Breadcrumbs
          items={[{ label: '生意库', href: LIBRARY_PATHS.home }, { label: props.view.sector.name }]}
        />
      </div>
      <div data-block="library/Sector">
        <PageHeading eyebrow="行业" title={props.view.sector.name} lead={props.view.sector.summary} />
      </div>
      <div class="mt-10">
        <Section
          id="units"
          eyebrow="01"
          title="业务"
          description={`这个行业下有 ${props.view.units.length} 类生意。`}
        >
          {props.view.units.length === 0 ? (
            <EmptyState
              title="这个行业下还没有业务。"
              description="业务由 DeepConnect 运营人员在后台维护。"
            />
          ) : (
            <DirectoryList entries={props.view.units} childLabel="店型" />
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
