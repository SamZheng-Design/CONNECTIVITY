/**
 * 模板管理 · 首页。按状态分三个页签列出模板版本；下面是三层目录和维护目录的三张表单。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tabs } from '../../../design/ui/Tabs'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { TEMPLATE_LIST_LIMIT, TEMPLATE_STATUS_LABELS, TEMPLATE_STATUSES } from '../../library'
import type { TemplateAdminView } from '../../library'
import { DirectoryForms } from '../components/DirectoryForms'
import type { FormDraft } from '../components/DirectoryForms'
import { TemplateTree } from '../components/TemplateTree'
import { ADMIN_PATHS } from '../paths'
import { TEMPLATE_PATHS } from '../templates.paths'
import { DraftStartForm } from '../components/DraftStartForm'

type TemplateListPageProps = {
  visit: Visit
  view: TemplateAdminView
  notice?: NoticeMessage | null
  sector?: FormDraft
  unit?: FormDraft
  sbu?: FormDraft
  draft?: FormDraft
}

/** 某个状态的列表的网址。已发布是默认的，不带参数。 */
export function templateListHref(status: string): string {
  return status === 'published' ? TEMPLATE_PATHS.home : `${TEMPLATE_PATHS.home}?status=${status}`
}

type VersionRow = TemplateAdminView['versions'][number]

const COLUMNS: TableColumn<VersionRow>[] = [
  {
    key: 'path',
    header: '店型',
    cell: (row) => (
      <a href={TEMPLATE_PATHS.version(row.id)} class="text-ink underline-offset-4 hover:underline">
        {row.sbu_name}
      </a>
    )
  },
  {
    key: 'where',
    header: '所属',
    cell: (row) => (
      <span class="text-xs text-ink-mute">
        {row.sector_name} / {row.bu_name}
      </span>
    )
  },
  {
    key: 'version',
    header: '版本',
    cell: (row) => <span class="font-mono text-xs">v{row.version}</span>
  },
  { key: 'summary', header: '说明', cell: (row) => <span class="text-xs text-ink-soft">{row.summary}</span> },
  {
    key: 'time',
    header: '建于',
    cell: (row) => <span class="font-mono text-xs">{formatDateTime(row.created_at)}</span>
  },
  {
    key: 'open',
    header: '操作',
    align: 'right',
    cell: (row) => (
      <a href={TEMPLATE_PATHS.version(row.id)} class="text-xs text-ink underline underline-offset-4">
        查看
      </a>
    )
  }
]

export function TemplateListPage(props: TemplateListPageProps) {
  const counts = props.view.counts
  return (
    <SiteShell title="模板管理 · 运营后台" visit={props.visit}>
      <div class="mb-6">
        <Breadcrumbs items={[{ label: '运营后台', href: ADMIN_PATHS.home }, { label: '模板管理' }]} />
      </div>
      {props.notice !== null && props.notice !== undefined && (
        <div class="mb-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}
      <div data-block="admin/TemplateList">
        <PageHeading
          eyebrow="DeepConnect 内部"
          title="模板管理"
          lead="维护生意库：行业、业务、店型三层目录，以及每个店型下的模板版本。模板版本只增不改，发布之后内容固定，已经引用它的项目不受影响。"
        />
      </div>

      <div class="mt-10">
        <Section
          id="versions"
          eyebrow="01"
          title="模板版本"
          description={`一次最多列出 ${TEMPLATE_LIST_LIMIT} 个。`}
        >
          <div class="mb-5">
            <Tabs
              label="按状态查看模板版本"
              items={TEMPLATE_STATUSES.map((status) => ({
                label: TEMPLATE_STATUS_LABELS[status],
                count: counts[status] ?? 0,
                href: templateListHref(status),
                active: status === props.view.status
              }))}
            />
          </div>
          <Table
            caption="模板版本列表"
            columns={COLUMNS}
            rows={props.view.versions}
            emptyText="这个状态下还没有模板版本。"
          />
        </Section>

        <Section
          id="draft"
          eyebrow="02"
          title="新建草稿"
          description="给一个店型新开一版。同一个店型同一时间只能有一份草稿。"
        >
          <DraftStartForm tree={props.view.tree} draft={props.draft} />
        </Section>

        <Section
          id="tree"
          eyebrow="03"
          title="三层目录"
          description="行业 → 业务 → 店型。店型后面那串是它的编号。"
        >
          <TemplateTree tree={props.view.tree} />
        </Section>

        <Section
          id="directory"
          eyebrow="04"
          title="维护目录"
          description="先有行业，才能建业务；先有业务，才能建店型。"
        >
          <DirectoryForms tree={props.view.tree} sector={props.sector} unit={props.unit} sbu={props.sbu} />
        </Section>
      </div>
    </SiteShell>
  )
}
