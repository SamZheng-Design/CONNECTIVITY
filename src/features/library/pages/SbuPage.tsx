/**
 * SBU 页：一个店型的模型摘要、规模项、建议参数、默认角色，以及版本记录。
 *
 * 前台看不到草稿。当前给新项目用的是最新的已发布版本；此前的版本列在下面，
 * 因为老项目仍然引用着它们（模板版本只增不改）。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { EmptyState } from '../../../design/ui/EmptyState'
import { PageHeading, Section } from '../../../design/ui/Page'
import { StatusTag } from '../../../design/ui/StatusTag'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { CapitalSummary } from '../components/CapitalSummary'
import { ParameterTable } from '../components/ParameterTable'
import { QuantityList } from '../components/QuantityList'
import { RoleTable } from '../components/RoleTable'
import { VersionHistory } from '../components/VersionHistory'
import { SETTLEMENT_MODE_LABELS, TEMPLATE_STATUS_LABELS, TEMPLATE_STATUS_SHAPES } from '../labels'
import { LIBRARY_PATHS } from '../paths'
import type { SbuView } from '../service'

type SbuPageProps = {
  visit: Visit
  view: SbuView
}

export function SbuPage(props: SbuPageProps) {
  const current = props.view.current
  return (
    <SiteShell title={`${props.view.sbu.name} · 生意库`} visit={props.visit} current="library">
      <div class="mb-6">
        <Breadcrumbs
          items={[
            { label: '生意库', href: LIBRARY_PATHS.home },
            { label: props.view.sector.name, href: LIBRARY_PATHS.sector(props.view.sector.slug) },
            {
              label: props.view.unit.name,
              href: LIBRARY_PATHS.businessUnit(props.view.sector.slug, props.view.unit.slug)
            },
            { label: props.view.sbu.name }
          ]}
        />
      </div>
      <div data-block="library/Sbu">
        <PageHeading
          eyebrow="店型"
          title={props.view.sbu.name}
          lead={props.view.sbu.summary}
          badge={
            current === null ? undefined : (
              <StatusTag shape={TEMPLATE_STATUS_SHAPES[current.status]} framed>
                模板 v{current.version} · {TEMPLATE_STATUS_LABELS[current.status]}
              </StatusTag>
            )
          }
        />
      </div>

      {current === null ? (
        <div class="mt-10">
          <Section id="template" eyebrow="01" title="模板" description="这个店型还没有可用的模板。">
            <EmptyState
              title="还没有发布过模板。"
              description="模板由 DeepConnect 运营人员在后台建好并发布。发布之后，这里会显示建议的经营账参数和默认角色。"
            />
          </Section>
        </div>
      ) : (
        <>
          <div class="mt-10">
            <Section
              id="summary"
              eyebrow="01"
              title="这一版"
              description={`v${current.version}。${SETTLEMENT_MODE_LABELS[current.settlementMode]}。${
                current.publishedAt === null ? '尚未发布' : `发布于 ${formatDateTime(current.publishedAt)}`
              }。`}
            >
              <p class="max-w-2xl text-sm leading-relaxed text-ink-soft">{current.summary}</p>
              {current.note !== '' && (
                <p class="mt-3 max-w-2xl text-xs leading-relaxed text-ink-mute">{current.note}</p>
              )}
            </Section>
          </div>

          <Section
            id="quantities"
            eyebrow="02"
            title="规模"
            description="这门生意用什么描述规模。下面的参数是在这个规模下填的；套用到项目之后改规模，跟着它变的参数一起动。"
          >
            <QuantityList quantities={current.quantities} />
          </Section>
          <Section
            id="parameters"
            eyebrow="03"
            title="建议的经营账参数"
            description="每一项都写明算在哪、从哪来。标“待补”的还没有数，发起项目时要自己填，不按 0 计算。"
          >
            <ParameterTable parameters={current.parameters} />
          </Section>

          <Section
            id="roles"
            eyebrow="04"
            title="默认角色"
            description="模板给的是一套默认条款和默认的数。套用到项目之后可以增减角色、另定数。条款只存在于角色上。"
          >
            <RoleTable roles={current.roles} />
          </Section>

          <Section
            id="capital"
            eyebrow="05"
            title="投资权益"
            description="出钱的人换到的是哪一类权益：债权、收入分成，还是股权。三类可选，可以合并持有；同一类的条款对每个人都一样。"
          >
            <CapitalSummary capital={current.capital} />
          </Section>
        </>
      )}

      {props.view.history.length > 0 && (
        <Section
          id="history"
          eyebrow={current === null ? '02' : '05'}
          title="此前的版本"
          description="模板版本只增不改。改动产生新版本，已经按旧版本发起的项目不受影响。"
        >
          <VersionHistory items={props.view.history} />
        </Section>
      )}
    </SiteShell>
  )
}
