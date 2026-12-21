/**
 * 往一份草稿里加内容的三张表单：加一个规模项、加一条建议参数、加一个默认角色。
 *
 * 只有草稿能加。版本一经发布，这三张表单就不再显示（见 TemplateDetailPage）。
 *
 * 顺序是有意的：先有规模项，参数的「跟着什么变」才有得选。
 * 这里**不写死任何一个规模项的名字**：网球填「场地数 courts」，演唱会填「场次 shows」，
 * 这一块代码两个都不认识（docs/PRE-SETTING.md 第 1.1.1 节）。
 */
import { Button } from '../../../design/ui/Button'
import { Checkbox } from '../../../design/ui/Choice'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import { PARAMETER_FLOW_LABELS, PARAMETER_FLOWS } from '../../../domain/model'
import {
  PARAMETER_KIND_LABELS,
  PARAMETER_KINDS,
  PARAMETER_SOURCE_LABELS,
  PARAMETER_SOURCES,
  ROLE_BASE_LABELS,
  ROLE_BASES,
  ROLE_CATEGORIES,
  ROLE_CATEGORY_HINTS,
  ROLE_CATEGORY_LABELS,
  ROLE_REWARD_LABELS,
  ROLE_REWARDS,
  ROLE_STAGE_HINTS,
  ROLE_STAGE_LABELS,
  ROLE_STAGES
} from '../../library'
import type { QuantityView } from '../../library'
import { TEMPLATE_PATHS } from '../templates.paths'
import type { FormDraft } from './DirectoryForms'

