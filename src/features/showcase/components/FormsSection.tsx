/**
 * 陈列页 · 表单。
 *
 * 这里的表单只用来看样子，没有提交的去处，所以不放提交按钮，也不包在 <form> 里。
 */
import { Checkbox, RadioGroup } from '../../../design/ui/Choice'
import { Select } from '../../../design/ui/Select'
import { Textarea } from '../../../design/ui/Textarea'
import { TextInput } from '../../../design/ui/TextInput'
import type { ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type FormsSectionProps = {
  section: ShowcaseSectionView
}

const FORM_OPTIONS = [
  { value: 'fixed', label: '固定报酬' },
  { value: 'share', label: '收入分成' },
  { value: 'debt', label: '债权（约定回报）' },
  { value: 'equity', label: '股权（剩余分配）' }
]

export function FormsSection(props: FormsSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/FormsSection">
      <Specimen name="单行输入" note="名称在上，说明在下。必填的一项在名称旁边写明。">
        <div class="grid max-w-3xl gap-x-6 gap-y-5 sm:grid-cols-2">
          <TextInput
            name="sample-phone"
            label="手机号"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            placeholder="11 位手机号"
            hint="用于登录和接收通知。"
            required
          />
          <TextInput name="sample-name" label="项目名称" value="一个示例名称" />
        </div>
      </Specimen>

      <Specimen name="带单位" note="金额、比例这类数字，把单位固定写在输入框旁边，避免填错量级。">
        <div class="grid max-w-3xl gap-x-6 gap-y-5 sm:grid-cols-2">
          <TextInput
            name="sample-amount"
            label="出资金额"
            inputmode="decimal"
            prefix="¥"
            suffix="万元"
            value="500"
          />
          <TextInput name="sample-ratio" label="分成比例" inputmode="decimal" suffix="%" value="12.5" />
        </div>
      </Specimen>

      <Specimen name="出错、只读与不可用" note="出错的一项边框加重，提示前有划线方块，并写清怎么改。">
        <div class="grid max-w-3xl gap-x-6 gap-y-5 sm:grid-cols-3">
          <TextInput
            name="sample-invalid"
            label="分成比例"
            suffix="%"
            value="120"
            error="比例不能超过 100%。请填 0 到 100 之间的数。"
          />
          <TextInput
            name="sample-readonly"
            label="模板版本"
            value="v1"
            readonly
            hint="由模板决定，不能在这里改。"
          />
          <TextInput name="sample-disabled" label="结算周期" value="按月" disabled />
        </div>
      </Specimen>

      <Specimen name="多行输入">
        <div class="max-w-3xl">
          <Textarea
            name="sample-background"
            label="项目背景"
            placeholder="这个项目在哪里、做什么、现在进行到哪一步。"
            hint="成员都能看到这段文字。"
          />
        </div>
      </Specimen>

      <Specimen name="下拉选择" note="选项较多或不需要一眼看全时使用。">
        <div class="grid max-w-3xl gap-x-6 gap-y-5 sm:grid-cols-2">
          <Select name="sample-form" label="收益形式" options={FORM_OPTIONS} placeholder="请选择" required />
          <Select
            name="sample-form-invalid"
            label="收益形式"
            options={FORM_OPTIONS}
            placeholder="请选择"
            error="请选择一种收益形式。"
          />
        </div>
      </Specimen>

      <Specimen name="单选与勾选" note="选项不多、需要一眼看全时用单选组。">
        <div class="grid max-w-3xl gap-x-6 gap-y-6 sm:grid-cols-2">
          <RadioGroup
            name="sample-contribution"
            label="贡献要素"
            value="capital"
            options={[
              { value: 'capital', label: '资金', description: '按约定金额和时间出资。' },
              { value: 'labor', label: '人力与时间', description: '按约定的岗位和工时投入。' },
              { value: 'channel', label: '渠道', description: '带来客户或合作资源。' },
              { value: 'other', label: '其他', description: '这一项暂时不能选。', disabled: true }
            ]}
          />
          <div class="space-y-6">
            <RadioGroup
              name="sample-cycle"
              label="结算周期"
              layout="inline"
              value="month"
              options={[
                { value: 'month', label: '按月' },
                { value: 'quarter', label: '按季' }
              ]}
              hint="模板给出默认值，发起方可以改。"
            />
            <div class="space-y-2.5">
              <Checkbox name="sample-agree" label="我已阅读并同意上述条款" checked />
              <Checkbox name="sample-notify" label="有新动态时通知我" description="通知会出现在消息页。" />
              <Checkbox name="sample-locked" label="这一项不能改" disabled />
            </div>
          </div>
        </div>
      </Specimen>
    </SectionFrame>
  )
}
