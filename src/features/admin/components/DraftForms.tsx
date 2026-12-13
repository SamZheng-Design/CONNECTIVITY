/**
 * 往一份草稿里加内容的两张表单：加一条建议参数、加一个默认角色。
 *
 * 只有草稿能加。版本一经发布，这两张表单就不再显示（见 TemplateDetailPage）。
 */
import { Button } from '../../../design/ui/Button'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import {
  PARAMETER_DRIVER_LABELS,
  PARAMETER_DRIVERS,
  PARAMETER_KIND_LABELS,
  PARAMETER_KINDS,
  PARAMETER_SOURCE_LABELS,
  PARAMETER_SOURCES,
  ROLE_CATEGORIES,
  ROLE_CATEGORY_HINTS,
  ROLE_CATEGORY_LABELS,
  ROLE_REWARD_LABELS,
  ROLE_REWARDS,
  ROLE_STAGE_HINTS,
  ROLE_STAGE_LABELS,
  ROLE_STAGES
} from '../../library'
import { TEMPLATE_PATHS } from '../templates.paths'
import type { FormDraft } from './DirectoryForms'

type DraftFormsProps = {
  versionId: string
  parameter?: FormDraft
  role?: FormDraft
}

const KIND_OPTIONS: SelectOption[] = PARAMETER_KINDS.map((kind) => ({
  value: kind,
  label: PARAMETER_KIND_LABELS[kind]
}))

const SOURCE_OPTIONS: SelectOption[] = PARAMETER_SOURCES.map((source) => ({
  value: source,
  label: PARAMETER_SOURCE_LABELS[source]
}))

const CATEGORY_OPTIONS: SelectOption[] = ROLE_CATEGORIES.map((category) => ({
  value: category,
  label: ROLE_CATEGORY_LABELS[category]
}))

const REWARD_OPTIONS: SelectOption[] = ROLE_REWARDS.map((reward) => ({
  value: reward,
  label: ROLE_REWARD_LABELS[reward]
}))

const DRIVER_OPTIONS: SelectOption[] = PARAMETER_DRIVERS.map((driver) => ({
  value: driver,
  label: PARAMETER_DRIVER_LABELS[driver]
}))

const STAGE_OPTIONS: SelectOption[] = ROLE_STAGES.map((stage) => ({
  value: stage,
  label: ROLE_STAGE_LABELS[stage]
}))

export function DraftForms(props: DraftFormsProps) {
  const parameterValue = (name: string) => props.parameter?.values?.[name]
  const parameterError = (name: string) => props.parameter?.errors?.[name]
  const roleValue = (name: string) => props.role?.values?.[name]
  const roleError = (name: string) => props.role?.errors?.[name]
  return (
    <div class="grid max-w-4xl gap-x-10 gap-y-10 md:grid-cols-2" data-block="admin/DraftForms">
      <form
        method="post"
        action={TEMPLATE_PATHS.addParameter(props.versionId)}
        class="space-y-4"
        data-draft-form="parameter"
      >
        <h3 class="text-xs tracking-label text-ink-mute">加一条建议参数</h3>
        <TextInput
          name="label"
          id="parameter-label"
          label="参数名"
          required
          maxlength={40}
          value={parameterValue('label')}
          error={parameterError('label')}
        />
        <Select
          name="kind"
          id="parameter-kind"
          label="数值形式"
          required
          options={KIND_OPTIONS}
          value={parameterValue('kind') ?? 'money'}
          error={parameterError('kind')}
        />
        <TextInput
          name="value"
          id="parameter-value"
          label="建议值"
          hint="数值形式选“金额”时按元填，最多两位小数；来源选“待补”时可以不填。"
          maxlength={40}
          value={parameterValue('value')}
          error={parameterError('value')}
        />
        <TextInput
          name="unit"
          id="parameter-unit"
          label="单位"
          hint="可以不写，例如 元 / 月、人、%。"
          maxlength={12}
          value={parameterValue('unit')}
          error={parameterError('unit')}
        />
        <Select
          name="source"
          id="parameter-source"
          label="来源"
          required
          hint="标“待补”的参数不当作 0，发起项目时要自己填。"
          options={SOURCE_OPTIONS}
          value={parameterValue('source') ?? 'assumption'}
          error={parameterError('source')}
        />
        <Select
          name="driver"
          id="parameter-driver"
          label="跟着什么变"
          required
          hint="改了场地数、营业时长、教练人数之后，这一项要不要跟着动。例如前台人工随营业时长，维护费随场地数，店长工资不随规模变。"
          options={DRIVER_OPTIONS}
          value={parameterValue('driver') ?? 'none'}
          error={parameterError('driver')}
        />
        <TextInput
          name="position"
          id="parameter-position"
          label="顺序"
          required
          inputmode="numeric"
          value={parameterValue('position') ?? '0'}
          error={parameterError('position')}
        />
        <Button type="submit" size="sm">
          加入参数
        </Button>
      </form>

      <form
        method="post"
        action={TEMPLATE_PATHS.addRole(props.versionId)}
        class="space-y-4"
        data-draft-form="role"
      >
        <h3 class="text-xs tracking-label text-ink-mute">加一个默认角色</h3>
        <TextInput
          name="name"
          id="role-name"
          label="角色名"
          required
          maxlength={40}
          value={roleValue('name')}
          error={roleError('name')}
        />
        <Select
          name="stage"
          id="role-stage"
          label="在哪一段结算"
          required
          hint={`${ROLE_STAGE_HINTS.cost}${ROLE_STAGE_HINTS.distribution}`}
          options={STAGE_OPTIONS}
          value={roleValue('stage') ?? 'cost'}
          error={roleError('stage')}
        />
        <Select
          name="category"
          id="role-category"
          label="类别"
          required
          hint={ROLE_CATEGORY_HINTS.resource}
          options={CATEGORY_OPTIONS}
          value={roleValue('category') ?? 'labor'}
          error={roleError('category')}
        />
        <Select
          name="reward"
          id="role-reward"
          label="收益形式"
          required
          options={REWARD_OPTIONS}
          value={roleValue('reward') ?? 'fixed'}
          error={roleError('reward')}
        />
        <TextInput
          name="basis"
          id="role-basis"
          label="钱按什么算"
          hint="一句话。例如“每月固定 129,600 元”“课时 × 课时单价 × 60%”“分成基数 × 比例，回本前 4.92%、回本后 1.45% 永续”。"
          maxlength={120}
          value={roleValue('basis')}
          error={roleError('basis')}
        />
        <TextInput
          name="priority"
          id="role-priority"
          label="分配顺序"
          inputmode="numeric"
          hint="小的先拿。不填按收益形式给默认值：固定报酬 10、债权 20、收入分成 30、股权 40。"
          value={roleValue('priority')}
          error={roleError('priority')}
        />
        <TextInput
          name="contribution"
          id="role-contribution"
          label="贡献条款"
          required
          hint="这个角色要出什么：钱、人力、场地、渠道。"
          maxlength={200}
          value={roleValue('contribution')}
          error={roleError('contribution')}
        />
        <TextInput
          name="benefit"
          id="role-benefit"
          label="收益条款"
          required
          hint="这个角色得到什么，按什么口径、什么顺序。"
          maxlength={200}
          value={roleValue('benefit')}
          error={roleError('benefit')}
        />
        <TextInput
          name="position"
          id="role-position"
          label="顺序"
          required
          inputmode="numeric"
          value={roleValue('position') ?? '0'}
          error={roleError('position')}
        />
        <Button type="submit" size="sm">
          加入角色
        </Button>
      </form>
    </div>
  )
}
