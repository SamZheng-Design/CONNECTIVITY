/**
 * 项目页 · 生意：这门生意怎么算，各方分多少。
 *
 * 空项目进来时，这一页给两个口子（这是建项目那一步刻意推迟到这里的那个选择）：
 *   套用一个已认证的模型   把那一版抄一份进来，抄完两边各走各的
 *   自己从零搭            空着往里加量、加参数、加角色，相当于自己造一个模板
 *
 * 填过之后显示两本账，顺序就是 R4 的顺序：
 *   先经营账   这门生意本身赚不赚钱。它不认识谁出钱、谁分成。
 *   后参与账   在上面那份账的基础上，各方分多少。
 * 两本账在页面上也必须分开摆，不能混成一张表——
 * 混在一起的那一刻，「这门生意行不行」和「我能拿多少」就分不清了。
 *
 * 再往下是「投资权益」：债权和收入分成的条款、每个角色的一份带着什么。
 * 上面的试算、方案、合约和每一期的结算，照的都是这一栏。
 *
 * 改得了的人（发起方）在三张表上都看得到「改」和「删除」：
 * 套用来的模型不是定死的，抄过来之后就是这个项目自己的（DR-049）。
 */
import { Money } from '../../../design/ui/Money'
import { Button, ButtonLink } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tabs } from '../../../design/ui/Tabs'
import { Tag } from '../../../design/ui/Tag'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { BuildForms } from '../components/BuildForms'
import { CapitalPanel } from '../components/CapitalPanel'
import { ParameterList } from '../components/ParameterList'
import { QuantityPanel } from '../components/QuantityPanel'
import { RoleList } from '../components/RoleList'
import type { ProjectModelView } from '../service'

/** 一个可以套用的模型。 */
export type ModelChoice = {
  id: string
  label: string
}

type ProjectModelPageProps = {
  visit: Visit
  /** 这是哪个项目。页头和页签用。 */
  project: { id: string; name: string; code: string; href: string }
  /** 本页地址与提交地址，由 projects 功能给出，这里不自己拼。 */
  paths: {
    model: string
    /** 各方那一页：这里只说每项多少钱，人在那一页。 */
    roles: string
    applyTemplate: string
    addQuantity: string
    addParameter: string
    addRole: string
    setQuantity: string
    removeQuantity: string
    setParameter: string
    removeParameter: string
    setRole: string
    removeRole: string
    setRoleRights: string
    setDebtTerms: string
    setShareTerms: string
  }
  view: ProjectModelView
  /** 可以套用的模型。只在空项目、而且访问者改得了时才用得上。 */
  choices: ModelChoice[]
  notice?: NoticeMessage | null
  errors?: Record<string, string>
  /** 填错时把原来填的内容放回表单里，不让人重打一遍。 */
  values?: Record<string, string>
}

type ShareRow = {
  roleName: string
  stageLabel: string
  amountCents: number
  basis: string
}

/**
 * 这张表写的是**每个角色这一项总共多少钱**，不写人名。
 *
 * 一个角色就是这门生意里的一项支出或一笔分配：「房租」这一项总共 8 万，
 * 数额由这门生意决定，和「有几个房东」无关。碰到两个房东分这 8 万，
 * 那是下一页的事（各方）；要是他们各收各的，那本来就该是两个角色、两项。
 */
const SHARE_COLUMNS: TableColumn<ShareRow>[] = [
  { key: 'role', header: '角色', cell: (row) => row.roleName },
  { key: 'stage', header: '哪一段', cell: (row) => <Tag variant="soft">{row.stageLabel}</Tag> },
  { key: 'amount', header: '这一项多少', align: 'right', cell: (row) => <Money cents={row.amountCents} /> },
  {
    key: 'basis',
    header: '怎么算的',
    cell: (row) => <span class="text-xs leading-relaxed text-ink-soft">{row.basis}</span>
  }
]

const STAGE_LABELS: Record<'cost' | 'distribution', string> = { cost: '成本段', distribution: '分配段' }

