/**
 * 个人实名的表单：姓名和居民身份证号码。
 */
import { Button } from '../../../design/ui/Button'
import { TextInput } from '../../../design/ui/TextInput'
import { RETURN_TO_PARAMETER } from '../../../platform/return-to'
import { VERIFY_PATHS } from '../paths'
import { SampleNumbers } from './SampleNumbers'

/** 表单上一次提交的内容和各项的出错提示。 */
export type PersonDraft = {
  legalName: string
  idNumber: string
  errors: { legalName?: string; idNumber?: string }
}

type PersonFormProps = {
  draft?: PersonDraft
  /** 示例身份证号码。核验不是模拟的时候为 null。 */
  sample: string | null
  /** 办完之后回到哪里；没有时为 null。 */
  returnTo: string | null
}

export function PersonForm(props: PersonFormProps) {
  return (
    <div class="max-w-md space-y-6" data-block="verification/PersonForm">
      {props.sample !== null && <SampleNumbers label="身份证号码" value={props.sample} />}
      <form method="post" action={VERIFY_PATHS.person} class="space-y-5" data-verify-form="person">
        {props.returnTo !== null && <input type="hidden" name={RETURN_TO_PARAMETER} value={props.returnTo} />}
        <TextInput
          name="legalName"
          label="姓名"
          maxlength={40}
          autocomplete="off"
          required
          value={props.draft?.legalName}
          error={props.draft?.errors.legalName}
          hint="与证件上的一致。通过之后，你在平台上的称呼会换成这个姓名，不能再自己改。"
        />
        <TextInput
          name="idNumber"
          label="居民身份证号码"
          maxlength={24}
          autocomplete="off"
          required
          value={props.draft?.idNumber}
          error={props.draft?.errors.idNumber}
          hint="18 位。平台不保存号码原文，只保存打了码的写法和一份用来查重的摘要。"
        />
        <Button type="submit" variant="primary">
          提交个人实名
        </Button>
      </form>
    </div>
  )
}
