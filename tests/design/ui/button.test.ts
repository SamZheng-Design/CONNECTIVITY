import { describe, expect, it } from 'vitest'
import { Button, buttonClass, ButtonLink } from '../../../src/design/ui/Button'
import { render } from '../../support/render'

describe('buttonClass', () => {
  it('默认是次要按钮、中号', () => {
    const classes = buttonClass()
    expect(classes).toContain('border-ink text-ink hover:bg-ink')
    expect(classes).toContain('h-10 px-5 text-sm')
    expect(classes).not.toContain('w-full')
  })

  it('三种轻重各有外观，小号更矮，可以撑满宽度', () => {
    expect(buttonClass({ variant: 'primary' })).toContain('bg-ink text-inverse')
    expect(buttonClass({ variant: 'quiet' })).toContain('border-transparent text-ink-soft')
    expect(buttonClass({ size: 'sm' })).toContain('h-8 px-3 text-xs')
    expect(buttonClass({ block: true })).toContain('w-full')
  })

  it('不可用时三种轻重都变浅、鼠标显示为禁止', () => {
    for (const variant of ['primary', 'secondary', 'quiet'] as const) {
      const classes = buttonClass({ variant, disabled: true })
      expect(classes, variant).toContain('cursor-not-allowed')
      expect(classes, variant).toContain('text-ink-faint')
      expect(classes, variant).not.toContain('hover:')
    }
  })

  it('处理中的按钮保持原来的外观，由 aria-busy 让它变淡', () => {
    const classes = buttonClass({ variant: 'primary', busy: true, disabled: true })
    expect(classes).toContain('bg-ink text-inverse')
    expect(classes).not.toContain('cursor-not-allowed')
  })
})

describe('Button', () => {
  it('默认不提交表单；写了 submit 才提交，并带上字段名和值', async () => {
    expect(await render(Button({ children: '保存' }))).toContain('<button type="button"')
    const submit = await render(
      Button({ type: 'submit', name: 'action', value: 'confirm', children: '确认' })
    )
    expect(submit).toContain('type="submit"')
    expect(submit).toContain('name="action"')
    expect(submit).toContain('value="confirm"')
    expect(submit).toContain('>确认</button>')
  })

  it('不可用的按钮带 disabled', async () => {
    const page = await render(Button({ disabled: true, children: '确认' }))
    expect(page).toContain('disabled=""')
    expect(page).not.toContain('aria-busy="')
  })

  it('处理中的按钮不能再点，并告诉读屏软件它在忙', async () => {
    const page = await render(Button({ busy: true, children: '正在提交' }))
    expect(page).toContain('disabled=""')
    expect(page).toContain('aria-busy="true"')
  })

  it('data-* 和 aria-* 透传到按钮上，其余属性不透传', async () => {
    const props = { 'data-step': '2', 'aria-label': '下一步', class: 'text-red', children: '下一步' }
    const page = await render(Button(props))
    expect(page).toContain('data-step="2"')
    expect(page).toContain('aria-label="下一步"')
    expect(page).not.toContain('text-red')
  })

  it('按钮文字里的特殊字符会被转义', async () => {
    expect(await render(Button({ children: '<img src=x>' }))).toContain('&lt;img src=x&gt;')
  })
})

describe('ButtonLink', () => {
  it('是一个链接，外观与按钮相同', async () => {
    const page = await render(ButtonLink({ href: '/blueprint', variant: 'primary', children: '打开' }))
    expect(page).toContain('<a href="/blueprint"')
    expect(page).toContain('bg-ink text-inverse')
  })

  it('不可用时不输出链接：没有 href，并标明不可用', async () => {
    const page = await render(ButtonLink({ href: '/login', disabled: true, children: '登录' }))
    expect(page).not.toContain('<a ')
    expect(page).not.toContain('href=')
    expect(page).toContain('aria-disabled="true"')
    expect(page).toContain('>登录</span>')
  })

  it('data-* 透传到链接上，不可用时同样透传', async () => {
    expect(await render(ButtonLink({ href: '/a', 'data-x': '1', children: '去' }))).toContain('data-x="1"')
    expect(await render(ButtonLink({ href: '/a', disabled: true, 'data-x': '1', children: '去' }))).toContain(
      'data-x="1"'
    )
  })
})
