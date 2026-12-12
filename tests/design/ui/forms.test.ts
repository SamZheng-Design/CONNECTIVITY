/**
 * 表单组件的测试：表单项外框、单行输入、多行输入、下拉选择、勾选框、单选组。
 */
import { describe, expect, it } from 'vitest'
import { Checkbox, RadioGroup } from '../../../src/design/ui/Choice'
import { controlClass, controlId, describedBy, FieldFrame, FieldMessages } from '../../../src/design/ui/Field'
import { Select } from '../../../src/design/ui/Select'
import { Textarea } from '../../../src/design/ui/Textarea'
import { TextInput } from '../../../src/design/ui/TextInput'
import { countOccurrences, render } from '../../support/render'

describe('controlId 与 describedBy', () => {
  it('不指定 id 时按字段名生成；指定了就用指定的', () => {
    expect(controlId('phone')).toBe('field-phone')
    expect(controlId('phone', 'login-phone')).toBe('login-phone')
  })

  it('出错提示排在说明前面；两样都没有时不关联任何东西', () => {
    expect(describedBy('field-a', { hint: '说明', error: '出错' })).toBe('field-a-error field-a-hint')
    expect(describedBy('field-a', { hint: '说明' })).toBe('field-a-hint')
    expect(describedBy('field-a', { error: '出错' })).toBe('field-a-error')
    expect(describedBy('field-a', {})).toBeUndefined()
  })
})

describe('controlClass', () => {
  it('正常、出错、不可用三种外观各不相同', () => {
    const normal = controlClass()
    const invalid = controlClass({ invalid: true })
    const disabled = controlClass({ disabled: true })
    expect(new Set([normal, invalid, disabled]).size).toBe(3)
    expect(normal).toContain('border-line-strong')
    expect(invalid).toContain('border-ink ring-1 ring-ink')
    expect(disabled).toContain('cursor-not-allowed')
  })

  it('不可用优先于出错：禁用的控件不显示成出错', () => {
    expect(controlClass({ invalid: true, disabled: true })).not.toContain('ring-ink')
  })

  it('只读的控件底色凹陷、文字仍是正文的墨色，与可编辑、不可用都不同', () => {
    const readonly = controlClass({ readonly: true }).split(' ')
    expect(readonly).toContain('bg-sunken')
    expect(readonly).toContain('text-ink')
    expect(readonly).not.toContain('bg-surface')
    expect(readonly).not.toContain('text-ink-faint')
    expect(
      new Set([controlClass({ readonly: true }), controlClass(), controlClass({ disabled: true })]).size
    ).toBe(3)
  })

  it('每种状态只有一种底色和一种文字墨色，不会两个互相打架', () => {
    for (const state of [{}, { invalid: true }, { disabled: true }, { readonly: true }]) {
      const classes = controlClass(state).split(' ')
      expect(classes.filter((name) => name.startsWith('bg-')).length, JSON.stringify(state)).toBe(1)
      expect(classes.filter((name) => /^text-ink(-|$)/.test(name)).length, JSON.stringify(state)).toBe(1)
    }
  })
})

describe('FieldFrame 与 FieldMessages', () => {
  it('名称标签指向控件；必填时在名称旁边写明', async () => {
    const page = await render(
      FieldFrame({ id: 'field-a', label: '手机号', required: true, children: '控件' })
    )
    expect(page).toContain('<label for="field-a"')
    expect(page).toContain('>手机号</span>')
    expect(page).toContain('>必填</span>')
    expect(page).toContain('data-field="valid"')
  })

  it('不是必填时不写“必填”', async () => {
    expect(await render(FieldFrame({ id: 'field-a', label: '备注' }))).not.toContain('必填')
  })

  it('出错提示带划线方块，id 与控件关联用的一致', async () => {
    const page = await render(
      FieldFrame({ id: 'field-a', label: '比例', error: '不能超过 100%。', hint: '填数字' })
    )
    expect(page).toContain('data-field="invalid"')
    expect(page).toContain('id="field-a-error"')
    expect(page).toContain('data-mark="cross"')
    expect(page).toContain('不能超过 100%。')
    expect(page).toContain('id="field-a-hint"')
  })

  it('说明和出错提示都没有时不输出任何东西', async () => {
    expect(await render(FieldMessages({ id: 'field-a' }))).toBe('')
  })
})

