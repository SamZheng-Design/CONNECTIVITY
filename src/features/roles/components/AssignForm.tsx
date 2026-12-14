/**
 * 把一位**已经加入这个项目的成员**指派到一个角色上。
 *
 * 为什么只能从已加入的成员里选，不能直接填一个名字：
 *
 *   所有人——主动的、被动的、线下已经谈死的——都得自己来注册、自己点加入。
 *   平台里不存在一个本人从没登录过的「人」。凭空造一个占位主体，
 *   它会一路污染实名、合同和打款的每一个下游。
 *
 * 那「线下谈好、人还没注册」怎么办？不用等人：
 * 条款挂在角色上（R1），所以角色可以先建好、金额先录进去，位置空着。
 * 等他注册、加入之后，管理人再把他填到这个位置上。
 *
 * 这张表单里**没有金额、没有条款**：这一项总共多少钱是「生意」那一页的事，
 * 这里只决定这笔钱由谁分、各占几份。
 */
import { Button } from '../../../design/ui/Button'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'

/** 可以指派的一位成员。 */
export type AssignCandidate = {
  subjectId: string
  subjectName: string
  subjectKind: 'person' | 'company'
}

type AssignFormProps = {
  roleId: string
  roleName: string
  action: string
  candidates: AssignCandidate[]
  /** 已经在这个角色上的主体。同一个人在同一个角色上只占一行，所以这些不再列出。 */
  taken: string[]
  errors?: Record<string, string>
}

export function AssignForm(props: AssignFormProps) {
  // 已经在这个角色上的人不再出现在下拉里：他要多占一些就改那一行的份数，不另开一行。
  // 但**换一个角色就是另一回事**——房东再承担投资人，那是另一块里的另一张表单（R3）。
  const options: SelectOption[] = props.candidates
    .filter((candidate) => !props.taken.includes(candidate.subjectId))
    .map((candidate) => ({
      value: candidate.subjectId,
      label: `${candidate.subjectName}（${candidate.subjectKind === 'company' ? '机构' : '个人'}）`
    }))

  if (options.length === 0) {
    return (
      <p class="text-xs leading-relaxed text-ink-mute" data-assign-empty={props.roleId}>
        没有可以指派的人了。
        <span class="text-ink">先把人请进项目</span>
        ——发个邀请链接，他注册、登录、加入之后，就能在这里选到他。
      </p>
    )
  }

  const errors = props.errors ?? {}
  return (
    <form method="post" action={props.action} class="space-y-3" data-assign-form={props.roleId}>
      <input type="hidden" name="roleId" value={props.roleId} />
      <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <Select
          name="subjectId"
          id={`subject-${props.roleId}`}
          label={`让谁承担「${props.roleName}」`}
          placeholder="从已加入的成员里选"
          options={options}
          error={errors[`subject-${props.roleId}`]}
          required
        />
        <TextInput
          name="units"
          id={`new-units-${props.roleId}`}
          label="份数"
          value="1"
          inputmode="numeric"
          hint="独占填 1"
          error={errors[`new-units-${props.roleId}`]}
        />
      </div>
      <TextInput
        name="note"
        id={`note-${props.roleId}`}
        label="备注"
        placeholder="例如：线下 12 月 3 日谈定"
        hint="写清这一条是怎么来的。以后对账时，这句话比任何记忆都可靠（R10）。"
        maxlength={200}
        error={errors[`note-${props.roleId}`]}
      />
      <Button type="submit" size="sm" variant="primary">
        指派
      </Button>
    </form>
  )
}
