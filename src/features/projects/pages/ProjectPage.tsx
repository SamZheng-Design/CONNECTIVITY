/**
 * 项目页 · 概览。
 *
 * 看得到什么取决于身份（核心规则 R12）：成员看全部，项目外的人只看摘要。
 * 草稿只有发起方看得见；仅邀请的项目对不沾边的人一律“页面不存在”（由 service 判断，这里只管显示）。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { DemoTag } from '../../../design/ui/Demo'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Select } from '../../../design/ui/Select'
import { StatusTag } from '../../../design/ui/StatusTag'
import { Tag } from '../../../design/ui/Tag'
import { Textarea } from '../../../design/ui/Textarea'
import { isInsider, PROJECT_ROLE_LABELS } from '../../../domain/lifecycle'
import { LIBRARY_PATHS } from '../../library'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ActionPanel } from '../components/ActionPanel'
import { MemberList } from '../components/MemberList'
import { ProjectTabs } from '../components/ProjectTabs'
import { StageBar } from '../components/StageBar'
import { PROJECT_PATHS } from '../paths'
import { VISIBILITIES, VISIBILITY_HINTS, VISIBILITY_LABELS } from '../schema'
import type { ProjectView } from '../service'

type ProjectPageProps = {
  visit: Visit
  view: ProjectView
  notice?: NoticeMessage | null
  applyDraft?: { value: string; error?: string }
  terminateDraft?: { value: string; error?: string }
}

export function ProjectPage(props: ProjectPageProps) {
  const view = props.view
  const project = view.project
  // 项目可以不依据任何 SBU。为空时这一整条出处都不显示，不要拿空串硬凑一行。
  const template = project.template
  const inside = isInsider(view.role)
  const initiator = view.role === 'initiator'

  return (
    <SiteShell title={`${project.name} · 项目`} visit={props.visit}>
      <div class="mb-6">
        <Breadcrumbs
          items={
            template === null
              ? [{ label: '生意库', href: LIBRARY_PATHS.home }, { label: project.name }]
              : [
                  { label: '生意库', href: LIBRARY_PATHS.home },
                  { label: template.sbuName, href: LIBRARY_PATHS.sbu(template.sbuId) },
                  { label: project.name }
                ]
          }
        />
      </div>

      {props.notice !== null && props.notice !== undefined && (
        <div class="mb-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      <div data-block="projects/Overview">
        <PageHeading
          eyebrow={template === null ? '自建项目 · 未套用模型' : template.label}
          title={project.name}
          lead={project.summary}
          badge={
            <span class="flex flex-wrap items-center gap-2">
              {project.demo && <DemoTag />}
              <StatusTag shape={project.stage === 'terminated' ? 'cross' : 'half'} framed>
                {project.stageLabel}
              </StatusTag>
              <Tag variant="soft">{VISIBILITY_LABELS[project.visibility]}</Tag>
              {view.role !== 'outsider' && <Tag>{PROJECT_ROLE_LABELS[view.role]}</Tag>}
            </span>
          }
        />
      </div>

      <div class="mt-8">
        <StageBar stage={project.stage} terminatedReason={project.terminatedReason} />
      </div>

      {/* 概览是八个页面里的第一页：从这里要走得到其余七页。 */}
      <div class="mt-8">
        <ProjectTabs
          projectId={project.id}
          active="overview"
          insider={view.actions.includes('view_detail')}
        />
      </div>

      <div class="mt-10 grid gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div class="min-w-0">
          <Section
            id="about"
            eyebrow="01"
            title="这门生意"
            description={`发起方 ${project.initiatorName}。项目代号 ${project.code}。`}
            aside={
              template === null ? undefined : (
                <a
                  href={LIBRARY_PATHS.sbu(template.sbuId)}
                  class="text-xs text-ink underline underline-offset-4"
                >
                  看它依据的模型
                </a>
              )
            }
          >
            {project.background === '' ? (
              <p class="text-sm text-ink-mute">发起方还没有写项目背景。</p>
            ) : (
              <p class="max-w-2xl text-sm leading-relaxed whitespace-pre-wrap text-ink-soft">
                {project.background}
              </p>
            )}
            {!inside && (
              <p class="mt-4 max-w-2xl text-xs leading-relaxed text-ink-mute">
                你还不是这个项目的成员，所以看到的是摘要。成员之间全部内容互相公开：经营账、角色条款、各方的参与。
              </p>
            )}
          </Section>

          {inside && (
            <Section
              id="members"
              eyebrow="02"
              title="谁在里面"
              description={`${view.members.length} 方。项目内成员之间全透明，包括彼此的角色条款。`}
            >
              <MemberList members={view.members} />
              <p class="mt-4 text-xs leading-relaxed text-ink-mute">
                这里只写身份。各方承担什么角色、条款是什么，随角色与参与账（B07）一起显示。
              </p>
            </Section>
          )}

          {initiator && view.applicants.length > 0 && (
            <Section
              id="applications"
              eyebrow="03"
              title="待审批的申请"
              description={`${view.applicants.length} 份。通过之后对方成为成员。`}
            >
              <ul class="border-t border-line">
                {view.applicants.map((applicant) => (
                  <li class="border-b border-line py-3" data-applicant={applicant.subjectId}>
                    <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                      <div class="min-w-0">
                        <p class="text-sm text-ink">{applicant.subjectName}</p>
                        {applicant.note !== '' && (
                          <p class="mt-1 max-w-xl text-xs leading-relaxed text-ink-mute">{applicant.note}</p>
                        )}
                      </div>
                      <div class="flex shrink-0 gap-2">
                        <form method="post" action={PROJECT_PATHS.review(project.id)}>
                          <input type="hidden" name="subjectId" value={applicant.subjectId} />
                          <input type="hidden" name="decision" value="accept" />
                          <Button type="submit" size="sm" variant="primary">
                            通过
                          </Button>
                        </form>
                        <form method="post" action={PROJECT_PATHS.review(project.id)}>
                          <input type="hidden" name="subjectId" value={applicant.subjectId} />
                          <input type="hidden" name="decision" value="decline" />
                          <Button type="submit" size="sm">
                            不通过
                          </Button>
                        </form>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {inside && (
            <Section
              id="events"
              eyebrow={initiator && view.applicants.length > 0 ? '04' : '03'}
              title="动态"
              description="项目里发生过的事，新的在前。只追加，改不了也删不掉。"
            >
              {view.events.length === 0 ? (
                <EmptyState title="还没有动态。" description="项目里发生的事会按时间记在这里。" />
              ) : (
                <ul class="border-t border-line">
                  {view.events.map((event) => (
                    <li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-2.5">
                      <span class="min-w-0 text-sm text-ink-soft">{event.summary}</span>
                      <span class="shrink-0 font-mono text-xs text-ink-mute">
                        {formatDateTime(event.occurredAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}
        </div>

        {/*
          min-w-0：这一栏在手机宽度下占满一整行，栏里有一行不换行的邀请链接。
          不写的话这一栏会被那行链接撑宽，整页出现横向滚动。
        */}
        <aside class="min-w-0 space-y-6">
          <ActionPanel
            projectId={project.id}
            role={view.role}
            stage={project.stage}
            primary={view.primary}
            applyDraft={props.applyDraft}
          />

          {view.actions.includes('publish') && (
            <Card title="发布">
              <form method="post" action={PROJECT_PATHS.publish(project.id)} class="space-y-3">
                <Select
                  name="visibility"
                  id="publish-visibility"
                  label="公开范围"
                  required
                  hint={VISIBILITY_HINTS.public}
                  options={VISIBILITIES.map((value) => ({
                    value,
                    label: VISIBILITY_LABELS[value]
                  }))}
                  value="invite_only"
                />
                <Button type="submit" variant="primary" size="sm" block>
                  发布项目
                </Button>
              </form>
            </Card>
          )}

          {view.nextStages.length > 0 && (
            <Card title="推进">
              <form method="post" action={PROJECT_PATHS.advance(project.id)} class="space-y-3">
                <Select
                  name="stage"
                  id="advance-stage"
                  label="下一个阶段"
                  required
                  options={view.nextStages.map((next) => ({ value: next.stage, label: next.label }))}
                  value={view.nextStages[0]?.stage}
                />
                <Button type="submit" size="sm" block>
                  推进
                </Button>
              </form>
              {/* 每个去向还差什么，摆在按钮下面：点了才知道进不去，不如先看见。 */}
              {view.nextStages
                .filter((next) => next.blockers.length > 0)
                .map((next) => (
                  <div class="mt-3 border-t border-line pt-3" data-stage-blockers={next.stage}>
                    <p class="text-xs text-ink">进入「{next.label}」还差：</p>
                    <ul class="mt-1.5 space-y-1 text-xs leading-relaxed text-ink-mute">
                      {next.blockers.map((reason) => (
                        <li>{reason}</li>
                      ))}
                    </ul>
                  </div>
                ))}
            </Card>
          )}

          {view.actions.includes('invite') && (
            <Card title="邀请" aside={`${view.invites.length} 条`}>
              <form method="post" action={PROJECT_PATHS.invite(project.id)} class="space-y-3">
                <Textarea
                  name="note"
                  id="invite-note"
                  label="这条链接给谁"
                  rows={2}
                  maxlength={60}
                  hint="可以不写，例如“给场地方”。"
                />
                <Button type="submit" size="sm" block>
                  生成邀请链接
                </Button>
              </form>
              {view.invites.length > 0 && (
                <ul class="mt-4 space-y-2 border-t border-line pt-3">
                  {view.invites.map((invite) => (
                    <li class="text-xs" data-invite={invite.id}>
                      <p class="truncate font-mono text-[11px] text-ink-soft">{invite.href}</p>
                      {/*
                        这封邀请冲着哪个角色去的。只是意图，不是指派——
                        对方接受邀请只是成为成员，还要发起方在「各方」那一页再确认一次（R13）。
                      */}
                      {invite.roleName !== null && (
                        <p class="mt-0.5 text-ink">请人来承担「{invite.roleName}」</p>
                      )}
                      <p class="mt-0.5 text-ink-mute">
                        {invite.note === '' ? '没写说明' : invite.note}
                        {invite.revoked && ' · 已收回'}
                        {invite.maxUses !== null && ` · 已用 ${invite.usedCount}/${invite.maxUses}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {view.actions.includes('follow') && (
            <form method="post" action={PROJECT_PATHS.follow(project.id)}>
              <Button type="submit" size="sm" block>
                关注这个项目
              </Button>
            </form>
          )}

          {view.actions.includes('terminate') && (
            <Card title="终止">
              <form method="post" action={PROJECT_PATHS.terminate(project.id)} class="space-y-3">
                <Textarea
                  name="reason"
                  id="terminate-reason"
                  label="终止的原因"
                  rows={3}
                  required
                  maxlength={200}
                  hint="必须写清楚。终止之后不可恢复，各方都会看到这段话。"
                  value={props.terminateDraft?.value}
                  error={props.terminateDraft?.error}
                />
                <Button type="submit" size="sm" block>
                  终止项目
                </Button>
              </form>
            </Card>
          )}
        </aside>
      </div>
    </SiteShell>
  )
}