describe('TextInput', () => {
  it('输出名称、字段名、默认的文本类型', async () => {
    const page = await render(TextInput({ name: 'title', label: '项目名称', value: '示例' }))
    expect(page).toContain('<label for="field-title"')
    expect(page).toContain('id="field-title"')
    expect(page).toContain('name="title"')
    expect(page).toContain('type="text"')
    expect(page).toContain('value="示例"')
    expect(page).not.toContain('aria-invalid')
    expect(page).not.toContain('aria-describedby')
  })

  it('类型、键盘、自动填充、长度上限、占位文字按传入的输出', async () => {
    const page = await render(
      TextInput({
        name: 'phone',
        label: '手机号',
        type: 'tel',
        inputmode: 'tel',
        autocomplete: 'tel',
        maxlength: 11,
        placeholder: '11 位手机号'
      })
    )
    expect(page).toContain('type="tel"')
    expect(page).toContain('inputmode="tel"')
    expect(page).toContain('autocomplete="tel"')
    expect(page).toContain('maxlength="11"')
    expect(page).toContain('placeholder="11 位手机号"')
  })

  it('出错时标记为无效，并关联出错提示和说明', async () => {
    const page = await render(
      TextInput({ name: 'ratio', label: '比例', error: '太大了。', hint: '0 到 100' })
    )
    expect(page).toContain('aria-invalid="true"')
    expect(page).toContain('aria-describedby="field-ratio-error field-ratio-hint"')
    expect(page).toContain('ring-ink')
  })

  it('必填、不可用、只读各自输出对应的属性', async () => {
    expect(await render(TextInput({ name: 'a', label: 'A', required: true }))).toContain('required=""')
    expect(await render(TextInput({ name: 'a', label: 'A', disabled: true }))).toContain('disabled=""')
    const readonly = await render(TextInput({ name: 'a', label: 'A', readonly: true }))
    expect(readonly).toContain('readonly=""')
    expect(readonly).toContain('bg-sunken')
  })

  it('前后的固定文字各自可有可无', async () => {
    const both = await render(TextInput({ name: 'amount', label: '金额', prefix: '¥', suffix: '万元' }))
    expect(both).toContain('>¥</span>')
    expect(both).toContain('>万元</span>')

    const suffixOnly = await render(TextInput({ name: 'ratio', label: '比例', suffix: '%' }))
    expect(suffixOnly).toContain('>%</span>')
    expect(suffixOnly).not.toContain('border-r-0')

    const prefixOnly = await render(TextInput({ name: 'amount', label: '金额', prefix: '¥' }))
    expect(prefixOnly).not.toContain('border-l-0')
  })

  it('同一页有同名字段时可以指定 id；data-* 透传到输入框上', async () => {
    const page = await render(
      TextInput({ name: 'phone', id: 'login-phone', label: '手机号', 'data-role': 'x' })
    )
    expect(page).toContain('<label for="login-phone"')
    expect(page).toContain('id="login-phone"')
    expect(page).toContain('data-role="x"')
  })

  it('值里的特殊字符会被转义', async () => {
    const page = await render(TextInput({ name: 'a', label: 'A', value: '"><script>' }))
    expect(page).toContain('value="&quot;&gt;&lt;script&gt;"')
    expect(page).not.toContain('<script>')
  })
})

describe('Textarea', () => {
  it('默认四行；值写在标签之间并转义', async () => {
    const page = await render(Textarea({ name: 'background', label: '项目背景', value: '<b>加粗</b>' }))
    expect(page).toContain('<textarea id="field-background" name="background" rows="4"')
    expect(page).toContain('&lt;b&gt;加粗&lt;/b&gt;</textarea>')
  })

  it('没有值时内容为空；行数、占位、上限、必填、只读、不可用按传入的输出', async () => {
    const page = await render(
      Textarea({
        name: 'note',
        label: '备注',
        rows: 8,
        placeholder: '写点什么',
        maxlength: 500,
        required: true,
        readonly: true,
        disabled: true
      })
    )
    expect(page).toContain('rows="8"')
    expect(page).toContain('placeholder="写点什么"')
    expect(page).toContain('maxlength="500"')
    expect(page).toContain('required=""')
    expect(page).toContain('readonly=""')
    expect(page).toContain('disabled=""')
    expect(page).toContain('></textarea>')
  })

  it('出错时标记为无效并关联提示；可以指定 id', async () => {
    const page = await render(Textarea({ name: 'note', id: 'post-note', label: '备注', error: '太长了。' }))
    expect(page).toContain('aria-invalid="true"')
    expect(page).toContain('aria-describedby="post-note-error"')
  })
})

