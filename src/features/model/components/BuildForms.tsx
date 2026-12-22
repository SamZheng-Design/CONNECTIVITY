/**
 * 「自己从零搭」的三张表单：加量、加参数、加角色。
 *
 * 顺序是有意的，而且三步之间有依赖：
 *   一、先有量    这门生意用什么描述规模。不先有量，第二步的「跟着什么变」就没得选。
 *   二、再有参数  每期收多少、花多少、一次性投多少。
 *   三、最后角色  有哪几方，各自怎么拿钱。
 *
 * 这里**不写死任何一个量的名字**。网球填 courts，演唱会填 shows，
 * 这一块代码两个都不认识（docs/PRE-SETTING.md 第 1.1.1 节）。
 *
 * 角色表单里没有「谁来承担」这一栏：条款只挂在角色上（R1），
 * 人是后面另一件事。这正好接得住真实路径——线下谈好、管理人填条款出合同、对方再注册签字。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { RadioGroup } from '../../../design/ui/Choice'
import type { RadioOption } from '../../../design/ui/Choice'
import { Section } from '../../../design/ui/Page'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import {
  PARAMETER_FLOW_HINTS,
  PARAMETER_FLOW_LABELS,
  PARAMETER_FLOWS,
  PARAMETER_SOURCE_LABELS,
  PARAMETER_SOURCES
} from '../../../domain/model'
import { REWARD_KIND_LABELS, REWARD_KINDS, SETTLEMENT_STAGES } from '../../../domain/terms'
import type { QuantityView } from '../service'

type BuildFormsProps = {
  paths: { addQuantity: string; addParameter: string; addRole: string }
  /** 这个项目已经有的量。参数的「跟着什么变」只能从这里选。 */
  quantities: QuantityView[]
  errors?: Record<string, string>
  values?: Record<string, string>
}

const FLOW_OPTIONS: RadioOption[] = PARAMETER_FLOWS.map((flow) => ({
  value: flow,
  label: PARAMETER_FLOW_LABELS[flow],
  description: PARAMETER_FLOW_HINTS[flow]
}))

const SOURCE_OPTIONS: SelectOption[] = PARAMETER_SOURCES.map((source) => ({
  value: source,
  label: PARAMETER_SOURCE_LABELS[source]
}))

const STAGE_OPTIONS: RadioOption[] = [
  {
    value: SETTLEMENT_STAGES[0],
    label: '成本段',
    description: '在算出可分配现金之前拿走。房东、教练、艺人在这一段。'
  },
  {
    value: SETTLEMENT_STAGES[1],
    label: '分配段',
    description: '只按投资权益拿钱：债权、收入分成、股权，加完角色之后在「投资权益」里定。'
  }
]

const REWARD_OPTIONS: RadioOption[] = REWARD_KINDS.map((reward) => ({
  value: reward,
  label: REWARD_KIND_LABELS[reward],
  description:
    reward === 'fixed'
      ? '每期拿一个固定的数，和生意好坏无关。'
      : reward === 'share_of_base'
        ? '按某个数的百分比拿。'
        : '前面的都拿完之后，剩下的归这一类角色分。'
}))

const CATEGORY_OPTIONS: SelectOption[] = [
  { value: 'capital', label: '出资' },
  { value: 'labor', label: '出力' },
  { value: 'resource', label: '出资源' },
  { value: 'coordination', label: '牵头' }
]

const BASE_OPTIONS: SelectOption[] = [
  { value: 'revenue', label: '营业收入' },
  { value: 'profit', label: '净利润' },
  { value: 'distributable', label: '可分配现金' }
]

