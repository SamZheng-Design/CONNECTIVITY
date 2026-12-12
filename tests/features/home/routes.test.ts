/**
 * 首页的网址测试：从应用入口发真实的请求。登录之后的样子用真实的登录流程和本机 D1 来走。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getHome } from '../../../src/features/home/service'
import app from '../../../src/index'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { countOccurrences } from '../../support/render'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'

let testDatabase: TestDatabase
let env: TestEnv

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

async function anonymousHome(): Promise<string> {
  const response = await app.request('/')
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/html')
  return response.text()
}

describe('GET / 平台首页（没登录）', () => {
  it('套在整页骨架里：页头、正文、页脚，全页只有一个大标题', async () => {
    const page = await anonymousHome()
    expect(page).toContain('<title>首页 · DeepConnect</title>')
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).toContain('data-block="layouts/SiteFooter"')
    expect(countOccurrences(page, '<h1')).toBe(1)
    expect(countOccurrences(page, '<main')).toBe(1)
    expect(page).toContain('>承载实体经济复杂协作的平台</h1>')
  })

  it('四块内容都在：介绍、项目流、协作的几步、平台入口', async () => {
    const page = await anonymousHome()
    for (const block of ['home/Intro', 'home/ProjectFeed', 'home/CollaborationSteps', 'home/EntryList']) {
      expect(page, block).toContain(`data-block="${block}"`)
    }
    for (const id of ['projects', 'how', 'entries']) {
      expect(page, id).toContain(`<section id="${id}"`)
    }
    expect(countOccurrences(page, 'data-home-step=')).toBe(4)
  })

  it('主要动作是“登录或注册”，指向登录页；页头的“登录”带着回首页的地址', async () => {
    const page = await anonymousHome()
    expect(countOccurrences(page, 'data-home-action=')).toBe(1)
    expect(page).toMatch(/<a href="\/login"[^>]*data-home-action="sign_in"/)
    expect(page).toContain('<a href="/login?next=%2F"')
    expect(page).not.toContain('data-home-acting')
  })

  it('照实说现状：平台正在分块建设；项目流是空状态，不放编出来的项目', async () => {
    const page = await anonymousHome()
    expect(page).toContain('平台正在分块建设。')
    expect(page).toContain('还没有公开的项目')
    expect(countOccurrences(page, 'data-empty-state')).toBe(1)
    expect(page).not.toContain('data-money')
    expect(page).not.toContain('data-simulated')
  })

  it('入口清单：开放的是链接，没开放的不是链接并写着“尚未开放”；数目写在说明里', async () => {
    const page = await anonymousHome()
    const view = getHome(null)
    const start = page.indexOf('data-block="home/EntryList"')
    const list = page.slice(start, page.indexOf('</ul>', start))
    expect(countOccurrences(list, 'data-home-entry=')).toBe(view.entries.length)
    for (const entry of view.entries) {
      const row = list.slice(list.indexOf(`data-home-entry="${entry.key}"`))
      const item = row.slice(0, row.indexOf('</li>'))
      expect(item, entry.key).toContain(`data-available="${entry.available ? 'true' : 'false'}"`)
      expect(item.includes('<a '), entry.key).toBe(entry.available)
      expect(item, entry.key).toContain(entry.available ? '已开放' : '尚未开放')
      if (entry.available) {
        expect(item, entry.key).toContain(`<a href="${entry.href}"`)
      } else {
        expect(item, entry.key).not.toContain(`href="${entry.href}"`)
      }
    }
    expect(page).toContain(`共 ${view.entries.length} 个入口，已开放 ${view.openCount} 个。`)
  })

  it('不提工程图：首页是给平台的访问者看的，内部工具只在页脚的开发期入口里', async () => {
    const page = await anonymousHome()
    const main = page.slice(page.indexOf('<main'), page.indexOf('</main>'))
    expect(main).not.toContain('/blueprint')
    expect(main).not.toContain('工程图')
    expect(main).not.toContain('积木')
    expect(main).not.toMatch(/B\d{2}/)
  })

  it('没带登录凭证时不访问数据库', async () => {
    // 这个请求没有传运行环境。只要有一处去读数据库，就会报错而不是返回 200。
    expect((await app.request('/')).status).toBe(200)
  })

  it('网址里多写了参数也照常打开', async () => {
    expect((await app.request('/?from=somewhere')).status).toBe(200)
  })
})

describe('GET / 平台首页（登录之后）', () => {
  it('主要动作换成“账户与身份”，并写出当前身份；页头右侧是身份菜单', async () => {
    const phone = '13500000001'
    const cookie = await signIn(env, phone)
    const page = await (await getPage(env, '/', cookie)).text()
    expect(countOccurrences(page, 'data-home-action=')).toBe(1)
    expect(page).toMatch(/<a href="\/me\/account"[^>]*data-home-action="account"/)
    expect(page).not.toContain('data-home-action="sign_in"')
    const acting = page.slice(page.indexOf('data-home-acting'), page.indexOf('data-home-action'))
    expect(acting).toContain(`用户${phone.slice(-4)}`)
    expect(acting).toContain('个人')
    expect(page).toContain('data-block="layouts/IdentityMenu"')
    expect(page).toContain('<input type="hidden" name="next" value="/"/>')
  })

  it('切换到企业身份之后，首页上写的当前身份跟着变；在首页切换之后回到首页', async () => {
    const cookie = await signIn(env, '13500000002')
    await postForm(env, '/me/account/companies', { name: '首页测试企业' }, cookie)
    const account = await (await getPage(env, '/me/account', cookie)).text()
    const companyId = /data-identity="([^"]+)" data-identity-current="false"/.exec(account)?.[1] ?? ''
    const switched = await postForm(env, '/identity', { subject: companyId, next: '/' }, cookie)
    expect(switched.status).toBe(303)
    expect(switched.headers.get('location')).toBe('/')

    const page = await (await getPage(env, '/', cookie)).text()
    const acting = page.slice(page.indexOf('data-home-acting'), page.indexOf('data-home-action'))
    expect(acting).toContain('首页测试企业')
    expect(acting).toContain('企业')
  })

  it('退出之后回到没登录的样子', async () => {
    const cookie = await signIn(env, '13500000003')
    await postForm(env, '/logout', {}, cookie)
    const page = await (await getPage(env, '/', cookie)).text()
    expect(page).toContain('data-home-action="sign_in"')
    expect(page).not.toContain('data-block="layouts/IdentityMenu"')
  })
})