type DraftFormsProps = {
  versionId: string
  /** 这一版已经有的规模项。参数的「跟着什么变」只能从这里选。 */
  quantities: QuantityView[]
  quantity?: FormDraft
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

const FLOW_OPTIONS: SelectOption[] = PARAMETER_FLOWS.map((flow) => ({
  value: flow,
  label: PARAMETER_FLOW_LABELS[flow]
}))

const CATEGORY_OPTIONS: SelectOption[] = ROLE_CATEGORIES.map((category) => ({
  value: category,
  label: ROLE_CATEGORY_LABELS[category]
}))

const REWARD_OPTIONS: SelectOption[] = ROLE_REWARDS.map((reward) => ({
  value: reward,
  label: ROLE_REWARD_LABELS[reward]
}))

const STAGE_OPTIONS: SelectOption[] = ROLE_STAGES.map((stage) => ({
  value: stage,
  label: ROLE_STAGE_LABELS[stage]
}))

const BASE_OPTIONS: SelectOption[] = ROLE_BASES.map((base) => ({
  value: base,
  label: ROLE_BASE_LABELS[base]
}))

export function DraftForms(props: DraftFormsProps) {
  const quantityValue = (name: string) => props.quantity?.values?.[name]
  const quantityError = (name: string) => props.quantity?.errors?.[name]
  const parameterValue = (name: string) => props.parameter?.values?.[name]
  const parameterError = (name: string) => props.parameter?.errors?.[name]
  const roleValue = (name: string) => props.role?.values?.[name]
  const roleError = (name: string) => props.role?.errors?.[name]
  // 「不随规模变」排在最前：大多数固定支出都是这一类。
  const driverOptions: SelectOption[] = [
    { value: '', label: '不随规模变' },
    ...props.quantities.map((quantity) => ({ value: quantity.key, label: `随${quantity.label}变` }))
  ]
  return (
    <div class="grid max-w-5xl gap-x-10 gap-y-10 md:grid-cols-3" data-block="admin/DraftForms">
      <form
        method="post"
        action={TEMPLATE_PATHS.addQuantity(props.versionId)}
        class="space-y-4"
        data-draft-form="quantity"
      >
        <h3 class="text-xs tracking-label text-ink-mute">加一个规模项</h3>
        <p class="text-xs leading-relaxed text-ink-mute">
          这门生意用什么描述规模：场地数、场次、床位数——叫什么由你定。参数可以跟着它变。
        </p>
        <TextInput
          name="label"
          id="quantity-label"
          label="叫什么"
          required
          maxlength={20}
          hint="例如 场地数、场次。"
          value={quantityValue('label')}
          error={quantityError('label')}
        />
        <TextInput
          name="key"
          id="quantity-key"
          label="标识"
          required
          maxlength={24}
          hint="小写字母和数字，字母开头，例如 courts、shows。参数靠它认这个规模项，同一版里不能重复。"
          value={quantityValue('key')}
          error={quantityError('key')}
        />
        <TextInput
          name="value"
          id="quantity-value"
          label="基准值"
          required
          inputmode="numeric"
          hint="参数上的金额是在这个规模下填的。例如 4 片场地、1 场演出。"
          value={quantityValue('value')}
          error={quantityError('value')}
        />
        <TextInput
          name="unit"
          id="quantity-unit"
          label="单位"
          hint="可以不写，例如 片、场。"
          maxlength={12}
          value={quantityValue('unit')}
          error={quantityError('unit')}
        />
        <TextInput
          name="position"
          id="quantity-position"
          label="顺序"
          required
          inputmode="numeric"
          value={quantityValue('position') ?? '0'}
          error={quantityError('position')}
        />
        <Button type="submit" size="sm">
          加入规模项
        </Button>
      </form>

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
          name="flow"
          id="parameter-flow"
          label="算在哪"
          required
          hint="收入进营业收入；成本从收入里扣；一次性投入是开门之前要花出去的钱；备注只写在那里给人看，不参与计算。"
          options={FLOW_OPTIONS}
          value={parameterValue('flow') ?? 'cost'}
          error={parameterError('flow')}
        />
        <Select
          name="kind"
          id="parameter-kind"
          label="数值形式"
          required
          hint="只有金额能算进账里。百分比、数量、文字只能是备注。"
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
          hint={
            props.quantities.length === 0
              ? '这一版还没有规模项，所以只能选「不随规模变」。要让它跟着规模变，先在左边加一个规模项。'
              : '改了规模之后，这一项要不要跟着动。'
          }
          options={driverOptions}
          value={parameterValue('driver') ?? ''}
          error={parameterError('driver')}
        />
        <TextInput
          name="period"
          id="parameter-period"
          label="第几期发生"
          inputmode="numeric"
          hint="不填表示每期都发生。一次性的事件填具体期次，从 0 开始，例如签约时付的那一笔填 0。"
          value={parameterValue('period')}
          error={parameterError('period')}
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
          name="amount"
          id="role-amount"
          label="默认金额"
          inputmode="decimal"
          hint="收益形式是固定报酬或债权时填：每期拿多少，按元。可以不填，不填由发起方自己定。"
          value={roleValue('amount')}
          error={roleError('amount')}
        />
        <TextInput
          name="percent"
          id="role-percent"
          label="默认比例"
          inputmode="decimal"
          suffix="%"
          hint="收益形式是收入分成时填，最多一位小数。可以不填。"
          value={roleValue('percent')}
          error={roleError('percent')}
        />
        <Select
          name="base"
          id="role-base"
          label="按哪个数分成"
          hint="只对收入分成有用。"
          options={BASE_OPTIONS}
          value={roleValue('base') ?? 'revenue'}
          error={roleError('base')}
        />
        <TextInput
          name="weight"
          id="role-weight"
          label="默认权重"
          inputmode="numeric"
          hint="收益形式是股权时填：分剩下的那部分时占几份。可以不填，不填按 1 份。"
          value={roleValue('weight')}
          error={roleError('weight')}
        />
        <Checkbox
          name="lends"
          label="这个角色出的钱是借给项目的"
          description="照这一版的债权条款还本付息。选了这一项，下面两栏就不能填：债权不和收入分成、股权合在同一份里。"
          checked={roleValue('lends') === 'on'}
        />
        <TextInput
          name="shareUnits"
          id="role-share-units"
          label="每一份带几份收入分成"
          inputmode="numeric"
          hint="可以不填，不填就是不带。照这一版的收入分成条款分。"
          value={roleValue('shareUnits')}
          error={roleError('shareUnits')}
        />
        <TextInput
          name="equityUnits"
          id="role-equity-units"
          label="每一份带几股"
          inputmode="numeric"
          hint="可以不填，不填就是不带。持股比例 = 持有的股数 ÷ 全部股数；不出钱也可以持股。"
          value={roleValue('equityUnits')}
          error={roleError('equityUnits')}
        />
        <TextInput
          name="basis"
          id="role-basis"
          label="钱按什么算"
          hint="一句话写给人看。例如“每月固定 129,600 元”“票房的 12%”。"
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
