/**
 * 认证审核 · 一份申请的详情。待审核的申请在这里通过或驳回；审过的只看结果。
 */
import type { ReviewItem } from '../../verification'
import { Breadcrumbs } from '../../../design/ui/Breadcrumbs'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { DecisionForms } from '../components/DecisionForms'
import type { DecisionDraft } from '../components/DecisionForms'
import { RequestFacts } from '../components/RequestFacts'
import { ADMIN_PATHS } from '../paths'

type ReviewDetailPageProps = {
  visit: Visit
  item: ReviewItem
  /** 实名核验是不是模拟的。 */
  simulated: boolean
  /** 页面顶部的提示。 */
  notice?: NoticeMessage | null
  approve?: DecisionDraft
  reject?: DecisionDraft
}

export function ReviewDetailPage(props: ReviewDetailPageProps) {
  const { item } = props
  return (
    <SiteShell title="认证申请" visit={props.visit}>
      <div data-block="admin/ReviewDetail">
        <Breadcrumbs
          items={[
            { label: '运营后台', href: ADMIN_PATHS.home },
            { label: '认证审核', href: ADMIN_PATHS.verifications },
            { label: item.legalName }
          ]}
        />
        <div class="mt-4">
          <PageHeading eyebrow="认证审核" title={item.legalName} />
        </div>
        {props.notice !== undefined && props.notice !== null && (
          <div class="mt-6 max-w-3xl" data-page-notice>
            <Notice tone={props.notice.tone} title={props.notice.title}>
              {props.notice.text}
            </Notice>
          </div>
        )}
      </div>

      <div class="mt-10">
        <Section
          id="facts"
          eyebrow="01"
          title="申请内容"
          description="申请人提交的资料，以及这个身份现在的情况。"
        >
          <RequestFacts item={item} simulated={props.simulated} />
        </Section>

        <Section
          id="decision"
          eyebrow="02"
          title="审核"
          description="通过之后，这个身份升为“已实名”；个人身份的称呼同时换成认证的姓名。"
        >
          {item.status !== 'pending' ? (
            <div class="max-w-3xl" data-review-closed>
              <Notice title="这份申请已经审过了。">
                {item.reviewNote === null ? '结果见上面的“状态”。' : '结果见上面的“状态”和“审核意见”。'}
              </Notice>
            </div>
          ) : item.ownSubmission ? (
            <div class="max-w-3xl" data-review-own>
              <Notice tone="warning" title="这份申请是你自己提交的，不能自己审核。">
                请另一位运营人员处理。
              </Notice>
            </div>
          ) : (
            <DecisionForms requestId={item.id} approve={props.approve} reject={props.reject} />
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
