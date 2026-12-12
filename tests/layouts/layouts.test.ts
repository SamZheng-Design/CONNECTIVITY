import { describe, expect, it } from 'vitest'
import { staticAssetUrl } from '../../src/layouts/assets'
import { DEBUG_SCRIPT, Document } from '../../src/layouts/Document'
import { ErrorPage } from '../../src/layouts/ErrorPage'
import { countOccurrences, render } from '../support/render'

describe('staticAssetUrl', () => {
  it('指向 /static/ 下，并带上构建编号', () => {
    expect(staticAssetUrl('app.css')).toBe('/static/app.css?v=test')
    expect(staticAssetUrl('islands/blueprint/flow-highlight.js')).toBe(
      '/static/islands/blueprint/flow-highlight.js?v=test'
    )
  })
})

describe('Document', () => {
  it('输出完整的 HTML 文档：文档类型、语言、标题、样式', async () => {
    const page = await render(Document({ title: '工程图', children: '正文内容' }))
    expect(page.startsWith('<!doctype html><html lang="zh-CN">')).toBe(true)
    expect(page).toContain('<title>工程图 · DeepConnect</title>')
    expect(page).toContain('<meta name="viewport" content="width=device-width, initial-scale=1.0"/>')
    expect(page).toContain('<link rel="stylesheet" href="/static/app.css?v=test"/>')
    expect(page).toContain('正文内容')
  })

  it('每个页面都带调试开关，而且只带一份', async () => {
    const plain = await render(Document({ title: '无脚本' }))
    expect(DEBUG_SCRIPT).toBe('islands/layouts/debug.js')
    expect(countOccurrences(plain, '<script')).toBe(1)
    expect(plain).toContain('<script type="module" src="/static/islands/layouts/debug.js?v=test"></script>')
  })

  it('页面自己的交互块按模块方式加载，排在调试开关前面', async () => {
    const withScript = await render(Document({ title: '有脚本', scripts: ['islands/a/b.js'] }))
    expect(countOccurrences(withScript, '<script')).toBe(2)
    expect(withScript).toContain('<script type="module" src="/static/islands/a/b.js?v=test"></script>')
    expect(withScript.indexOf('islands/a/b.js')).toBeLessThan(withScript.indexOf('islands/layouts/debug.js'))
  })

  it('标题里的特殊字符会被转义', async () => {
    const page = await render(Document({ title: '<script>alert(1)</script>' }))
    expect(page).not.toContain('<title><script>')
    expect(page).toContain('&lt;script&gt;')
  })
})

describe('ErrorPage', () => {
  it('显示状态码、说明、下一步、请求编号，并给出回首页的链接', async () => {
    const page = await render(
      ErrorPage({
        status: 404,
        message: '没有找到这个地址。',
        nextStep: '请检查网址。',
        requestId: 'request-9'
      })
    )
    expect(page).toContain('<title>404 · DeepConnect</title>')
    expect(page).toContain('没有找到这个地址。')
    expect(page).toContain('请检查网址。')
    expect(page).toContain('request-9')
    expect(page).toContain('<a href="/"')
    expect(page).toContain('>回到首页</a>')
    expect(page).toContain('data-block="layouts/ErrorPage"')
  })
})