describe('Select', () => {
  const options = [
    { value: 'fixed', label: '固定报酬' },
    { value: 'share', label: '收入分成', disabled: true }
  ]

  it('列出全部选项；不可选的选项带 disabled', async () => {
    const page = await render(Select({ name: 'form', label: '收益形式', options }))
    expect(countOccurrences(page, '<option')).toBe(2)
    expect(page).toContain('<option value="fixed">固定报酬</option>')
    expect(page).toContain('<option value="share" disabled="">收入分成</option>')
    expect(page).not.toContain('selected')
  })

  it('有占位文字且还没选时，占位那一项被选中，并且它本身不能选', async () => {
    const page = await render(Select({ name: 'form', label: '收益形式', options, placeholder: '请选择' }))
    expect(page).toContain('<option value="" disabled="" selected="">请选择</option>')
  })

  it('值是空字符串也算还没选', async () => {
    const page = await render(
      Select({ name: 'form', label: '收益形式', options, placeholder: '请选择', value: '' })
    )
    expect(page).toContain('<option value="" disabled="" selected="">请选择</option>')
  })

  it('已经选了值时，选中的是那个值，不是占位', async () => {
    const page = await render(
      Select({ name: 'form', label: '收益形式', options, placeholder: '请选择', value: 'fixed' })
    )
    expect(page).toContain('<option value="fixed" selected="">固定报酬</option>')
    expect(page).toContain('<option value="" disabled="">请选择</option>')
    expect(countOccurrences(page, 'selected=""')).toBe(1)
  })

  it('出错、必填、不可用、指定 id、透传属性', async () => {
    const page = await render(
      Select({
        name: 'form',
        id: 'role-form',
        label: '收益形式',
        options,
        error: '请选择一种。',
        required: true,
        disabled: true,
        'data-role': 'x'
      })
    )
    expect(page).toContain('id="role-form"')
    expect(page).toContain('aria-invalid="true"')
    expect(page).toContain('aria-describedby="role-form-error"')
    expect(page).toContain('required=""')
    expect(page).toContain('data-role="x"')
    expect(page).toContain('cursor-not-allowed')
  })
})

describe('Checkbox', () => {
  it('默认没勾、提交的值是 on；文字和输入框在同一个 label 里，点文字也能勾', async () => {
    const page = await render(Checkbox({ name: 'agree', label: '我已阅读并同意' }))
    expect(page).toMatch(/^<label[^>]*><input type="checkbox" name="agree" value="on"/)
    expect(page).toContain('>我已阅读并同意</span>')
    expect(page).not.toContain('checked')
  })

  it('勾上、必填、不可用、自定义值、补充说明', async () => {
    const page = await render(
      Checkbox({
        name: 'notify',
        label: '通知我',
        value: 'yes',
        checked: true,
        required: true,
        disabled: true,
        description: '出现在消息页。'
      })
    )
    expect(page).toContain('value="yes"')
    expect(page).toContain('checked=""')
    expect(page).toContain('required=""')
    expect(page).toContain('disabled=""')
    expect(page).toContain('出现在消息页。')
    expect(page).toContain('cursor-not-allowed')
    expect(page).toContain('text-ink-faint')
  })
})

describe('RadioGroup', () => {
  const options = [
    { value: 'month', label: '按月' },
    { value: 'quarter', label: '按季', description: '每三个月一次。' },
    { value: 'year', label: '按年', disabled: true }
  ]

  it('一组共用一个字段名，用 fieldset 和 legend 给出组名', async () => {
    const page = await render(RadioGroup({ name: 'cycle', label: '结算周期', options }))
    expect(page).toContain('<fieldset')
    expect(page).toContain('<legend')
    expect(page).toContain('>结算周期</span>')
    expect(countOccurrences(page, 'type="radio" name="cycle"')).toBe(3)
    expect(page).not.toContain('checked')
    expect(page).toContain('每三个月一次。')
  })

  it('只有当前值那一项被选中；不可选的一项带 disabled', async () => {
    const page = await render(RadioGroup({ name: 'cycle', label: '结算周期', options, value: 'quarter' }))
    expect(page).toContain('value="quarter" checked=""')
    expect(countOccurrences(page, 'checked=""')).toBe(1)
    expect(page).toContain('value="year" disabled=""')
  })

  it('默认竖排，inline 时横排', async () => {
    expect(await render(RadioGroup({ name: 'cycle', label: '结算周期', options }))).toContain('space-y-2.5')
    expect(
      await render(RadioGroup({ name: 'cycle', label: '结算周期', options, layout: 'inline' }))
    ).toContain('flex flex-wrap gap-x-6')
  })

  it('必填时写明并加到每一项上；出错和说明与这一组关联', async () => {
    const page = await render(
      RadioGroup({
        name: 'cycle',
        label: '结算周期',
        options,
        required: true,
        error: '请选一项。',
        hint: '可改'
      })
    )
    expect(page).toContain('>必填</span>')
    expect(countOccurrences(page, 'required=""')).toBe(3)
    expect(page).toContain('data-field="invalid"')
    expect(page).toContain('aria-describedby="field-cycle-error field-cycle-hint"')
    expect(page).toContain('id="field-cycle-error"')
  })
})
