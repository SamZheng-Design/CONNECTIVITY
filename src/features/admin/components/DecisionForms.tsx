/**
 * 审核一份申请的两张表单：通过（备注可以不写），驳回（必须写原因，申请人会看到）。
 */
import { Button } from '../../../design/ui/Button'
import { Textarea } from '../../../design/ui/Textarea'
import { ADMIN_PATHS } from '../paths'

/** 一张表单上一次提交的内容和出错提示。 */
export type DecisionDraft = {
  value: string
  error?: string
}

type DecisionFormsProps = {
  requestId: string
  approve?: DecisionDraft
  reject?: DecisionDraft
}

export function DecisionForms(props: DecisionFormsProps) {
  return (
    <div class="grid max-w-3xl gap-x-10 gap-y-10 md:grid-cols-2" data-block="admin/DecisionForms">
      <form
        method="post"
        action={ADMIN_PATHS.approve(props.requestId)}
        class="space-y-4"
        data-review-form="approve"
      >
        <Textarea
          name="note"
          id="approve-note"
          label="通过的备注"
          rows={3}
          maxlength={220}
          value={props.approve?.value}
          error={props.approve?.error}
          hint="可以不写。申请人能看到。"
        />
        <Button type="submit" variant="primary">
          通过
        </Button>
      </form>
      <form
        method="post"
        action={ADMIN_PATHS.reject(props.requestId)}
        class="space-y-4"
        data-review-form="reject"
      >
        <Textarea
          name="note"
          id="reject-note"
          label="驳回的原因"
          rows={3}
          maxlength={220}
          required
          value={props.reject?.value}
          error={props.reject?.error}
          hint="必须写。申请人会在认证页上看到，据此修改资料。"
        />
        <Button type="submit">驳回</Button>
      </form>
    </div>
  )
}
