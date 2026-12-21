/**
 * 模板管理 · 一个版本。草稿能改内容；已发布和已停用的只能看。
 *
 * 草稿上每一个规模项、每一条参数和每一个角色后面都有一个“删除”按钮，
 * 「投资权益」一栏下面有定两组条款的表单；发布之后这些按钮和表单不再出现，
 * 数据库的触发器也拦着（见 migrations/0006_library.sql）。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { StatusTag } from '../../../design/ui/StatusTag'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { PARAMETER_FLOW_LABELS } from '../../../domain/model'
import { rightsLabel } from '../../../domain/terms'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import {
  CapitalSummary,
  LIBRARY_PATHS,
  PARAMETER_SOURCE_LABELS,
  ROLE_CATEGORY_LABELS,
  ROLE_REWARD_LABELS,
  ROLE_STAGE_LABELS,
  RoleDefault,
  SETTLEMENT_MODE_LABELS,
  TEMPLATE_STATUS_LABELS,
  TEMPLATE_STATUS_SHAPES
} from '../../library'
import type { ParameterView, QuantityView, RoleView, TemplateDetail } from '../../library'
import { CapitalForms } from '../components/CapitalForms'
import { DraftForms } from '../components/DraftForms'
import type { FormDraft } from '../components/DirectoryForms'
import { TemplateActions } from '../components/TemplateActions'
import { ADMIN_PATHS } from '../paths'
import { TEMPLATE_PATHS } from '../templates.paths'

type TemplateDetailPageProps = {
  visit: Visit
  detail: TemplateDetail
  notice?: NoticeMessage | null
  quantity?: FormDraft
  parameter?: FormDraft
  role?: FormDraft
  /** 两组条款那两张表单填错时的内容和提示。 */
  capital?: FormDraft
}

/** 一行后面的“删除”按钮。只有草稿上才显示。 */
function RemoveButton(props: { action: string; field: string; id: string }) {
  return (
    <form method="post" action={props.action} class="inline">
      <input type="hidden" name={props.field} value={props.id} />
      <Button type="submit" variant="quiet" size="sm">
        删除
      </Button>
    </form>
  )
}

