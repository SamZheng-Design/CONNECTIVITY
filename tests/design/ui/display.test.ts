/**
 * 展示类组件的测试：图形标记、状态标签、标签、“示意”、金额、关键数字、进度条、键值列表、卡片。
 */
import { describe, expect, it } from 'vitest'
import { Card } from '../../../src/design/ui/Card'
import { DescriptionList } from '../../../src/design/ui/DescriptionList'
import { Mark } from '../../../src/design/ui/Mark'
import type { MarkShape } from '../../../src/design/ui/Mark'
import { Money } from '../../../src/design/ui/Money'
import { ProgressBar, progressPercent } from '../../../src/design/ui/ProgressBar'
import { SimulatedRegion, SimulatedTag } from '../../../src/design/ui/Simulated'
import { Stat, StatGroup } from '../../../src/design/ui/Stat'
import { StatusTag } from '../../../src/design/ui/StatusTag'
import { Tag } from '../../../src/design/ui/Tag'
import { countOccurrences, render } from '../../support/render'

const SHAPES: MarkShape[] = ['solid', 'half', 'hollow', 'faint', 'cross']

describe('Mark', () => {
  it('五种形状的画法两两不同：区分靠形状，不靠颜色', async () => {
    const drawings = await Promise.all(
      SHAPES.map(async (shape) => (await render(Mark({ shape }))).replace(`data-mark="${shape}"`, ''))
    )
    expect(new Set(drawings).size).toBe(SHAPES.length)
  })

  it('图形本身对读屏软件隐藏；给了说明才读出说明', async () => {
    const plain = await render(Mark({ shape: 'solid' }))
    expect(plain).toContain('aria-hidden="true"')
    expect(plain).not.toContain('sr-only')

    const labeled = await render(Mark({ shape: 'cross', label: '出错了' }))
    expect(labeled).toContain('<span class="sr-only">出错了</span>')
  })

  it('半实心里有半格填充，划线里有一条斜线', async () => {
    expect(await render(Mark({ shape: 'half' }))).toContain('w-1/2 bg-ink')
    expect(await render(Mark({ shape: 'cross' }))).toContain('rotate-45')
    expect(await render(Mark({ shape: 'hollow' }))).not.toContain('rotate-45')
  })
})

describe('StatusTag', () => {
  it('图形标记加文字；默认不加边框，framed 才加', async () => {
    const plain = await render(StatusTag({ shape: 'half', children: '确认中' }))
    expect(plain).toContain('data-status="half"')
    expect(plain).toContain('data-mark="half"')
    expect(plain).toContain('<span>确认中</span>')
    expect(plain).not.toContain('border-line-strong')

    expect(await render(StatusTag({ shape: 'solid', framed: true, children: '已签署' }))).toContain(
      'border border-line-strong'
    )
  })
})

describe('Tag', () => {
  it('三种外观：描边（默认）、实心、浅底', async () => {
    expect(await render(Tag({ children: '固定报酬' }))).toContain('data-tag="outline"')
    expect(await render(Tag({ variant: 'solid', children: '发起方' }))).toContain('bg-ink text-inverse')
    expect(await render(Tag({ variant: 'soft', children: '资金' }))).toContain('bg-sunken')
  })
})

describe('“示意”', () => {
  it('标签写着“示意”，用斜纹；给了原因就放进鼠标停留的提示', async () => {
    const plain = await render(SimulatedTag({}))
    expect(plain).toContain('>示意</span>')
    expect(plain).toContain('hatch')
    expect(plain).not.toContain('title=')

    expect(await render(SimulatedTag({ reason: '没有真实资金流动。' }))).toContain(
      'title="没有真实资金流动。"'
    )
  })

  it('区域顶上有“示意”标签和说明，下面是内容', async () => {
    const page = await render(SimulatedRegion({ note: '验证码不会真的发出。', children: '000000' }))
    expect(page).toContain('data-simulated="region"')
    expect(page).toContain('data-simulated="tag"')
    expect(page).toContain('验证码不会真的发出。')
    expect(page).toContain('000000')
  })
})

describe('Money', () => {
  it('把金额拆成符号、整数、小数三段输出，并记下原始的分', async () => {
    const page = await render(Money({ cents: 1234567 }))
    expect(page).toContain('data-money="1234567"')
    expect(page).toContain('>¥</span><span>12,345</span>')
    expect(page).toContain('>.67</span>')
    expect(page).toContain('font-mono')
    expect(page).toContain('tabular-nums')
    expect(page).not.toContain('title=')
  })

  it('紧凑写法显示单位，完整金额放在鼠标停留的提示里', async () => {
    const page = await render(Money({ cents: 500_000_000, compact: true }))
    expect(page).toContain('<span>500</span>')
    expect(page).toContain('>万</span>')
    expect(page).toContain('title="¥5,000,000.00"')
    expect(page).not.toContain('>.')
  })

  it('负数带负号；要求带号时正数带加号', async () => {
    expect(await render(Money({ cents: -50 }))).toContain('<span>-</span>')
    expect(await render(Money({ cents: 50, signed: true }))).toContain('<span>+</span>')
    expect(await render(Money({ cents: 50, signed: true, compact: true }))).toContain('title="+¥0.50"')
  })

  it('四种字号；次要的金额整体用浅一级的墨色', async () => {
    expect(await render(Money({ cents: 1, size: 'sm' }))).toContain('text-xs')
    expect(await render(Money({ cents: 1, size: 'lg' }))).toContain('text-xl')
    expect(await render(Money({ cents: 1, size: 'xl' }))).toContain('text-[2rem]')

    const muted = await render(Money({ cents: 1234567, muted: true }))
    expect(muted).toContain('text-ink-mute')
    expect(muted).not.toContain('text-ink-soft')
  })

  it('金额不是整数“分”时报错，不显示一个可能不对的数', () => {
    expect(() => Money({ cents: 12.5 })).toThrow(RangeError)
  })
})

