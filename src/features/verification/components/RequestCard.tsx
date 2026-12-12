/**
 * 一份认证申请的内容和现在的状态。认证页用它显示“我提交的申请”。
 * 个人的证件号码显示的是打了码的写法。
 */
import { formatDateTime } from '../../../design/format/datetime'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import type { DescriptionItem } from '../../../design/ui/DescriptionList'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { StatusTag } from '../../../design/ui/StatusTag'
import {
  DOCUMENT_LABELS,
  PROVIDER_OUTCOME_LABELS,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_SHAPES
} from '../labels'
import type { RequestSummary } from '../service'

type RequestCardProps = {
  request: RequestSummary
  /** 实名核验是不是模拟的。 */
  simulated: boolean
}

export function RequestCard(props: RequestCardProps) {
  const { request } = props
  const items: DescriptionItem[] = [
    { label: '办理的认证', value: REQUEST_KIND_LABELS[request.kind] },
    {
      label: '状态',
      value: (
        <StatusTag shape={REQUEST_STATUS_SHAPES[request.status]}>
          {REQUEST_STATUS_LABELS[request.status]}
        </StatusTag>
      )
    },
    { label: request.kind === 'person' ? '姓名' : '企业名称', value: request.legalName },
    {
      label: DOCUMENT_LABELS[request.kind],
      value: <span class="break-all font-mono">{request.documentDisplay}</span>
    }
  ]
  if (request.legalRepresentative !== null) {
    items.push({ label: '法定代表人', value: request.legalRepresentative })
  }
  items.push({
    label: '提交时间',
    value: <span class="font-mono">{formatDateTime(request.submittedAt)}</span>
  })
  if (request.reviewedAt !== null) {
    items.push({
      label: '审核时间',
      value: <span class="font-mono">{formatDateTime(request.reviewedAt)}</span>
    })
  }
  if (request.reviewNote !== null) {
    items.push({ label: '审核意见', value: request.reviewNote })
  }
  return (
    <div class="max-w-3xl" data-block="verification/RequestCard" data-request-status={request.status}>
      <DescriptionList items={items} />
      <p class="mt-3 flex flex-wrap items-center gap-2 text-xs leading-relaxed text-ink-mute">
        {props.simulated && <SimulatedTag reason="实名核验是模拟的" />}
        <span>{PROVIDER_OUTCOME_LABELS[request.providerOutcome]}。</span>
      </p>
    </div>
  )
}
