/**
 * 关于页的测试。
 *
 * 这一页和别的页面不一样：它不做任何事，只说明「这些事合起来是什么」。
 * 所以测试守的也不是功能，而是**那条线有没有断**：
 *
 *   一、不拦任何人，也不依赖数据库。这一页讲的是平台本身。
 *   二、那句判据必须在：「接一门新行业的生意，要不要改代码」。
 *      它是整个产品定义的收口，丢了这一页就只剩自夸。
 *   三、边界必须在：平台不做电子签、不碰钱、不做身份核验。
 *      只讲能做什么的介绍页，等于没有介绍。
 *   四、导航里的「关于」已经开放，而且真能打开。
 */
import { describe, expect, it } from 'vitest'
import { ABOUT_PATH } from '../../../src/features/about'
import { SITE_NAVIGATION } from '../../../src/layouts/navigation'
import app from '../../../src/index'
import { createMigratedDatabase } from '../../support/database'

/** 这一页不读库，但应用入口要一个 env。给一个执行过迁移的空库。 */
async function openAbout(): Promise<{ status: number; page: string }> {
  const testDatabase = await createMigratedDatabase()
  try {
    const response = await app.request(ABOUT_PATH, {}, { DB: testDatabase.database })
    return { status: response.status, page: await response.text() }
  } finally {
    await testDatabase.dispose()
  }
}

describe('关于页', () => {
  it('没登录也打得开', async () => {
    const { status, page } = await openAbout()
    expect(status).toBe(200)
    expect(page).toContain('data-block="about/About"')
  })

  it('那句判据在：接新行业要不要改代码', async () => {
    const { page } = await openAbout()
    // 这是整个产品定义的收口。丢了它，这一页就只剩自夸。
    expect(page).toContain('接一门新行业的生意，要不要改代码')
    expect(page).toContain('data-about-test')
  })

  it('说清了平台不做什么，不是只讲能做什么', async () => {
    const { page } = await openAbout()
    expect(page).toContain('data-about-boundary')
    for (const outsourced of ['电子签约', '资金托管', '身份认证']) {
      expect(page, outsourced).toContain(outsourced)
    }
    // 不是「先简化、以后自己做」。
    expect(page).toContain('永远不自己做')
  })

  it('列出了最能说明立场的几条硬规则', async () => {
    const { page } = await openAbout()
    for (const ruleId of ['R1', 'R12', 'R13', 'R10']) {
      expect(page, ruleId).toContain(`data-about-rule="${ruleId}"`)
    }
    // R13：发起方没有专属收益通道。
    expect(page).toContain('承担一个角色')
  })

  it('讲了四层结构，并且说明 SBU 不等于店型', async () => {
    const { page } = await openAbout()
    for (const layer of ['Sector', 'BU', 'SBU', 'SP']) {
      expect(page, layer).toContain(layer)
    }
    expect(page).toContain('SBU 不等于「店型」')
  })

  it('分清了「示意」和「for demo」', async () => {
    const { page } = await openAbout()
    expect(page).toContain('示意')
    expect(page).toContain('for demo')
  })

  // 页面已经建好、也打得开，但导航里的入口要等 B15 整块收尾才开放：
  // 入口开没开必须与积木是否完成一致（见 tests/layouts/navigation.test.ts），
  // 提前打开就等于在工程图上谎报进度。
  it('导航条目指向的就是这一页', () => {
    const entry = SITE_NAVIGATION.find((candidate) => candidate.key === 'about')
    expect(entry?.href).toBe(ABOUT_PATH)
  })
})
