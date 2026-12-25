/**
 * 组件陈列功能的网址测试：从应用入口发真实的请求。
 */
import { describe, expect, it } from 'vitest'
import { CATALOG, COLOR_TOKENS } from '../../../src/features/showcase/catalog'
import app from '../../../src/index'
import { LOGIN_ENTRY, SITE_NAVIGATION } from '../../../src/layouts/navigation'
import { countOccurrences } from '../../support/render'

async function getPage(path: string): Promise<string> {
  const response = await app.request(path)
  expect(response.status, path).toBe(200)
  expect(response.headers.get('content-type'), path).toContain('text/html')
  return response.text()
}

/** 各分区的功能块名字。 */
const SECTION_BLOCKS: Record<string, string> = {
  foundation: 'showcase/FoundationSection',
  buttons: 'showcase/ButtonsSection',
  status: 'showcase/StatusSection',
  figures: 'showcase/FiguresSection',
  forms: 'showcase/FormsSection',
  data: 'showcase/DataSection',
  feedback: 'showcase/FeedbackSection',
  navigation: 'showcase/NavigationSection',
  structure: 'showcase/StructureSection',
  debug: 'showcase/DebugSection'
}

describe('GET /showcase 陈列页', () => {
  it('套在整页骨架里：页头、正文、页脚，全页只有一个大标题', async () => {
    const page = await getPage('/showcase')
    expect(page).toContain('<title>组件陈列 · DeepConnect</title>')
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).toContain('data-block="layouts/SiteFooter"')
    expect(page).toContain('data-block="showcase/Intro"')
    expect(countOccurrences(page, '<h1')).toBe(1)
    expect(countOccurrences(page, '<main')).toBe(1)
  })

  it('目录里的每个分区都在页面上：有锚点、有功能块名字、目录里有指向它的链接', async () => {
    const page = await getPage('/showcase')
    expect(Object.keys(SECTION_BLOCKS).sort()).toEqual(CATALOG.map((section) => section.id).sort())
    for (const section of CATALOG) {
      expect(page, section.id).toContain(`<section id="${section.id}"`)
      expect(page, section.id).toContain(`data-block="${SECTION_BLOCKS[section.id]}"`)
      expect(page, section.id).toContain(`href="#${section.id}"`)
      expect(page, section.id).toContain(`>${section.title}</h2>`)
    }
    expect(countOccurrences(page, '<h2')).toBe(CATALOG.length)
  })

  it('每个分区登记的源文件都写在页面上', async () => {
    const page = await getPage('/showcase')
    for (const section of CATALOG) {
      for (const file of section.files) {
        expect(page, file).toContain(`>${file}</li>`)
      }
    }
  })

  it('每个颜色变量一个色块，数值留给浏览器里的交互块去填', async () => {
    const page = await getPage('/showcase')
    for (const token of COLOR_TOKENS) {
      expect(page, token.variable).toContain(`data-token-value="${token.variable}"></span>`)
      expect(page, token.variable).toContain(token.swatch)
    }
    expect(page).toContain('/static/islands/showcase/token-values.js?v=test')
  })

  it('五种状态形状、四种提示语气、两种加载状态、空状态都摆出来了', async () => {
    const page = await getPage('/showcase')
    for (const shape of ['solid', 'half', 'hollow', 'faint', 'cross']) {
      expect(page, shape).toContain(`data-status="${shape}"`)
    }
    for (const tone of ['info', 'success', 'warning', 'error']) {
      expect(page, tone).toContain(`data-notice="${tone}"`)
    }
    expect(page).toContain('data-loading="spinner"')
    expect(page).toContain('data-loading="skeleton"')
    expect(countOccurrences(page, 'data-empty-state')).toBe(2)
  })

  it('样品是编的这件事，页面上明说，并用“示意”标出', async () => {
    const page = await getPage('/showcase')
    expect(page).toContain('这一页的样品内容都是编的。')
    expect(page).toContain('不代表任何真实项目')
    expect(countOccurrences(page, 'data-simulated="tag"')).toBeGreaterThanOrEqual(3)
    expect(page).toContain('data-simulated="region"')
  })

  it('表格样品的合计行显示的是算出来的合计', async () => {
    const page = await getPage('/showcase')
    const footer = page.slice(page.indexOf('<tfoot'), page.indexOf('</tfoot>'))
    expect(footer).toContain('data-money="18326560"')
    expect(footer).toContain('data-money="6866667"')
    expect(footer).toContain('data-money="-11459893"')
  })

  it('平台导航的每个入口都列在“页面骨架”分区里，并写明是否开放', async () => {
    const page = await getPage('/showcase')
    const list = page.slice(page.indexOf('data-navigation-status'))
    const entries = [...SITE_NAVIGATION, LOGIN_ENTRY]
    for (const entry of entries) {
      expect(list, entry.href).toContain(`>${entry.href}</span>`)
    }
    const open = entries.filter((entry) => entry.available).length
    expect(countOccurrences(list.slice(0, list.indexOf('</ul>')), '已开放')).toBe(open)
    expect(countOccurrences(list.slice(0, list.indexOf('</ul>')), '尚未开放')).toBe(entries.length - open)
  })

  it('时间样品：每个存储格式的时间旁边，是换算成北京时间的写法', async () => {
    const page = await getPage('/showcase')
    const start = page.indexOf('data-time-samples')
    const list = page.slice(start, page.indexOf('</ul>', start))
    expect(countOccurrences(list, '<li')).toBe(2)
    expect(list).toContain('存储 · 2026-12-12T13:30:00.000Z')
    expect(list).toContain('>2026-12-12 21:30</span>')
    // 换算后跨到第二天，同时跨年。
    expect(list).toContain('存储 · 2026-12-31T16:05:00.000Z')
    expect(list).toContain('>2027-01-01 00:05</span>')
  })

  it('身份菜单样品：展开着摆在版面里，整块不可操作，也不归“点外面收起”的脚本管', async () => {
    const page = await getPage('/showcase')
    const start = page.indexOf('data-identity-menu-sample')
    expect(start).toBeGreaterThan(-1)
    const wrapper = page.slice(start, page.indexOf('>', start))
    expect(wrapper).toContain('inert')
    const sample = page.slice(start, page.indexOf('</details>', start))
    expect(sample).toContain('data-block="layouts/IdentityMenu"')
    expect(sample.slice(0, sample.indexOf('<summary'))).toContain('open')
    expect(sample).not.toContain('data-menu')
    expect(countOccurrences(sample, 'data-identity-option=')).toBe(3)
    expect(sample).toContain('样品用户')
    expect(sample).toContain('样品企业甲')
    expect(sample).toContain('样品企业乙')
    expect(sample).toContain('138****0000')
  })

  it('没登录时打开陈列页：页头右侧是“登录”并带着回来的地址；全页只有样品那一个身份菜单', async () => {
    const page = await getPage('/showcase?tab=contracts')
    expect(page).toContain(`<a href="${LOGIN_ENTRY.href}?next=%2Fshowcase%3Ftab%3Dcontracts"`)
    expect(countOccurrences(page, 'data-block="layouts/IdentityMenu"')).toBe(1)
    expect(page).not.toContain('islands/layouts/menu.js')
  })

  it('不可用的链接样品不输出链接：写着“尚未开放”，没有指向它的地址', async () => {
    const page = await getPage('/showcase')
    expect(page).toContain('还没建成的页面（尚未开放）')
    expect(page).not.toContain('href="/showcase/not-built"')
  })

  it('调试开关的入口在页面上，脚本也加载了', async () => {
    const page = await getPage('/showcase')
    expect(page).toContain('href="/showcase?debug=1#debug"')
    expect(page).toContain('href="/showcase?debug=0#debug"')
    expect(page).toContain('/static/islands/layouts/debug.js?v=test')
  })
})

