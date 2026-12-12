/**
 * 一份认证申请的全部内容，供审核的人核对。个人的证件号码显示的是打了码的写法：审核的人也看不到原文。
 */
import {
  DOCUMENT_LABELS,
  PROVIDER_OUTCOME_LABELS,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_SHAPES
} from '../../verification'
import type { ReviewItem } from '../../verification'
import { ACCESS_LEVEL_LABELS } from '../../../domain/permissions/levels'
import { formatDateTime } from '../../../design/format/datetime'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import type { DescriptionItem } from '../../../design/ui/DescriptionList'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { StatusTag } from '../../../design/ui/StatusTag'

type RequestFactsProps = {
  item: ReviewItem
  /** 实名核验是不是模拟的。 */
  simulated: boolean
}

export function RequestFacts(props: RequestFactsProps) {
  const { item } = props
  const items: DescriptionItem[] = [
    { label: '办理的认证', value: REQUEST_KIND_LABELS[item.kind] },
    {
      label: '状态',
      value: (
        <StatusTag shape={REQUEST_STATUS_SHAPES[item.status]}>{REQUEST_STATUS_LABELS[item.status]}</StatusTag>
      )
    },
    {
      label: '身份现在的名称和级别',
      value: (
        <span>
          {item.subjectName}
          <span class="ml-2 text-xs text-ink-mute">{ACCESS_LEVEL_LABELS[item.subjectLevel]}</span>
        </span>
      )
    },
    { label: item.kind === 'person' ? '申请认证的姓名' : '申请认证的企业名称', value: item.legalName },
    {
      label: DOCUMENT_LABELS[item.kind],
      value: <span class="break-all font-mono">{item.documentDisplay}</span>
    }
  ]
  if (item.legalRepresentative !== null) {
    items.push({ label: '法定代表人', value: item.legalRepresentative })
  }
  items.push(
    { label: '提交人', value: <span class="font-mono">{item.submitterPhoneMasked}</span> },
    { label: '提交时间', value: <span class="font-mono">{formatDateTime(item.submittedAt)}</span> },
    {
      label: '核验服务的结论',
      value: (
        <span class="flex flex-wrap items-center gap-2">
          {props.simulated && <SimulatedTag reason="实名核验是模拟的" />}
          <span>{PROVIDER_OUTCOME_LABELS[item.providerOutcome]}</span>
        </span>
      )
    }
  )
  if (item.reviewedAt !== null) {
    items.push({ label: '审核时间', value: <span class="font-mono">{formatDateTime(item.reviewedAt)}</span> })
  }
  if (item.reviewNote !== null) {
    items.push({ label: '审核意见', value: item.reviewNote })
  }
  return (
    <div class="max-w-3xl" data-block="admin/RequestFacts" data-request-status={item.status}>
      <DescriptionList items={items} />
    </div>
  )
}