export function BuildForms(props: BuildFormsProps) {
  const value = (name: string) => props.values?.[name]
  const error = (name: string) => props.errors?.[name]
  const hasQuantities = props.quantities.length > 0

  // 「不随规模变」排在最前：大多数固定支出都是这一类。
  const driverOptions: SelectOption[] = [
    { value: '', label: '不随规模变' },
    ...props.quantities.map((quantity) => ({
      value: quantity.key,
      label: `随${quantity.label}变`
    }))
  ]

  return (
    <div id="build" class="scroll-mt-6" data-block="model/BuildForms">
      <Section
        id="build-quantity"
        eyebrow="02"
        title="第一步：这门生意用什么描述规模"
        description="场地数、场次、床位数、车辆数——叫什么由你定。后面的收入和成本可以跟着它变。"
      >
        <Card title="加一个量">
          <form method="post" action={props.paths.addQuantity} class="max-w-xl space-y-4">
            <TextInput
              name="label"
              id="quantity-label"
              label="这个量叫什么"
              required
              maxlength={20}
              hint="写给人看的名字，例如「场地数」「场次」。"
              value={value('label')}
              error={error('label')}
            />
            <TextInput
              name="key"
              id="quantity-key"
              label="标识"
              required
              maxlength={24}
              hint="小写字母和数字，例如 courts、shows。参数靠它指明跟着哪个量变，定下来之后别再改。"
              value={value('key')}
              error={error('key')}
            />
            <div class="grid gap-4 sm:grid-cols-2">
              <TextInput
                name="value"
                id="quantity-value"
                label="现在是多少"
                required
                inputmode="numeric"
                hint="整数。它同时作为基准值，之后试算改的是基准之外的那个数。"
                value={value('value')}
                error={error('value')}
              />
              <TextInput
                name="unit"
                id="quantity-unit"
                label="单位"
                maxlength={12}
                hint="可以不填，例如「片」「场」「人」。"
                value={value('unit')}
                error={error('unit')}
              />
            </div>
            <Button type="submit" variant="primary" size="sm">
              加这个量
            </Button>
          </form>
        </Card>
      </Section>

      <Section
        id="build-parameter"
        eyebrow="03"
        title="第二步：每期收多少、花多少"
        description="一项一项加。标着「待补」的不当作零：它会在页面上提醒你还差这个数（R10）。"
      >
        <Card title="加一项收入或成本">
          <form method="post" action={props.paths.addParameter} class="max-w-xl space-y-4">
            <TextInput
              name="label"
              id="parameter-label"
              label="这一项叫什么"
              required
              maxlength={40}
              hint="例如「月租金」「票房收入」「教练课时费」。"
              value={value('label')}
              error={error('label')}
            />
            <RadioGroup
              name="flow"
              label="算在哪"
              required
              options={FLOW_OPTIONS}
              value={value('flow')}
              error={error('flow')}
            />
            <div class="grid gap-4 sm:grid-cols-2">
              <TextInput
                name="amount"
                id="parameter-amount"
                label="金额"
                inputmode="decimal"
                prefix="¥"
                hint="按元填。来源选「待补」时可以先空着。"
                value={value('amount')}
                error={error('amount')}
              />
              <TextInput
                name="unit"
                id="parameter-unit"
                label="单位"
                maxlength={12}
                hint="可以不填，例如「元 / 月」。"
                value={value('unit')}
                error={error('unit')}
              />
            </div>
            <Select
              name="source"
              id="parameter-source"
              label="这个数是哪来的"
              required
              options={SOURCE_OPTIONS}
              placeholder="请选择"
              hint="合同上写的是「事实」，同行打听来的是「外部参考」，自己拍的是「假设」，还没问到的是「待补」。"
              value={value('source')}
              error={error('source')}
            />
            <Select
              name="driver"
              id="parameter-driver"
              label="跟着什么变"
              options={driverOptions}
              hint={
                hasQuantities
                  ? '选了之后，改规模时这一项会按比例一起动。'
                  : '这个项目还没有量，所以只能选「不随规模变」。先去上一步加一个量。'
              }
              value={value('driver')}
              error={error('driver')}
            />
            <TextInput
              name="period"
              id="parameter-period"
              label="第几期发生"
              inputmode="numeric"
              hint="可以不填，不填表示每期都发生。一次性的投入填具体第几期，例如装修填 0。"
              value={value('period')}
              error={error('period')}
            />
            <Button type="submit" variant="primary" size="sm">
              加这一项
            </Button>
          </form>
        </Card>
      </Section>

      <Section
        id="build-role"
        eyebrow="04"
        title="第三步：有哪几方，各自怎么拿钱"
        description="这里只填条款，不填人。条款挂在角色上（R1）——线下谈定之后先把条款录进来，对方以后再注册签字。"
      >
        <Card title="加一个角色">
          <form method="post" action={props.paths.addRole} class="max-w-xl space-y-4">
            <TextInput
              name="name"
              id="role-name"
              label="这一方叫什么"
              required
              maxlength={20}
              hint="写角色，不写人名，例如「房东」「主理教练」「投资人」。"
              value={value('name')}
              error={error('name')}
            />
            <Select
              name="category"
              id="role-category"
              label="他出的是什么"
              required
              options={CATEGORY_OPTIONS}
              placeholder="请选择"
              value={value('category')}
              error={error('category')}
            />
            <RadioGroup
              name="stage"
              label="在哪一段结算"
              required
              options={STAGE_OPTIONS}
              value={value('stage')}
              error={error('stage')}
            />
            <RadioGroup
              name="reward"
              label="怎么拿钱"
              required
              options={REWARD_OPTIONS}
              value={value('reward')}
              error={error('reward')}
            />
            <div class="grid gap-4 sm:grid-cols-2">
              <TextInput
                name="amount"
                id="role-amount"
                label="固定金额"
                inputmode="decimal"
                prefix="¥"
                hint="只有选「固定金额」时要填。"
                value={value('amount')}
                error={error('amount')}
              />
              <TextInput
                name="percent"
                id="role-percent"
                label="分成比例"
                inputmode="decimal"
                suffix="%"
                hint="只有选「按比例分成」时要填，最多一位小数。"
                value={value('percent')}
                error={error('percent')}
              />
            </div>
            <Select
              name="base"
              id="role-base"
              label="按哪个数分成"
              options={BASE_OPTIONS}
              placeholder="请选择"
              hint="只有选「按比例分成」时要填。营业收入、净利润、可分配现金是三个不同的数（R9），别选错。"
              value={value('base')}
              error={error('base')}
            />
            <TextInput
              name="priority"
              id="role-priority"
              label="分配顺序"
              required
              inputmode="numeric"
              hint="小的先拿。拿固定金额的排前面，分剩下的排最后，例如 10 / 20 / 30。"
              value={value('priority') ?? '30'}
              error={error('priority')}
            />
            <TextInput
              name="basis"
              id="role-basis"
              label="钱按什么算"
              maxlength={120}
              hint="一句话，写给人看，例如「每月固定 129,600 元」。可以不填。"
              value={value('basis')}
              error={error('basis')}
            />
            <TextInput
              name="contribution"
              id="role-contribution"
              label="贡献条款"
              maxlength={200}
              hint="这一方要做什么。可以不填，之后在方案里补。"
              value={value('contribution')}
              error={error('contribution')}
            />
            <TextInput
              name="benefit"
              id="role-benefit"
              label="收益条款"
              maxlength={200}
              hint="这一方能得到什么。可以不填。"
              value={value('benefit')}
              error={error('benefit')}
            />
            <Button type="submit" variant="primary" size="sm">
              加这个角色
            </Button>
          </form>
        </Card>
      </Section>
    </div>
  )
}