describe('GET /showcase?tab=… 页签样品', () => {
  it('默认停在第一项', async () => {
    const page = await getPage('/showcase')
    expect(page).toMatch(/href="\/showcase\?tab=overview#navigation"[^>]*aria-current="page"/)
    expect(page).toContain('当前选中：<span class="text-ink">概览</span>')
  })

  it('网址里写了哪一项，就停在哪一项，而且只有它是当前项', async () => {
    const page = await getPage('/showcase?tab=contracts')
    expect(page).toMatch(/href="\/showcase\?tab=contracts#navigation"[^>]*aria-current="page"/)
    expect(page).not.toMatch(/href="\/showcase\?tab=overview#navigation"[^>]*aria-current="page"/)
    expect(page).toContain('当前选中：<span class="text-ink">合约</span>')
  })

  it('分组的页签也摆出来了：三个组名各一次；全页仍然只有一个当前页签', async () => {
    const page = await getPage('/showcase')
    expect(page).toContain('data-specimen="分组的页签"')
    for (const group of ['商业', '利益', '清结算']) {
      expect(countOccurrences(page, `data-tab-group="${group}"`), group).toBe(1)
    }
    const navigation = page.slice(page.indexOf('data-block="showcase/NavigationSection"'))
    const tabs = navigation.slice(0, navigation.indexOf('data-specimen="面包屑"'))
    expect(countOccurrences(tabs, 'aria-current="page"')).toBe(1)
  })

  it('不认识的值：不报错，按第一项处理', async () => {
    const page = await getPage('/showcase?tab=%3Cscript%3E')
    expect(page).toContain('当前选中：<span class="text-ink">概览</span>')
    expect(page).not.toContain('<script>')
  })
})

describe('陈列页下面不存在的地址', () => {
  it('返回 404 的错误页', async () => {
    const response = await app.request('/showcase/no-such-page')
    expect(response.status).toBe(404)
    expect(await response.text()).toContain('data-block="layouts/ErrorPage"')
  })
})
