/**
 * 全站导航条目的测试。
 *
 * 导航里列着还没建成的入口。这里把“入口开没开”和两件事绑在一起，防止它们走样：
 *   1. 还没开工的积木，不许有开放的入口。
 *   2. 开放的入口必须真的能打开；没开放的入口，页面上不能出现指向它的链接。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REGISTRY } from '../../src/features/blueprint/registry'
import app from '../../src/index'
import { createMigratedDatabase } from '../support/database'
import type { TestDatabase } from '../support/database'
import {
  DEVELOPMENT_ENTRIES,
  LOGIN_ENTRY,
  SITE_NAVIGATION,
  UNAVAILABLE_TEXT,
  VERIFY_ENTRY
} from '../../src/layouts/navigation'

const ALL_ENTRIES = [...SITE_NAVIGATION, LOGIN_ENTRY, VERIFY_ENTRY]

/** 生意库等页面要读数据库。给一个执行过迁移的空库：表都在，页面显示空状态。 */
let testDatabase: TestDatabase
let env: { DB: D1Database }

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('导航条目', () => {
  it('主导航的名称和顺序与 PRE-SETTING 第 3.2 节一致', () => {
    expect(SITE_NAVIGATION.map((entry) => entry.label)).toEqual([
      '项目',
      '生意库',
      'Marketplace',
      'Track record',
      '广场',
      '关于'
    ])
  })

  it('标识和网址都不重复', () => {
    const keys = ALL_ENTRIES.map((entry) => entry.key)
    const hrefs = ALL_ENTRIES.map((entry) => entry.href)
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  it('每个入口登记的积木都存在', () => {
    const brickIds = REGISTRY.bricks.map((brick) => brick.id)
    expect(ALL_ENTRIES.filter((entry) => !brickIds.includes(entry.brick)).map((entry) => entry.key)).toEqual(
      []
    )
  })

  it('“尚未开放”的说法不是空的', () => {
    expect(UNAVAILABLE_TEXT.length).toBeGreaterThan(0)
  })
})

describe('入口开没开，与积木和真实页面一致', () => {
  // 和后台栏目是同一条规矩（docs/WORKFLOW.md DR-045）。
  // 原来写的是「开放 ⟺ 积木已完成」，它要求把已经能用的页面标成「尚未开放」；
  // 标签说的是「能不能用」，不是「那块积木做完没有」。
  it('还没开工的积木，不许有开放的入口', () => {
    const premature = ALL_ENTRIES.filter((entry) => {
      const brick = REGISTRY.bricks.find((candidate) => candidate.id === entry.brick)
      return entry.available && brick?.status === 'planned'
    }).map((entry) => `${entry.key}: 入口已开放，积木 ${entry.brick} 却还没开工`)
    expect(premature).toEqual([])
  })

  it('开放的入口都能打开', async () => {
    const broken: string[] = []
    for (const entry of ALL_ENTRIES.filter((candidate) => candidate.available)) {
      const response = await app.request(entry.href, {}, env)
      // 认证页需要登录：没登录时被带去登录（302），也算能打开。
      if (response.status !== 200 && response.status !== 302) {
        broken.push(`${entry.href} → ${response.status}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('没开放的入口，陈列页上没有任何指向它的链接', async () => {
    const page = await (await app.request('/showcase', {}, env)).text()
    const linked = [...page.matchAll(/<a [^>]*href="([^"#?]*)/g)].map((match) => match[1] ?? '')
    // 根网址例外：标志指向首页，首页本身已经能打开。没开放的是导航里“项目”这一栏（项目流在 B05 建成）。
    const leaked = ALL_ENTRIES.filter((entry) => !entry.available && entry.href !== '/')
      .filter((entry) => linked.includes(entry.href))
      .map((entry) => entry.href)
    expect(leaked).toEqual([])
  })

  it('开发期入口都能打开', async () => {
    for (const entry of DEVELOPMENT_ENTRIES) {
      const response = await app.request(entry.href, {}, env)
      expect(response.status, entry.href).toBe(200)
    }
  })
})
