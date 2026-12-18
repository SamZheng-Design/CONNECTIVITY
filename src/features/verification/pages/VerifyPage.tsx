/**
 * 认证页。登录之后才能看。认证是给“当前身份”办的：个人办实名，企业办企业认证。
 *
 * 从上到下：当前身份和它的级别；办理（表单、审核中的申请、或者已经通过的结果）；
 * 开户；三个级别各自能做什么；当前身份是企业时，它的代表名单和经办人授权。
 */
import type { Representative } from '../../auth'
import { ACCESS_LEVEL_LABELS } from '../../../domain/permissions/levels'
import { IDENTITY_SCOPE_LABELS } from '../../../domain/permissions/representation'
import { Button, ButtonLink } from '../../../design/ui/Button'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { StatusTag } from '../../../design/ui/StatusTag'
import { ACCOUNT_PATHS } from '../../../layouts/navigation'
import { SiteShell } from '../../../layouts/SiteShell'
import { RETURN_TO_PARAMETER, withReturnTo } from '../../../platform/return-to'
import { SUBJECT_KIND_LABELS } from '../../../platform/viewer'
import type { Viewer } from '../../../platform/viewer'
import { CompanyForm } from '../components/CompanyForm'
import type { CompanyDraft } from '../components/CompanyForm'
import { LevelGuide } from '../components/LevelGuide'
import { OnboardPanel } from '../components/OnboardPanel'
import { OperatorsPanel } from '../components/OperatorsPanel'
import { PersonForm } from '../components/PersonForm'
import type { PersonDraft } from '../components/PersonForm'
import { RequestCard } from '../components/RequestCard'
import type { OnboardingState } from '../onboard.service'
import { VERIFY_PATHS } from '../paths'
import type { VerificationState } from '../service'

type VerifyPageProps = {
  viewer: Viewer
  /** 页头上的未读数。这一页自己拼 Visit，所以要单独传进来。 */
  unreadCount: number
  state: VerificationState
  /** 当前身份的开户状态。 */
  onboarding: OnboardingState
  /** 当前身份是企业时，它的全部代表；否则是空列表。 */
  representatives: Representative[]
  /** 一家企业最多可以有多少位经办人。 */
  maxOperators: number
  /** 办完之后回到哪里：从哪一页被带过来的。已经核对过是站内路径；没有时为 null。 */
  returnTo: string | null
  /** 已经通过时，“回到之前那一页”指向哪里。已经核对过；没有时为 null。 */
  resumeHref: string | null
  /** 页面顶部的提示。 */
  notice?: NoticeMessage | null
  person?: PersonDraft
  company?: CompanyDraft
  operator?: { phone: string; error: string }
}

/** “办理”这一段：按现在的状态，显示表单、审核中的申请、已经通过的结果，或者不能办的原因。 */
function Apply(props: VerifyPageProps) {
  const { state } = props
  const { subject, latest } = state
  const isPerson = subject.kind === 'person'

  if (state.block === 'verified') {
    return (
      <div class="space-y-6" data-verify-state="verified">
        <div class="max-w-3xl">
          <Notice
            tone="success"
            title={`“${subject.name}”已经通过${isPerson ? '个人实名' : '企业认证'}。`}
            action={
              props.resumeHref !== null ? (
                <ButtonLink href={props.resumeHref} size="sm" variant="primary" data-verify-resume>
                  回到之前那一页
                </ButtonLink>
              ) : undefined
            }
          >
            {subject.level === 'onboarded'
              ? '也已经开户：签约、出资、收款都可以做了。'
              : '现在可以做需要“已实名”的事。签约、出资、收款还需要“已开户”，在下面办理。'}
          </Notice>
        </div>
        {latest !== null && <RequestCard request={latest} simulated={state.simulated} />}
      </div>
    )
  }

  if (state.block === 'pending' && latest !== null) {
    return (
      <div class="space-y-6" data-verify-state="pending">
        <div class="max-w-3xl">
          <Notice title="申请正在审核。">
            运营人员审核之后，结果会显示在这一页上。审核期间不能再提交，也不需要再做什么。
          </Notice>
        </div>
        <RequestCard request={latest} simulated={state.simulated} />
      </div>
    )
  }

  if (state.block === 'operator') {
    return (
      <div class="max-w-3xl" data-verify-state="operator">
        <Notice tone="warning" title="只有管理员可以替这家企业提交认证。">
          你是“{subject.name}”的经办人。请联系这家企业的管理员办理。
        </Notice>
      </div>
    )
  }

  if (state.block === 'person_first') {
    return (
      <div class="max-w-3xl" data-verify-state="person_first">
        <Notice
          tone="warning"
          title="先完成你本人的个人实名，再办企业认证。"
          action={
            state.personSubjectId !== null ? (
              <form method="post" action={ACCOUNT_PATHS.identity}>
                <input type="hidden" name={RETURN_TO_PARAMETER} value={VERIFY_PATHS.verify} />
                <Button
                  type="submit"
                  size="sm"
                  name="subject"
                  value={state.personSubjectId}
                  data-verify-switch
                >
                  切换到个人身份
                </Button>
              </form>
            ) : undefined
          }
        >
          替企业提交认证的人，自己要先实名。个人实名通过之后，再切换回“{subject.name}”办理。
        </Notice>
      </div>
    )
  }

  return (
    <div class="space-y-6" data-verify-state="open">
      {latest !== null && latest.status === 'rejected' && (
        <div class="max-w-3xl" data-verify-rejected>
          <Notice tone="warning" title="上一次申请被驳回，可以改了资料再提交。">
            驳回的原因：{latest.reviewNote}
          </Notice>
        </div>
      )}
      {isPerson ? (
        <PersonForm draft={props.person} sample={state.samples?.idNumber ?? null} returnTo={props.returnTo} />
      ) : (
        <CompanyForm
          companyName={subject.name}
          draft={props.company}
          sample={state.samples?.creditCode ?? null}
          returnTo={props.returnTo}
        />
      )}
    </div>
  )
}

