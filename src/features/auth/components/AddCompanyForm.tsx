/**
 * 添加企业的表单：填一个企业名称。提交后新建一个企业身份，当前账户成为它的管理员。
 */
import { Button } from '../../../design/ui/Button'
import { TextInput } from '../../../design/ui/TextInput'
import { AUTH_PATHS } from '../paths'

type AddCompanyFormProps = {
  /** 上一次提交时填的名称，出错后原样带回。 */
  value?: string
  error?: string
}

export function AddCompanyForm(props: AddCompanyFormProps) {
  return (
    <form
      method="post"
      action={AUTH_PATHS.companies}
      class="max-w-md space-y-4"
      data-block="auth/AddCompanyForm"
    >
      <TextInput
        name="name"
        id="company-name"
        label="企业名称"
        maxlength={80}
        placeholder="营业执照上的全称"
        required
        value={props.value}
        error={props.error}
        hint="添加后是“已注册”级别，还不能以它的名义签约和收款；企业认证通过后才可以。"
      />
      <Button type="submit">添加企业</Button>
    </form>
  )
}