export function ProjectModelPage(props: ProjectModelPageProps) {
  const view = props.view
  const account = view.account
  // 这一页只算到「每个角色这一项多少钱」为止，不传参与进来，
  // 所以每个角色正好一行。谁分担这一项是「各方」那一页的事。
  const shareRows: ShareRow[] = view.participation.lines.map((line) => ({
    roleName: line.roleName,
    stageLabel: STAGE_LABELS[line.stage],
    amountCents: line.amountCents,
    basis: line.basis
  }))
  // 改和删只给改得了的人。不给这三样，三张表就是只读的。
  const errors = props.errors ?? {}
  const quantityEdit = view.editable
    ? { setPath: props.paths.setQuantity, removePath: props.paths.removeQuantity, errors }
    : undefined
  const parameterEdit = view.editable
    ? { setPath: props.paths.setParameter, removePath: props.paths.removeParameter, errors }
    : undefined
  const roleEdit = view.editable
    ? { setPath: props.paths.setRole, removePath: props.paths.removeRole, errors }
    : undefined
  const capitalEdit = view.editable
    ? {
        setRoleRightsPath: props.paths.setRoleRights,
        setDebtTermsPath: props.paths.setDebtTerms,
        setShareTermsPath: props.paths.setShareTerms,
        errors,
        values: props.values ?? {}
      }
    : undefined

  return (
    <SiteShell title={`${props.project.name} · 生意`} visit={props.visit}>
      <div data-block="model/ProjectModel">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="这门生意怎么算，各方分多少。经营账在前、参与账在后：先看这门生意本身行不行，再看各方分多少。"
        />
      </div>

      <div class="mt-8">
        <Tabs
          label="项目页签"
          items={[
            { label: '概览', href: props.project.href },
            { label: '生意', href: props.paths.model, active: true }
          ]}
        />
      </div>

      {props.notice !== null && props.notice !== undefined && (
        <div class="mt-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      {view.empty ? (
        <EmptyChoices
          editable={view.editable}
          choices={props.choices}
          paths={props.paths}
          errors={props.errors}
        />
      ) : (
        <>
          {view.hasPending && (
            <div class="mt-6">
              <Notice tone="warning" title="有参数还没填。">
                {`${account.pendingLabels.join('、')} 标着「待补」。待补不当作零，所以下面的数还不作数。`}
              </Notice>
            </div>
          )}

          <div class="mt-10">
            <Section
              id="account"
              eyebrow="01"
              title="经营账"
              description="这门生意本身赚不赚钱。这一本不认识谁出钱、谁分成——那是下面那一本的事。"
            >
              <StatGroup label="经营账的关键数字">
                <Stat label="营业收入" value={<Money cents={account.revenueCents} compact />} />
                <Stat label="成本" value={<Money cents={account.costCents} compact />} />
                <Stat
                  label="净利润"
                  value={<Money cents={account.profitCents} compact />}
                  note="收入减成本，不扣一次性投入。"
                />
                <Stat
                  label="可分配现金"
                  value={<Money cents={account.distributableCents} compact />}
                  note="再扣掉一次性投入：这门生意的现金净额。各方怎么分，看下面那一本账。"
                />
              </StatGroup>

              {account.periods.length > 1 && (
                <div class="mt-8">
                  <StatGroup label="整个周期">
                    <Stat
                      label="最多要垫多少"
                      value={<Money cents={account.peakFundingCents} compact />}
                      note={`发生在第 ${account.peakFundingPeriod} 期。`}
                    />
                    <Stat
                      label="第几期回本"
                      value={
                        account.breakEvenPeriod === null ? (
                          <span class="text-ink-mute">本周期内没回本</span>
                        ) : (
                          `第 ${account.breakEvenPeriod} 期`
                        )
                      }
                    />
                  </StatGroup>
                </div>
              )}

              <div class="mt-8">
                <h3 class="text-xs tracking-label text-ink-mute">规模</h3>
                <div class="mt-3">
                  <QuantityPanel quantities={view.quantities} edit={quantityEdit} />
                </div>
              </div>

              <div class="mt-8">
                <h3 class="text-xs tracking-label text-ink-mute">参数</h3>
                <div class="mt-3">
                  <ParameterList parameters={view.parameters} edit={parameterEdit} />
                </div>
              </div>
            </Section>
          </div>

          <div>
            <Section
              id="participation"
              eyebrow="02"
              title="各项怎么分"
              description="在上面那份经营账的基础上，每一项该付多少、该分多少。条款挂在角色上，不挂在人身上。"
              aside={
                <ButtonLink href={props.paths.roles} variant="secondary" size="sm">
                  看各方 →
                </ButtonLink>
              }
            >
              <Table
                caption="每一项多少钱"
                columns={SHARE_COLUMNS}
                rows={shareRows}
                emptyText="还没有角色，所以还没有分账。"
                footer={{
                  role: <span class="text-ink">这一期合计付出</span>,
                  amount: (
                    <Money cents={view.participation.costStageCents + view.participation.distributedCents} />
                  )
                }}
              />

              {/* 分配段只按投资权益拿钱，和每一期的结算是同一段算法。这里写的是认满之后的样子。 */}
              {view.participation.capital !== null && (
                <p
                  class="mt-3 text-xs leading-relaxed text-ink-mute"
                  data-preview-share={view.participation.capital.shareCents}
                  data-preview-equity={view.participation.capital.toEquityCents}
                >
                  照这份经营账，可分配收入是{' '}
                  <Money cents={view.participation.capital.distributableCents} size="sm" muted />
                  。收入分成全部认满时合计分出{' '}
                  <Money cents={view.participation.capital.shareCents} size="sm" muted />
                  ；剩下的 <Money cents={view.participation.capital.toEquityCents} size="sm" muted />{' '}
                  归股东，留在项目里，不在这一期付。
                  {view.capital.debt !== null &&
                    '这一页只照条款算，不看谁认了多少，所以借款的本息还没有扣；有人认购之后，「各方」和「方案」里照认购的金额和下面定的年利率算。'}
                  每一期结算用的是同一个算法，只是换成当期实际的收入和成本。
                </p>
              )}
              {view.participation.capital === null && view.roles.length > 0 && (
                <p class="mt-3 text-xs leading-relaxed text-ink-mute" data-preview-blocked="true">
                  投资权益还没有填齐，分配段的各项现在算不了。差什么写在下面「投资权益」里。
                </p>
              )}

              <div class="mt-8">
                <h3 class="text-xs tracking-label text-ink-mute">角色与条款</h3>
                <div class="mt-3">
                  <RoleList roles={view.roles} edit={roleEdit} />
                </div>
              </div>
            </Section>
          </div>

          <div>
            <Section
              id="capital"
              title="投资权益"
              description="出钱的人换到的是哪一类权益：债权、收入分成，还是股权。三类可选，可以合并持有；同一类的条款对每个人都一样。"
            >
              <CapitalPanel capital={view.capital} roles={view.roles} edit={capitalEdit} />
            </Section>
          </div>
        </>
      )}

      {/*
        三张表单一直挂在这里，不管项目空不空：
        加完第一个量之后项目就不空了，表单要是跟着消失，就没法加第二个。
        只有改得了的人看得到——别人看得到这门生意怎么算，但改不了（R13）。
      */}
      {view.editable && (
        <BuildForms
          paths={props.paths}
          quantities={view.quantities}
          errors={props.errors}
          values={props.values}
        />
      )}
    </SiteShell>
  )
}

