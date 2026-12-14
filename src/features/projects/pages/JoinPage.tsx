/**
 * 邀请入口：别人拿着邀请链接进来的地方。
 *
 * 没登录的人也看得到这一页：先让他知道这是什么项目，再引导他登录。
 * 登录之后回到这一页（“回到原处”），点一下就加入，不用再等审批——邀请本身就是发起方的意思表示。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { StatusTag } from '../../../design/ui/StatusTag'
import { GATE_PATHS } from '../../../platform/gate'
import { withReturnTo } from '../../../platform/return-to'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { PROJECT_PATHS } from '../paths'
import type { InviteCheck } from '../service'

type JoinPageProps = {
  visit: Visit
  projectId: string
  code: string
  check: InviteCheck
  signedIn: boolean
  notice?: NoticeMessage | null
}

export function JoinPage(props: JoinPageProps) {
  const check = props.check
  const here = PROJECT_PATHS.join(props.projectId, props.code)

  if (check.status === 'not_found' || check.status === 'unusable') {
    const reason = check.status === 'unusable' ? check.reason : '没有找到这个邀请链接。'
    return (
      <SiteShell title="邀请" visit={props.visit}>
        <div data-block="projects/Join">
          <PageHeading eyebrow="邀请" title="这个邀请用不了" lead={reason} />
        </div>
        <div class="mt-8">
          <Notice tone="error" title="请向发起方要一条新的邀请链接。">
            邀请链接可能被收回、过期，或者使用次数已经用完。
          </Notice>
        </div>
      </SiteShell>
    )
  }

  const project = check.project
  return (
    <SiteShell title={`加入 ${project.name}`} visit={props.visit}>
      {props.notice !== null && props.notice !== undefined && (
        <div class="mb-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      <div data-block="projects/Join">
        <PageHeading
          eyebrow="邀请"
          title={`加入「${project.name}」`}
          lead={project.summary}
          badge={
            <StatusTag shape="half" framed>
              {project.stageLabel}
            </StatusTag>
          }
        />
      </div>

      <div class="mt-10 max-w-xl">
        <Section
          id="join"
          eyebrow="01"
          title="这是什么项目"
          description={`发起方 ${project.initiatorName}。生意：${project.template === null ? '自建，未套用模型' : project.template.label}。`}
        >
          {/*
            这封邀请冲着哪个角色去的。被动方（线下已经谈定的房东、员工）
            最该先看到的就是这一句：这是什么事、跟我有什么关系。
            但它只是意图——接受邀请只是成为成员，还要发起方再确认一次才算数（R13）。
          */}
          {check.roleName !== null && (
            <div class="mb-4 border border-line bg-sunken px-4 py-3">
              <p class="text-xs text-ink-mute">发起方希望你承担</p>
              <p class="mt-1 text-base font-medium text-ink">{check.roleName}</p>
              <p class="mt-2 text-xs leading-relaxed text-ink-mute">
                加入之后你就看得到这个角色的条款和这门生意的全部账目。
                正式承担还要发起方确认一次，之后再签字——点这个链接不等于签约。
              </p>
            </div>
          )}
          {check.note !== '' && <p class="mb-4 text-sm text-ink-soft">发起方的说明：{check.note}</p>}
          <Card title={props.signedIn ? '加入这个项目' : '先登录'}>
            {props.signedIn ? (
              <form method="post" action={here} class="space-y-3">
                <p class="text-xs leading-relaxed text-ink-mute">
                  拿着邀请链接进来的人直接成为成员，不用再等审批。加入之后你看得到项目的全部内容。
                </p>
                <Button type="submit" variant="primary" size="sm" block>
                  接受邀请，加入项目
                </Button>
              </form>
            ) : (
              <div class="space-y-3">
                <p class="text-xs leading-relaxed text-ink-mute">
                  加入项目要先登录。登录之后会回到这一页，再点一下就加入。
                </p>
                <a
                  href={withReturnTo(GATE_PATHS.signIn, here)}
                  class="inline-flex h-8 w-full items-center justify-center border border-ink bg-ink px-3 text-xs font-medium text-inverse hover:bg-ink-soft"
                >
                  登录或注册
                </a>
              </div>
            )}
          </Card>
        </Section>
      </div>
    </SiteShell>
  )
}
