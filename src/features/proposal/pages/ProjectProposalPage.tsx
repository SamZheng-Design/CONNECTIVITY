/**
 * 项目页 · 方案：把谈定的条件定格成一个版本，各成员逐人确认。
 *
 * 和前两页的分工，这条线不能混：
 *   生意   这门生意怎么算。**活的**，发起方随时改。
 *   各方   这一项由谁来分。**活的**。
 *   方案   发布那一刻的快照。**冻住的**，一经发布不可修改，要改就出新版本（R5）。
 *
 * 为什么非要冻一份：没有快照的话，发起方第二天改一个参数，
 * 上个月大家确认过的那一版就跟着变了，「他确认的到底是哪一版」永远说不清。
 * 后面的合约要靠这一版取经济条款（R6），所以它必须是定的。
 */
import { Button, ButtonLink } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Mark } from '../../../design/ui/Mark'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tabs } from '../../../design/ui/Tabs'
import { Textarea } from '../../../design/ui/Textarea'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ConfirmPanel } from '../components/ConfirmPanel'
import { SnapshotView } from '../components/SnapshotView'
import type { ConfirmerView, ProposalView } from '../service'

type ProjectProposalPageProps = {
  visit: Visit
  project: { id: string; name: string; code: string; href: string }
  paths: { model: string; roles: string; proposal: string; publish: string; confirm: string }
  view: ProposalView
  /** 访问者是不是这个项目里的人。不是的话看得到进度，但没有确认入口。 */
  canConfirm: boolean
  notice?: NoticeMessage | null
  errors?: Record<string, string>
}

/** 一件事认了没有。不用颜色表示，用形状——和全站的做法一致。 */
function Checked(props: { yes: boolean }) {
  return (
    <span class="inline-flex items-center gap-1.5">
      <Mark shape={props.yes ? 'solid' : 'faint'} />
      <span class={props.yes ? 'text-xs text-ink' : 'text-xs text-ink-faint'}>
        {props.yes ? '已认' : '未认'}
      </span>
    </span>
  )
}

const CONFIRMER_COLUMNS: TableColumn<ConfirmerView>[] = [
  { key: 'subject', header: '成员', cell: (row) => <span class="text-ink">{row.subjectName}</span> },
  { key: 'work', header: '认可事', cell: (row) => <Checked yes={row.work} /> },
  { key: 'benefit', header: '认可利', cell: (row) => <Checked yes={row.benefit} /> }
]

