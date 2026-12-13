/**
 * BU 页：一类生意下面有哪几种店型。
 */
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { DirectoryList } from '../components/DirectoryList'
import { LIBRARY_PATHS } from '../paths'
import type { BusinessUnitView } from '../service'

type BusinessUnitPageProps = {
  visit: Visit
  view: BusinessUnitView
}

export function BusinessUnitPage(props: BusinessUnitPageProps) {
  return (
    <SiteShell title={`${props.view.unit.name} · 生意库`} visit={props.visit} current="library">
      <div class="mb-6">
        <Breadcrumbs
          items={[
            { label: '生意库', href: LIBRARY_PATHS.home },
            { label: props.view.sector.name, href: LIBRARY_PATHS.sector(props.view.sector.slug) },
            { label: props.view.unit.name }
          ]}
        />
      </div>
      <div data-block="library/BusinessUnit">
        <PageHeading eyebrow="业务" title={props.view.unit.name} lead={props.view.unit.summary} />
      </div>
      <div class="mt-10">
        <Section
          id="sbus"
          eyebrow="01"
          title="店型"
          description={`这类生意下有 ${props.view.sbus.length} 种店型。点进去看它的模型摘要和默认角色。`}
        >
          {props.view.sbus.length === 0 ? (
            <EmptyState
              title="这类生意下还没有店型。"
              description="店型由 DeepConnect 运营人员在后台维护。"
            />
          ) : (
            <DirectoryList entries={props.view.sbus} />
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
