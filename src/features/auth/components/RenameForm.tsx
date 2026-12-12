/**
 * 改个人身份称呼的表单。称呼是别的成员在项目里看到的名字。
 */
import { Button } from '../../../design/ui/Button'
import { TextInput } from '../../../design/ui/TextInput'
import { AUTH_PATHS } from '../paths'

type RenameFormProps = {
  /** 输入框里的值：出错时是上一次提交的内容，否则是现在的称呼。 */
  value: string
  error?: string
}

export function RenameForm(props: RenameFormProps) {
  return (
    <form
      method="post"
      action={AUTH_PATHS.personName}
      class="max-w-md space-y-4"
      data-block="auth/RenameForm"
    >
      <TextInput
        name="name"
        id="person-name"
        label="称呼"
        maxlength={40}
        required
        value={props.value}
        error={props.error}
        hint="项目里的其他成员看到的是这个名字。实名认证通过后，以认证的姓名为准。"
      />
      <Button type="submit">保存称呼</Button>
    </form>
  )
}