export function VerifyPage(props: VerifyPageProps) {
  const { viewer, state } = props
  const { subject } = state
  const isCompany = subject.kind === 'company'
  return (
    <SiteShell
      title="认证"
      visit={{
        viewer,
        location: withReturnTo(VERIFY_PATHS.verify, props.returnTo),
        unreadCount: props.unreadCount
      }}
    >
      <div data-block="verification/Summary">
        <PageHeading
          eyebrow="账户"
          title="认证"
          lead="认证决定一个身份能做什么。它是按身份办的：你自己办个人实名，你代表的每一家企业各办各的企业认证。"
        />
        {props.notice !== undefined && props.notice !== null && (
          <div class="mt-6 max-w-3xl" data-page-notice>
            <Notice tone={props.notice.tone} title={props.notice.title}>
              {props.notice.text}
            </Notice>
          </div>
        )}
        <div class="mt-8 max-w-3xl">
          <DescriptionList
            items={[
              {
                label: '当前身份',
                value: (
                  <span data-verify-subject>
                    {subject.name}
                    <span class="ml-2 text-xs text-ink-mute">
                      {SUBJECT_KIND_LABELS[subject.kind]} · {IDENTITY_SCOPE_LABELS[subject.scope]}
                    </span>
                  </span>
                )
              },
              {
                label: '认证级别',
                value: (
                  <span data-verify-level={subject.level}>
                    <StatusTag shape={subject.level === 'registered' ? 'half' : 'solid'}>
                      {ACCESS_LEVEL_LABELS[subject.level]}
                    </StatusTag>
                  </span>
                )
              }
            ]}
          />
          <p class="mt-3 text-xs leading-relaxed text-ink-mute">
            要给别的身份办认证，先从页头右上角的身份菜单切换过去，或者到
            <a href={ACCOUNT_PATHS.account} class="mx-1 underline underline-offset-4 hover:text-ink">
              账户与身份
            </a>
            里切换。
          </p>
        </div>
      </div>

      <div class="mt-10">
        <Section
          id="apply"
          eyebrow="01"
          title={isCompany ? '企业认证' : '个人实名'}
          description={
            isCompany
              ? '核对企业的名称、统一社会信用代码和法定代表人。通过之后，这家企业升为“已实名”。'
              : '核对你的姓名和居民身份证号码。通过之后，你的个人身份升为“已实名”。'
          }
        >
          <Apply {...props} />
        </Section>

        <Section
          id="onboard"
          eyebrow="02"
          title="开户"
          description="电子签和支付机构开户。办完之后，这个身份升为“已开户”，可以签约、出资、收款。"
        >
          <OnboardPanel state={props.onboarding} subjectName={subject.name} returnTo={props.returnTo} />
        </Section>

        <Section
          id="levels"
          eyebrow="03"
          title="级别与能做的事"
          description="级别一级一级升。每升一级，多出一些能做的事。"
        >
          <LevelGuide levels={state.levels} />
        </Section>

        {isCompany && (
          <Section
            id="operators"
            eyebrow="04"
            title="代表与经办人"
            description="哪些人可以用这家企业的名义在平台上办事。"
          >
            <OperatorsPanel
              representatives={props.representatives}
              isAdmin={subject.scope === 'admin'}
              companyVerified={subject.level !== 'registered'}
              maxOperators={props.maxOperators}
              draft={props.operator}
            />
          </Section>
        )}
      </div>
    </SiteShell>
  )
}