type EmptyChoicesProps = {
  editable: boolean
  choices: ModelChoice[]
  paths: ProjectModelPageProps['paths']
  errors?: Record<string, string>
}

/**
 * 空项目的两个口子。
 *
 * 不是发起方的人看到的是一句说明，不是两个按钮：他改不了这个项目的模型（R13）。
 */
function EmptyChoices(props: EmptyChoicesProps) {
  if (!props.editable) {
    return (
      <div class="mt-10">
        <EmptyState
          title="这个项目还没有填怎么算账。"
          description="发起方会把线下谈定的结果录进来。录好之后你在这一页看得到这门生意怎么算、各方分多少。"
        />
      </div>
    )
  }

  const options: SelectOption[] = props.choices.map((choice) => ({
    value: choice.id,
    label: choice.label
  }))

  return (
    <div class="mt-10">
      <Section
        id="start"
        eyebrow="01"
        title="这门生意怎么算"
        description="两条路，选一条。两条路到最后是一样的：项目有自己的一套量、参数和角色。"
      >
        <div class="grid gap-5 lg:grid-cols-2">
          <Card
            title="套用一个已有的模型"
            aside={<Tag variant="soft">快</Tag>}
            footer={
              options.length === 0 ? (
                <p class="text-xs leading-relaxed text-ink-mute">生意库里还没有已发布的模型。</p>
              ) : (
                <form method="post" action={props.paths.applyTemplate} class="space-y-3">
                  <Select
                    name="templateVersionId"
                    id="model-template"
                    label="用哪一版"
                    required
                    options={options}
                    placeholder="请选择"
                    error={props.errors?.['templateVersionId']}
                  />
                  <Button type="submit" variant="primary" size="sm" block>
                    抄一份进这个项目
                  </Button>
                </form>
              )
            }
          >
            <p class="text-xs leading-relaxed text-ink-soft">
              把那一版的规模项、参数和角色<strong class="font-medium text-ink">抄一份</strong>
              进这个项目，并记下这个项目是照哪一版建的。抄完之后两边各走各的：模型改版不动这个项目，这个项目改数也不会回头改模型。
            </p>
            <p class="mt-2 text-xs leading-relaxed text-ink-mute">
              抄过来的每一条都标着出处，之后可以改、可以删，改过哪几项一眼看得出来。
            </p>
          </Card>

          <Card
            title="自己从零搭"
            aside={<Tag variant="soft">自由</Tag>}
            footer={
              <ButtonLink href="#build" variant="secondary" size="sm" block>
                往下走，自己加量、参数和角色
              </ButtonLink>
            }
          >
            <p class="text-xs leading-relaxed text-ink-soft">
              不依据任何模型。自己定这门生意用什么描述规模、收入和成本有哪几项、有哪几方参与、各自怎么分。
            </p>
            <p class="mt-2 text-xs leading-relaxed text-ink-mute">
              相当于自己造一个模板。项目本来就可以不依据任何 SBU。
            </p>
          </Card>
        </div>
      </Section>
    </div>
  )
}