export function TemplateDetailPage(props: TemplateDetailPageProps) {
  const content = props.detail.content
  const editable = content.status === 'draft'

  const quantityColumns: TableColumn<QuantityView>[] = [
    { key: 'label', header: '规模项', cell: (row) => row.label },
    {
      key: 'key',
      header: '标识',
      cell: (row) => <span class="font-mono text-xs text-ink-soft">{row.key}</span>
    },
    {
      key: 'value',
      header: '基准值',
      align: 'right',
      cell: (row) => <span class="font-mono text-sm tabular-nums">{row.value}</span>
    },
    { key: 'unit', header: '单位', cell: (row) => (row.unit === '' ? '—' : row.unit) },
    ...(editable
      ? [
          {
            key: 'remove',
            header: '操作',
            align: 'right' as const,
            cell: (row: QuantityView) => (
              <RemoveButton
                action={TEMPLATE_PATHS.removeQuantity(content.id)}
                field="quantityId"
                id={row.id}
              />
            )
          }
        ]
      : [])
  ]
  const parameterColumns: TableColumn<ParameterView>[] = [
    { key: 'label', header: '参数', cell: (row) => row.label },
    {
      key: 'flow',
      header: '算在哪',
      cell: (row) => (
        <Tag variant={row.flow === 'info' ? 'soft' : 'outline'}>{PARAMETER_FLOW_LABELS[row.flow]}</Tag>
      )
    },
    {
      key: 'value',
      header: '建议值',
      align: 'right',
      cell: (row) =>
        row.source === 'todo' ? (
          <span class="text-ink-mute">待补</span>
        ) : row.kind === 'money' && row.amountCents !== null ? (
          <Money cents={row.amountCents} />
        ) : (
          <span>{row.text ?? '—'}</span>
        )
    },
    { key: 'unit', header: '单位', cell: (row) => (row.unit === '' ? '—' : row.unit) },
    {
      key: 'source',
      header: '来源',
      cell: (row) => (
        <Tag variant={row.source === 'todo' ? 'soft' : 'outline'}>{PARAMETER_SOURCE_LABELS[row.source]}</Tag>
      )
    },
    {
      key: 'driver',
      header: '跟着什么变',
      cell: (row) => (
        <span class="text-xs text-ink-mute">
          {row.driverLabel === null ? '不随规模变' : `随${row.driverLabel}变`}
        </span>
      )
    },
    {
      key: 'period',
      header: '第几期',
      cell: (row) => <span class="text-xs text-ink-mute">{row.period === null ? '每期' : row.period}</span>
    },
    ...(editable
      ? [
          {
            key: 'remove',
            header: '操作',
            align: 'right' as const,
            cell: (row: ParameterView) => (
              <RemoveButton
                action={TEMPLATE_PATHS.removeParameter(content.id)}
                field="parameterId"
                id={row.id}
              />
            )
          }
        ]
      : [])
  ]

  const roleColumns: TableColumn<RoleView>[] = [
    {
      key: 'stage',
      header: '段',
      cell: (row) => (
        <Tag variant={row.stage === 'cost' ? 'soft' : 'outline'}>{ROLE_STAGE_LABELS[row.stage]}</Tag>
      )
    },
    { key: 'name', header: '角色', cell: (row) => row.name },
    { key: 'category', header: '类别', cell: (row) => <Tag>{ROLE_CATEGORY_LABELS[row.category]}</Tag> },
    {
      key: 'reward',
      header: '收益形式',
      cell: (row) => <Tag variant="soft">{ROLE_REWARD_LABELS[row.reward]}</Tag>
    },
    { key: 'default', header: '默认的数', align: 'right', cell: (row) => <RoleDefault role={row} /> },
    {
      key: 'rights',
      header: '一份带什么权益',
      cell: (row) => (
        <span class="text-xs leading-relaxed text-ink-soft" data-template-rights={row.id}>
          {rightsLabel(row)}
        </span>
      )
    },
    {
      key: 'basis',
      header: '钱按什么算',
      cell: (row) => (
        <span class="text-xs leading-relaxed text-ink-soft">{row.basis === '' ? '—' : row.basis}</span>
      )
    },
    {
      key: 'contribution',
      header: '贡献条款',
      cell: (row) => <span class="text-xs leading-relaxed text-ink-soft">{row.contribution}</span>
    },
    {
      key: 'benefit',
      header: '收益条款',
      cell: (row) => <span class="text-xs leading-relaxed text-ink-soft">{row.benefit}</span>
    },
    ...(editable
      ? [
          {
            key: 'remove',
            header: '操作',
            align: 'right' as const,
            cell: (row: RoleView) => (
              <RemoveButton action={TEMPLATE_PATHS.removeRole(content.id)} field="roleId" id={row.id} />
            )
          }
        ]
      : [])
  ]

  return (
    <SiteShell title={`${props.detail.path.sbu} v${content.version} · 模板管理`} visit={props.visit}>
      <div class="mb-6">
        <Breadcrumbs
          items={[
            { label: '运营后台', href: ADMIN_PATHS.home },
            { label: '模板管理', href: TEMPLATE_PATHS.home },
            { label: `${props.detail.path.sbu} v${content.version}` }
          ]}
        />
      </div>
      {props.notice !== null && props.notice !== undefined && (
        <div class="mb-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}
      <div data-block="admin/TemplateDetail">
        <PageHeading
          eyebrow={`${props.detail.path.sector} / ${props.detail.path.unit}`}
          title={`${props.detail.path.sbu} v${content.version}`}
          lead={content.summary}
          badge={
            <StatusTag shape={TEMPLATE_STATUS_SHAPES[content.status]} framed>
              {TEMPLATE_STATUS_LABELS[content.status]}
            </StatusTag>
          }
        />
      </div>

      <div class="mt-10">
        <Section
          id="about"
          eyebrow="01"
          title="这一版"
          description={`${SETTLEMENT_MODE_LABELS[content.settlementMode]}。建于 ${formatDateTime(content.createdAt)}。${
            content.publishedAt === null ? '尚未发布。' : `发布于 ${formatDateTime(content.publishedAt)}。`
          }`}
          aside={
            <a
              href={LIBRARY_PATHS.sbu(props.detail.path.sbuId)}
              class="text-xs text-ink underline underline-offset-4"
            >
              在生意库里看这个店型
            </a>
          }
        >
          {content.note === '' ? (
            <p class="text-sm text-ink-mute">没有写版本说明。</p>
          ) : (
            <p class="max-w-2xl text-sm leading-relaxed text-ink-soft">{content.note}</p>
          )}
        </Section>

        <Section
          id="quantities"
          eyebrow="02"
          title="规模项"
          description={`${content.quantities.length} 个。这门生意用什么描述规模；参数可以跟着它变。`}
        >
          <Table
            caption="这一版的规模项"
            columns={quantityColumns}
            rows={content.quantities}
            emptyText="还没有规模项。没有规模项时，每一条参数都不随规模变。"
          />
        </Section>
        <Section
          id="parameters"
          eyebrow="03"
          title="建议的经营账参数"
          description={`${content.parameters.length} 条。标“待补”的不当作 0。`}
        >
          <Table
            caption="这一版的建议经营账参数"
            columns={parameterColumns}
            rows={content.parameters}
            emptyText="还没有参数。"
          />
        </Section>

        <Section
          id="roles"
          eyebrow="04"
          title="默认角色"
          description={`${content.roles.length} 个。条款只存在于角色上。成本段（房东、教练、员工）和分配段（投资人、发起方）的角色都在这里，他们都在平台上签约、从项目账户收钱。`}
        >
          <Table
            caption="这一版的默认角色"
            columns={roleColumns}
            rows={content.roles}
            emptyText="还没有角色。至少加一个才能发布。"
          />
        </Section>

        <Section
          id="capital"
          eyebrow="05"
          title="投资权益"
          description="债权和收入分成各最多一组条款；股权没有条款，每一股都一样。套用到项目时原样抄过去，发起方可以再改。"
        >
          <CapitalSummary capital={content.capital} />
          {editable && (
            <div class="mt-8">
              <CapitalForms versionId={content.id} capital={content.capital} draft={props.capital} />
            </div>
          )}
        </Section>

        {editable && (
          <Section
            id="edit"
            eyebrow="06"
            title="往草稿里加内容"
            description="只有草稿能改。发布之后这三张表单就不再出现。先加规模项，参数才有得跟。"
          >
            <DraftForms
              versionId={content.id}
              quantities={content.quantities}
              quantity={props.quantity}
              parameter={props.parameter}
              role={props.role}
            />
          </Section>
        )}

        <Section
          id="actions"
          eyebrow={editable ? '07' : '06'}
          title="这一版可以做的事"
          description="模板版本只增不改：发布之后内容固定，已引用它的项目不受影响。"
        >
          <TemplateActions versionId={content.id} status={content.status} roleCount={content.roles.length} />
        </Section>
      </div>
    </SiteShell>
  )
}
