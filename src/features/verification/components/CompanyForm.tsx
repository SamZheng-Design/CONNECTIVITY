/**
 * 企业认证的表单：统一社会信用代码和法定代表人。企业名称用的是添加企业时填的名称，这里不能改。
 */
import { Button } from '../../../design/ui/Button'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { TextInput } from '../../../design/ui/TextInput'
import { RETURN_TO_PARAMETER } from '../../../platform/return-to'
import { VERIFY_PATHS } from '../paths'
import { SampleNumbers } from './SampleNumbers'

/** 表单上一次提交的内容和各项的出错提示。 */
export type CompanyDraft = {
  creditCode: string
  legalRepresentative: string
  errors: { creditCode?: string; legalRepresentative?: string }
}

type CompanyFormProps = {
  /** 企业名称：添加企业时填的。 */
  companyName: string
  draft?: CompanyDraft
  /** 示例统一社会信用代码。核验不是模拟的时候为 null。 */
  sample: string | null
  /** 办完之后回到哪里；没有时为 null。 */
  returnTo: string | null
}

export function CompanyForm(props: CompanyFormProps) {
  return (
    <div class="max-w-md space-y-6" data-block="verification/CompanyForm">
      {props.sample !== null && <SampleNumbers label="统一社会信用代码" value={props.sample} />}
      <DescriptionList items={[{ label: '企业名称', value: props.companyName }]} />
      <p class="text-xs leading-relaxed text-ink-mute">
        认证的名称就是上面这个，要与营业执照上的全称一致。名称不对的话，请回到“账户与身份”重新添加一家名称正确的企业。
      </p>
      <form method="post" action={VERIFY_PATHS.company} class="space-y-5" data-verify-form="company">
        {props.returnTo !== null && <input type="hidden" name={RETURN_TO_PARAMETER} value={props.returnTo} />}
        <TextInput
          name="creditCode"
          label="统一社会信用代码"
          maxlength={24}
          autocomplete="off"
          required
          value={props.draft?.creditCode}
          error={props.draft?.errors.creditCode}
          hint="18 位，在营业执照上。"
        />
        <TextInput
          name="legalRepresentative"
          label="法定代表人姓名"
          maxlength={40}
          autocomplete="off"
          required
          value={props.draft?.legalRepresentative}
          error={props.draft?.errors.legalRepresentative}
        />
        <Button type="submit" variant="primary">
          提交企业认证
        </Button>
      </form>
    </div>
  )
}