describe('Stat', () => {
  it('名称、数字、补充说明各一行；没有补充时不输出那一行', async () => {
    const full = await render(Stat({ label: '已确认', value: '3 / 5', note: '按角色计' }))
    expect(full).toContain('>已确认</dt>')
    expect(full).toContain('>3 / 5</dd>')
    expect(full).toContain('>按角色计</dd>')
    expect(countOccurrences(full, '<dd')).toBe(2)

    expect(countOccurrences(await render(Stat({ label: '角色', value: '5' })), '<dd')).toBe(1)
  })

  it('一组数字有一个读给读屏软件的名称', async () => {
    const page = await render(StatGroup({ label: '项目概要', children: Stat({ label: '角色', value: '5' }) }))
    expect(page).toContain('<dl')
    expect(page).toContain('aria-label="项目概要"')
  })
})

describe('progressPercent', () => {
  it('按比例取整', () => {
    expect(progressPercent(3, 5)).toBe(60)
    expect(progressPercent(1, 3)).toBe(33)
    expect(progressPercent(2, 3)).toBe(67)
  })

  it('限制在 0 到 100 之间', () => {
    expect(progressPercent(0, 5)).toBe(0)
    expect(progressPercent(5, 5)).toBe(100)
    expect(progressPercent(7, 5)).toBe(100)
    expect(progressPercent(-1, 5)).toBe(0)
  })

  it('总量不是正数、或数值不可靠时算作 0', () => {
    expect(progressPercent(1, 0)).toBe(0)
    expect(progressPercent(1, -5)).toBe(0)
    expect(progressPercent(1, Number.NaN)).toBe(0)
    expect(progressPercent(Number.NaN, 5)).toBe(0)
    expect(progressPercent(Number.POSITIVE_INFINITY, 5)).toBe(0)
  })
})

describe('ProgressBar', () => {
  it('条的宽度、读屏软件读到的数值、右侧的文字三者一致', async () => {
    const page = await render(ProgressBar({ label: '成局进度', value: 3, max: 5 }))
    expect(page).toContain('style="width: 60%"')
    expect(page).toContain('aria-valuenow="60"')
    expect(page).toContain('>60%</span>')
    expect(page).toContain('role="progressbar"')
    expect(page).toContain('aria-label="成局进度"')
  })

  it('右侧的文字可以换成更具体的说法', async () => {
    const page = await render(ProgressBar({ label: '成局进度', value: 3, max: 5, figure: '3 / 5 个角色' }))
    expect(page).toContain('>3 / 5 个角色</span>')
    expect(page).not.toContain('>60%</span>')
  })
})

describe('DescriptionList', () => {
  const items = [
    { label: '收益形式', value: '收入分成' },
    { label: '结算周期', value: '按月' }
  ]

  it('默认每项一行', async () => {
    const page = await render(DescriptionList({ items }))
    expect(page).toContain('data-description-list="rows"')
    expect(countOccurrences(page, '<dt')).toBe(2)
    expect(page).toContain('>收入分成</dd>')
  })

  it('inline 时各项横向排开', async () => {
    const page = await render(DescriptionList({ items, layout: 'inline' }))
    expect(page).toContain('data-description-list="inline"')
    expect(countOccurrences(page, '<dd')).toBe(2)
  })
})

describe('Card', () => {
  it('只有内容时不输出标题栏和底栏', async () => {
    const page = await render(Card({ children: '内容' }))
    expect(page).toContain('内容')
    expect(page).not.toContain('<h3')
    expect(page).not.toContain('border-t border-line')
  })

  it('标题、右上角的补充、底栏各自可有可无', async () => {
    const titled = await render(Card({ title: '行动面板', children: '内容' }))
    expect(titled).toContain('>行动面板</h3>')

    const withAside = await render(Card({ aside: '3 项', children: '内容' }))
    expect(withAside).toContain('3 项')

    const withFooter = await render(Card({ title: '表单', footer: '底栏', children: '内容' }))
    expect(withFooter).toContain('底栏')
    expect(withFooter).toContain('border-t border-line')
  })
})
