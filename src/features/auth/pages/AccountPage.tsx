/**
 * 账户与身份页。登录之后才能看。
 *
 * 从上到下：这次登录的概况；我可以代表的全部身份（在这里切换）；改个人身份的称呼；添加企业；退出登录。
 * 认证在认证页办理（见 src/features/verification）；这一页只写明当前身份的级别，并给出去那里的入口。
 */
import { ACCESS_LEVEL_LABELS } from '../../../domain/permissions/levels'
import { IDENTITY_SCOPE_LABELS } from '../../../domain/permissions/representation'
import { formatDateTime } from '../../../design/format/datetime'
import { Button, ButtonLink } from '../../../design/ui/Button'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { Notice } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { StatusTag } from '../../../design/ui/StatusTag'
import { SiteShell } from '../../../layouts/SiteShell'
import { SUBJECT_KIND_LABELS } from '../../../platform/viewer'
import type { Viewer } from '../../../platform/viewer'
import { AddCompanyForm } from '../components/AddCompanyForm'
import { IdentityList } from '../components/IdentityList'
import { RenameForm } from '../components/RenameForm'
import type { PageNotice } from '../notices'
import { AUTH_PATHS } from '../paths'

type AccountPageProps = {
  viewer: Viewer
  /** 页头上的未读数。这一页自己拼 Visit，所以要单独传进来。 */
  unreadCount: number
  /** 页面顶部的提示，例如“企业已添加”。 */
  notice?: PageNotice | null
  /** 添加企业的表单：上一次提交的内容和出错提示。 */
  company?: { value: string; error: string }
  /** 改称呼的表单：上一次提交的内容和出错提示。 */
  rename?: { value: string; error: string }
}

export function AccountPage(props: AccountPageProps) {
  const { viewer } = props
  const person = viewer.subjects.find((subject) => subject.scope === 'owner')
  const companyCount = viewer.subjects.filter((subject) => subject.kind === 'company').length
  return (
    <SiteShell
      title="账户与身份"
      visit={{ viewer, location: AUTH_PATHS.account, unreadCount: props.unreadCount }}
    >
      <div data-block="auth/AccountSummary">
        <PageHeading
          eyebrow="账户"
          title="账户与身份"
          lead="账户是登录的你；身份是签约、出资、收款时用的名义：你自己，或者你代表的企业。参与项目的是身份，不是账户。"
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
              { label: '登录手机号', value: <span class="font-mono">{viewer.phoneMasked}</span> },
              {
                label: '当前身份',
                value: (
                  <span data-acting-name>
                    {viewer.acting.name}
                    <span class="ml-2 text-xs text-ink-mute">
                      {SUBJECT_KIND_LABELS[viewer.acting.kind]} · {IDENTITY_SCOPE_LABELS[viewer.acting.scope]}
                    </span>
                  </span>
                )
              },
              {
                label: '当前身份的认证级别',
                value: <StatusTag shape="half">{ACCESS_LEVEL_LABELS[viewer.acting.level]}</StatusTag>
              },
              {
                label: '这次登录保持到',
                value: <span class="font-mono">{formatDateTime(viewer.sessionExpiresAt)}</span>
              }
            ]}
          />
        </div>
      </div>

      <div class="mt-10">
        <Section
          id="identities"
          eyebrow="01"
          title="我的身份"
          description="你可以用自己的名义，也可以用所代表企业的名义操作。切换之后，页头右上角显示的就是当前身份。"
        >
          <IdentityList
            subjects={viewer.subjects}
            actingId={viewer.acting.id}
            returnTo={AUTH_PATHS.account}
          />
          <p class="mt-4 text-xs leading-relaxed text-ink-mute">
            共 {viewer.subjects.length} 个身份：1 个个人身份，{companyCount} 家企业。
          </p>
        </Section>

        <Section id="name" eyebrow="02" title="称呼" description="你的个人身份在平台上显示的名字。">
          {person !== undefined && person.level !== 'registered' && props.rename === undefined ? (
            <div class="max-w-3xl" data-block="auth/NameLocked">
              <Notice title={`称呼：${person.name}`}>
                你的个人身份已经实名，称呼以认证的姓名为准，不能自己修改。
              </Notice>
            </div>
          ) : (
            <RenameForm value={props.rename?.value ?? person?.name ?? ''} error={props.rename?.error} />
          )}
        </Section>

        <Section
          id="companies"
          eyebrow="03"
          title="添加企业"
          description="要以企业的名义参与项目，先在这里添加它。添加的人是这家企业的管理员。"
        >
          <AddCompanyForm value={props.company?.value} error={props.company?.error} />
        </Section>

        <Section
          id="verification"
          eyebrow="04"
          title="认证"
          description="实名和企业认证决定一个身份能做什么。"
        >
          <div class="max-w-3xl" data-block="auth/VerificationEntry">
            <Notice
              title={`当前身份“${viewer.acting.name}”是“${ACCESS_LEVEL_LABELS[viewer.acting.level]}”级别。`}
              action={
                <ButtonLink href={AUTH_PATHS.verify} size="sm" data-verify-entry>
                  {viewer.acting.level === 'registered' ? '去办理认证' : '查看认证'}
                </ButtonLink>
              }
            >
              {viewer.acting.level === 'registered'
                ? '发起项目、确认方案需要“已实名”；签约、出资、收款需要“已开户”。个人办理实名，企业办理企业认证。'
                : '已经可以做需要“已实名”的事。签约、出资、收款还需要“已开户”。'}
            </Notice>
          </div>
        </Section>

        <Section id="sign-out" eyebrow="05" title="退出登录" description="退出之后，这台设备需要重新登录。">
          <form method="post" action={AUTH_PATHS.logout} data-block="auth/SignOutForm">
            <Button type="submit">退出登录</Button>
          </form>
        </Section>
      </div>
    </SiteShell>
  )
}