export function ProjectProposalPage(props: ProjectProposalPageProps) {
  const view = props.view
  const current = view.current

  return (
    <SiteShell title={`${props.project.name} · 方案`} visit={props.visit}>
      <div data-block="proposal/ProjectProposal">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="把线下谈定的条件定格成一个版本，各成员逐人确认。这一页上的数是发布那一刻的快照，发布之后就冻住了。"
        />
      </div>

      <div class="mt-8">
        <Tabs
          label="项目页签"
          items={[
            { label: '概览', href: props.project.href },
            { label: '生意', href: props.paths.model },
            { label: '各方', href: props.paths.roles },
            { label: '方案', href: props.paths.proposal, active: true, count: view.history.length }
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

      {current === null ? (
        <div class="mt-10">
          <EmptyState
            title="还没有发布过方案。"
            description={
              view.canPublish
                ? '线下谈定之后，把当前「生意」和「各方」两页的内容定格成 v1 发布出去，各成员就可以逐人确认了。'
                : '发起方把线下谈定的结果录完之后会发布一版方案，到时候你会在这里逐项确认。'
            }
            action={view.canPublish ? <ButtonLink href="#publish">去发布第一版</ButtonLink> : undefined}
          />
        </div>
      ) : (
        <>
          <div class="mt-10">
            <Section
              id="current"
              eyebrow="01"
              title={`当前这一版：v${current.version}`}
              description={`${current.publishedByName} 发布。发布之后这一版就冻住了，改不了——要改只能再出一版。`}
            >
              {current.summary !== '' && (
                <div class="mb-6">
                  <Notice tone="info" title="这一版改了什么">
                    {current.summary}
                  </Notice>
                </div>
              )}

              <div class="mb-8 max-w-md">
                <ProgressBar
                  label="确认进度"
                  value={view.doneCount}
                  max={view.totalCount}
                  figure={`${view.doneCount} / ${view.totalCount} 人两件都认了`}
                />
              </div>

              <Table
                caption="各成员确认到哪一步"
                columns={CONFIRMER_COLUMNS}
                rows={view.confirmers}
                emptyText="这个项目还没有成员。"
              />
            </Section>
          </div>

          <div>
            <Section
              id="confirm"
              eyebrow="02"
              title="你的确认"
              description="分成两件事：这门生意这么做认不认，自己这一份认不认。它们会分开出问题，所以分开问。"
            >
              <Card title={`对 v${current.version} 表态`}>
                <ConfirmPanel
                  versionId={current.id}
                  action={props.paths.confirm}
                  pending={view.pendingForMe}
                  canConfirm={props.canConfirm}
                  errors={props.errors}
                />
              </Card>
            </Section>
          </div>

          <div>
            <Section
              id="content"
              eyebrow="03"
              title="这一版的内容"
              description="发布那一刻的两本账和各方条款。它和项目当前的数可能已经不一样了——各方当时点头的就是这些。"
              aside={
                <ButtonLink href={props.paths.model} variant="quiet" size="sm">
                  ← 看项目现在的数
                </ButtonLink>
              }
            >
              <SnapshotView snapshot={current.snapshot} />
            </Section>
          </div>
        </>
      )}

      {/*
        发布入口一直挂在这里，不管发布过没有：出新版本和发布第一版走的是同一条路。
        只有发起方看得到——条款是线下谈定的，由他录入并发布（R13）。
      */}
      {view.canPublish && (
        <div id="publish" class="scroll-mt-6">
          <Section
            eyebrow={current === null ? '01' : '04'}
            title={current === null ? '发布第一版' : '再出一版'}
            description={
              current === null
                ? '把「生意」和「各方」两页现在的内容整份抄下来，定格成 v1。'
                : '把两页现在的内容再抄一份，定格成新的一版。旧版本留着可查，但不再接受确认。'
            }
          >
            <Card title="发布方案版本">
              <form method="post" action={props.paths.publish} class="max-w-xl space-y-4">
                <Textarea
                  name="summary"
                  id="proposal-summary"
                  label="这一版和上一版比改了什么"
                  rows={3}
                  maxlength={500}
                  hint="写给要确认的人看。不写的话他们得自己逐项比对才知道改了哪里。"
                  error={props.errors?.['summary']}
                />
                {current !== null && (
                  <Notice tone="warning" title="发布新版本会让所有人重新确认。">
                    已经认过 v{current.version} 的 {view.doneCount} 位成员，要对新版本重新表态。
                    确认绑定版本号，不会跟着方案走（R5）。
                  </Notice>
                )}
                <Button type="submit" variant="primary" size="sm">
                  {current === null ? '发布 v1' : `发布 v${current.version + 1}`}
                </Button>
              </form>
            </Card>
          </Section>
        </div>
      )}

      {view.history.length > 1 && (
        <div>
          <Section
            eyebrow={view.canPublish ? '05' : '04'}
            title="历史版本"
            description="发布过的版本都留着。「谁在什么时候确认了哪一版」要一直查得到。"
          >
            <ul class="space-y-2">
              {view.history
                .filter((item) => !item.current)
                .map((item) => (
                  <li class="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line py-2 text-sm">
                    <span class="font-mono text-ink">v{item.version}</span>
                    <span class="text-xs text-ink-mute">{item.publishedByName} 发布</span>
                    <span class="text-xs text-ink-faint">已被新版本顶掉</span>
                    {item.summary !== '' && (
                      <span class="w-full text-xs leading-relaxed text-ink-soft">{item.summary}</span>
                    )}
                  </li>
                ))}
            </ul>
          </Section>
        </div>
      )}
    </SiteShell>
  )
}
