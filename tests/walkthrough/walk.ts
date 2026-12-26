/**
 * 浏览器走查脚本。工序 G5 用它在真实浏览器里把站点走一遍。
 *
 * 做七件事：
 *   1. 逐页打开全部页面，记录控制台报错、脚本异常、失败的请求、横向溢出。
 *   2. 在工程图总览页上把“选流程、选步骤、清除、带 # 打开”这几个交互实际点一遍。
 *   3. 在组件陈列页上检查：颜色数值填上了、目录能跳、页签能切、键盘能跳到正文；并给每个分区单独截图。
 *   4. 检查调试开关：默认关着、?debug=1 打开、标签对得上功能块、能复制、带到下一页、能关掉、不改变排版。
 *   5. 把账户走一遍：注册、填错再填对验证码、添加企业、页头菜单的展开和收起、切换身份、改称呼、
 *      退出、老用户再登录并回到原处；并给登录两步、账户页、展开的菜单截图。
 *   6. 把认证和运营后台走一遍：三个人各用一个浏览器会话。申请人提交个人实名（先填错再填对）→
 *      运营人员在后台审核（先驳回时不写够原因，再通过）→ 申请人回到提交之前那一页 → 添加企业并办企业认证 →
 *      授权经办人（对方没实名时授权不了）→ 经办人看到的认证页 → 撤销经办人；
 *      再以登录之后的身份把需要登录的页面逐个打开一遍；最后把运营人员从名单里拿掉，确认后台立刻进不去。
 *   7. 给有代表性的页面截图，供人工做观感检查。
 * 第 3、4、5、6 件在桌面和手机两种宽度下各做一遍。
 *
 * 第 5、6 件会在本地数据库里留下走查用的账户和认证申请（每次用新的随机手机号）。
 * 本地数据库可以用 npm run db:reset 清空。
 * 第 6 件要登记运营人员，用的是 npm run staff 那条命令（ops/staff.ts），它只能改本机的数据库；
 * 所以站点地址不在本机时，第 6 件不走，并在结果里照实写明。
 *
 * 用法：先在本地把站点跑起来，再执行 npm run walk。
 *       站点地址默认是 http://localhost:3000，可用环境变量 WALK_BASE_URL 改。
 * 截图输出到 .walkthrough/ 目录，该目录不进版本库。
 *
 * 本文件不引用 src 里的代码：它只通过网址和接口与站点打交道，和真实用户一样。
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { chromium } from 'playwright'
import type { Browser, BrowserContext, Page } from 'playwright'

const BASE_URL = process.env['WALK_BASE_URL'] ?? 'http://localhost:3000'
const OUTPUT_DIRECTORY = '.walkthrough'
/** 站点是不是在本机。登记运营人员的命令只能改本机的数据库。 */
const IS_LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(BASE_URL)
/** 单个动作最多等多久。页面都在本机，正常情况下几十毫秒就有结果。 */
const ACTION_TIMEOUT_MILLISECONDS = 5000

/** 走查用的两种屏幕宽度。 */
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 }
] as const

/** 走查只需要登记表里的这几项。 */
type RegistrySnapshot = {
  systems: { id: string }[]
  modules: { id: string; status: string; simulated: string[] }[]
  flows: { id: string; steps: unknown[] }[]
}

/** 发现的一个问题。 */
type Problem = {
  where: string
  detail: string
}

const problems: Problem[] = []

/** 本次走查实际存下的截图。同名的只算一张。 */
const savedScreenshots = new Set<string>()

function report(where: string, detail: string): void {
  problems.push({ where, detail })
}

/** 从站点的接口取登记表，据此得出要走的页面清单。 */
async function loadRegistry(): Promise<RegistrySnapshot> {
  const response = await fetch(`${BASE_URL}/api/blueprint`)
  if (!response.ok) {
    throw new Error(`取不到登记表：${BASE_URL}/api/blueprint 返回 ${response.status}。站点启动了吗？`)
  }
  return (await response.json()) as RegistrySnapshot
}

/**
 * 监听一个页面上的各类异常，记到问题清单里。
 * @param expectedStatuses 这个环节里预期会出现的出错状态码，例如表单填错时的 422。它们不算问题
 */
function watch(page: Page, label: string, expectedStatuses: number[] = []): void {
  page.on('console', (message) => {
    // 预期之内的出错状态码（例如表单填错的 422），浏览器也会在控制台记一条“资源加载失败”。那不算问题。
    const expected = expectedStatuses.some((status) => message.text().includes(`status of ${status}`))
    if ((message.type() === 'error' || message.type() === 'warning') && !expected) {
      report(label, `控制台 ${message.type()}：${message.text()}`)
    }
  })
  page.on('pageerror', (error) => report(label, `脚本异常：${error.message}`))
  page.on('requestfailed', (request) => report(label, `请求失败：${request.url()}`))
  page.on('response', (response) => {
    if (response.status() >= 400 && !expectedStatuses.includes(response.status())) {
      report(label, `请求返回 ${response.status()}：${response.url()}`)
    }
  })
}

/**
 * 全新打开一个页面，检查状态码和横向溢出。
 * 先离开当前页再打开：否则目标与当前页只差 # 时，浏览器不会重新加载，也就没有响应可查。
 */
async function visit(page: Page, path: string, label: string, expectedStatus = 200): Promise<void> {
  await page.goto('about:blank')
  const response = await page.goto(`${BASE_URL}${path}`, { waitUntil: 'networkidle' })
  if (response === null || response.status() !== expectedStatus) {
    report(label, `${path} 期望 ${expectedStatus}，实际 ${response?.status() ?? '无响应'}`)
  }
  const overflow = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth'
  )
  if (overflow > 0) {
    report(label, `${path} 横向溢出 ${overflow} 像素`)
  }
}

async function screenshot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${OUTPUT_DIRECTORY}/${name}.png`, fullPage: true })
  savedScreenshots.add(name)
}

/** 第一件事：逐页打开。 */
async function walkAllPages(browser: Browser, registry: RegistrySnapshot): Promise<number> {
  const paths = [
    '/',
    '/showcase',
    '/login',
    '/blueprint',
    '/blueprint/flows',
    '/blueprint/rules',
    '/blueprint/bricks',
    ...registry.systems.map((system) => `/blueprint/systems/${system.id}`),
    ...registry.modules.map((module) => `/blueprint/modules/${module.id}`),
    ...registry.flows.map((flow) => `/blueprint/flows/${flow.id}`)
  ]
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } })
    context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
    const page = await context.newPage()
    watch(page, `逐页/${viewport.name}`)
    for (const path of paths) {
      await visit(page, path, `逐页/${viewport.name}`)
    }
    await context.close()
  }
  return paths.length
}

/** 第二件事：总览页的交互。 */
async function walkInteractions(browser: Browser, registry: RegistrySnapshot): Promise<void> {
  const label = '交互/总览'
  const flow = registry.flows[0]
  const otherFlow = registry.flows[1]
  if (flow === undefined || otherFlow === undefined) {
    report(label, '登记表里的流程不足两条，无法检查切换')
    return
  }

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
  const page = await context.newPage()
  watch(page, label)
  await visit(page, '/blueprint', label)

  const tiles = page.locator('[data-module-id]')
  const dimmed = page.locator('[data-module-id][data-dimmed="true"]')
  const visibleBadges = page.locator('[data-step-badge]:not([hidden])')
  const clearButton = page.locator('[data-flow-clear]')
  const flowButton = page.locator(`[data-flow-button="${flow.id}"]`)
  const flowPanel = page.locator(`[data-flow-panel="${flow.id}"]`)
  const tileCount = await tiles.count()

  // 初始：什么都没选。
  if (
    (await dimmed.count()) !== 0 ||
    (await visibleBadges.count()) !== 0 ||
    (await clearButton.isVisible())
  ) {
    report(label, '初始状态不干净：已有模块变淡、已有角标，或“清除”可见')
  }
  if (await flowPanel.isVisible()) {
    report(label, '初始状态下流程的步骤区不应展开')
  }

  // 选一条流程。
  await flowButton.click()
  if ((await flowButton.getAttribute('aria-pressed')) !== 'true') {
    report(label, '点了流程按钮，按钮没有变成选中')
  }
  if (!(await flowPanel.isVisible())) {
    report(label, '点了流程按钮，步骤区没有展开')
  }
  if (!page.url().endsWith(`#flow=${flow.id}`)) {
    report(label, `选中流程后网址没有记住它：${page.url()}`)
  }
  const emphasizedForFlow = tileCount - (await dimmed.count())
  const badgesForFlow = await visibleBadges.count()
  if (emphasizedForFlow === 0 || emphasizedForFlow === tileCount) {
    report(label, `选中流程后应有一部分模块变淡，实际突出 ${emphasizedForFlow}/${tileCount}`)
  }
  if (badgesForFlow !== emphasizedForFlow) {
    report(label, `带角标的模块数（${badgesForFlow}）应等于突出的模块数（${emphasizedForFlow}）`)
  }
  await page.waitForTimeout(300)
  await screenshot(page, 'desktop-overview-flow')

  // 选其中一步。
  const firstStep = flowPanel.locator('[data-step-number="1"]')
  const hint = flowPanel.locator('[data-step-hint]')
  const defaultHint = (await hint.textContent()) ?? ''
  await firstStep.click()
  const stepHint = (await hint.textContent()) ?? ''
  const expectedHint = (await firstStep.getAttribute('data-step-description')) ?? ''
  if ((await firstStep.getAttribute('aria-pressed')) !== 'true') {
    report(label, '点了步骤，步骤按钮没有变成选中')
  }
  if (stepHint !== expectedHint || stepHint === defaultHint) {
    report(label, '点了步骤，说明文字没有换成这一步的说明')
  }
  const moduleIdsOfStep = ((await firstStep.getAttribute('data-module-ids')) ?? '').split(',').filter(Boolean)
  const emphasizedForStep = tileCount - (await dimmed.count())
  if (emphasizedForStep !== moduleIdsOfStep.length) {
    report(label, `选中一步后应只突出 ${moduleIdsOfStep.length} 个模块，实际 ${emphasizedForStep}`)
  }
  if ((await visibleBadges.count()) !== badgesForFlow) {
    report(label, '选中一步后，整条流程的角标应保持不变')
  }
  await page.waitForTimeout(300)
  await screenshot(page, 'desktop-overview-step')

  // 再点同一步：回到看整条流程。
  await firstStep.click()
  if (
    tileCount - (await dimmed.count()) !== emphasizedForFlow ||
    (await hint.textContent()) !== defaultHint
  ) {
    report(label, '再点同一步，应回到整条流程的显示')
  }

  // 换一条流程。
  const otherButton = page.locator(`[data-flow-button="${otherFlow.id}"]`)
  await otherButton.click()
  if ((await flowButton.getAttribute('aria-pressed')) !== 'false' || (await flowPanel.isVisible())) {
    report(label, '换到另一条流程后，原来那条应取消选中并收起')
  }
  if (!(await page.locator(`[data-flow-panel="${otherFlow.id}"]`).isVisible())) {
    report(label, '换到另一条流程后，它的步骤区没有展开')
  }

  // 清除。
  await clearButton.click()
  if (
    (await dimmed.count()) !== 0 ||
    (await visibleBadges.count()) !== 0 ||
    (await clearButton.isVisible())
  ) {
    report(label, '点“清除”后没有回到初始状态')
  }
  if (page.url().includes('#')) {
    report(label, `点“清除”后网址里不应再有 #：${page.url()}`)
  }

  // 带着 # 全新打开（分享链接、刷新）。
  await visit(page, `/blueprint#flow=${otherFlow.id}`, label)
  if ((await otherButton.getAttribute('aria-pressed')) !== 'true') {
    report(label, '带 #flow 打开总览，对应的流程没有被选中')
  }

  // 页面不重新加载，只改网址的 # 部分（在地址栏里改、点浏览器的前进后退）。
  await page.evaluate(`window.location.hash = 'flow=${flow.id}'`)
  await page
    .waitForFunction(
      `document.querySelector('[data-flow-button="${flow.id}"]')?.getAttribute('aria-pressed') === 'true'`,
      undefined,
      { timeout: 3000 }
    )
    .catch(() => report(label, '原地把 # 改成另一条流程，页面没有跟着切换'))
  if ((await otherButton.getAttribute('aria-pressed')) !== 'false') {
    report(label, '原地改 # 之后，原来那条流程应取消选中')
  }

  // # 里是不认识的流程：当作没选。
  await visit(page, '/blueprint#flow=no-such-flow', label)
  if ((await dimmed.count()) !== 0 || (await clearButton.isVisible())) {
    report(label, '# 里是不存在的流程时，应保持初始状态')
  }

  // 点一个模块方块，进入它的模块页。
  const firstTile = tiles.first()
  const firstModuleId = (await firstTile.getAttribute('data-module-id')) ?? ''
  await firstTile.click()
  await page.waitForURL(`**/blueprint/modules/${firstModuleId}`)

  // 键盘：Tab 能走到流程按钮，回车能选中。
  await visit(page, '/blueprint', label)
  await flowButton.focus()
  await page.keyboard.press('Enter')
  if ((await flowButton.getAttribute('aria-pressed')) !== 'true') {
    report(label, '用键盘回车没能选中流程')
  }

  await context.close()
}

/** 取页面上某个表达式的值。表达式写成字符串，在浏览器里执行。 */
async function read<Value>(page: Page, expression: string): Promise<Value> {
  return page.evaluate<Value>(expression)
}

/** 第三件事：组件陈列页。两种宽度各走一遍。 */
async function walkShowcase(browser: Browser): Promise<void> {
  for (const viewport of VIEWPORTS) {
    const label = `陈列页/${viewport.name}`
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.name === 'mobile' ? 2 : 1
    })
    context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
    const page = await context.newPage()
    watch(page, label)
    await visit(page, '/showcase', label)

    // 颜色的数值由交互块在浏览器里填上。
    const tokenValues = await page.locator('[data-token-value]').allTextContents()
    const unfilled = tokenValues.filter((value) => value.trim() === '' || value.includes('未定义')).length
    if (tokenValues.length === 0 || unfilled > 0) {
      report(label, `颜色变量 ${tokenValues.length} 个，其中 ${unfilled} 个没有读到数值`)
    }

    // 没开放的入口不能是链接。
    const deadLinks = await page.locator('a[data-nav-available="false"]').count()
    if (deadLinks > 0) {
      report(label, `页头里有 ${deadLinks} 个尚未开放的入口仍然是链接`)
    }

    // 页头和页脚与正文用同一个版心：三者的左边缘对齐。
    const edges = await read<number[]>(
      page,
      `['[data-block="layouts/SiteHeader"] a', 'main h1', '[data-block="layouts/SiteFooter"] p'].map(
        (selector) => Math.round(document.querySelector(selector).getBoundingClientRect().left)
      )`
    )
    if (new Set(edges).size !== 1) {
      report(label, `页头、正文、页脚的左边缘没有对齐：${edges.join('、')}`)
    }

    // 内容不满一屏时页脚也在底部；这一页很长，只检查页脚确实在最下面。
    // 页面高度可以带小数（例如 8345.5），而浏览器报的总高是取整后的数（8346），
    // 两者相减会有不到 1 像素的零头，那不是空白。差距达到 1 像素才算。
    const footerGap = await read<number>(
      page,
      `document.documentElement.scrollHeight - (document.querySelector('[data-block="layouts/SiteFooter"]').getBoundingClientRect().bottom + window.scrollY)`
    )
    if (footerGap >= 1 || footerGap <= -1) {
      report(label, `页脚下面还有 ${footerGap.toFixed(1)} 像素的空白`)
    }

    // 目录：点一项，跳到对应的分区。
    const tocLink = page.locator('nav[aria-label="本页目录"] a').nth(3)
    const target = (await tocLink.getAttribute('href')) ?? ''
    await tocLink.click()
    await page.waitForTimeout(200)
    const sectionTop = await read<number>(
      page,
      `Math.round(document.querySelector('${target}').getBoundingClientRect().top)`
    )
    if (!page.url().endsWith(target) || sectionTop < 0 || sectionTop > 60) {
      report(label, `点目录里的 ${target} 没有跳到那个分区（它距窗口顶部 ${sectionTop} 像素）`)
    }

    // 页签：点一项，网址记住它，重新打开后仍停在这一项。
    await page.locator('[data-tabs] a', { hasText: '合约' }).click()
    await page.waitForURL((url) => url.searchParams.get('tab') === 'contracts')
    const currentTab = (await page.locator('[data-tabs] a[aria-current="page"]').textContent()) ?? ''
    const activeNote = (await page.locator('[data-active-tab]').textContent()) ?? ''
    if (!currentTab.includes('合约') || !activeNote.includes('合约')) {
      report(label, `点了“合约”页签，当前项是“${currentTab.trim()}”`)
    }
    if (!page.url().endsWith('#navigation')) {
      report(label, `切换页签后没有停在页签所在的分区：${page.url()}`)
    }

    // 表格太宽时在自己内部滚动，页面本身不溢出（页面溢出由 visit 检查）。
    const tableOverflow = await read<number>(
      page,
      `(() => { const table = document.querySelector('[data-table]'); return table.scrollWidth - table.clientWidth })()`
    )
    if (viewport.name === 'mobile' && tableOverflow <= 0) {
      report(label, '手机宽度下表格应当在自己内部横向滚动，实际没有可滚动的宽度')
    }

    // 键盘：第一下 Tab 落在“跳到正文”上，它此时看得见；回车后到正文。
    await visit(page, '/showcase', label)
    await page.keyboard.press('Tab')
    const focusedText = await read<string>(page, 'document.activeElement?.textContent ?? ""')
    const skipBox = await page.locator('a[href="#main"]').boundingBox()
    if (focusedText.trim() !== '跳到正文') {
      report(label, `按第一下 Tab，焦点应在“跳到正文”上，实际在“${focusedText.trim().slice(0, 20)}”`)
    }
    if (skipBox === null || skipBox.width < 40 || skipBox.height < 20) {
      report(label, '“跳到正文”获得焦点后应当看得见')
    }
    await page.keyboard.press('Enter')
    // 按完回车立刻读网址，有时读到的还是旧的（机器忙的时候出现过）。最多等 3 秒；等不到才算问题。
    await page
      .waitForURL((url) => url.hash === '#main', { timeout: 3000 })
      .catch(() => report(label, '在“跳到正文”上按回车，没有跳到正文'))

    // 给每个分区单独截图：整页太长，缩小后看不清。
    await visit(page, '/showcase', label)
    await page.waitForTimeout(300)
    const sectionIds = await read<string[]>(
      page,
      'Array.from(document.querySelectorAll("main section[id]")).map((section) => section.id)'
    )
    await page.locator('[data-block="layouts/SiteHeader"]').screenshot({
      path: `${OUTPUT_DIRECTORY}/${viewport.name}-showcase-00-header.png`
    })
    savedScreenshots.add(`${viewport.name}-showcase-00-header`)
    await page.locator('[data-block="showcase/Intro"]').screenshot({
      path: `${OUTPUT_DIRECTORY}/${viewport.name}-showcase-00-intro.png`
    })
    savedScreenshots.add(`${viewport.name}-showcase-00-intro`)
    for (const [index, sectionId] of sectionIds.entries()) {
      const name = `${viewport.name}-showcase-${String(index + 1).padStart(2, '0')}-${sectionId}`
      await page.locator(`#${sectionId}`).screenshot({ path: `${OUTPUT_DIRECTORY}/${name}.png` })
      savedScreenshots.add(name)
    }
    await page.locator('[data-block="layouts/SiteFooter"]').screenshot({
      path: `${OUTPUT_DIRECTORY}/${viewport.name}-showcase-99-footer.png`
    })
    savedScreenshots.add(`${viewport.name}-showcase-99-footer`)

    await context.close()
  }
}

/** 第四件事：调试开关。两种宽度各走一遍。 */
async function walkDebug(browser: Browser): Promise<void> {
  /** 数一数有多少个标签没有摆在它那个功能块的左上角。 */
  const misplacedExpression = `(() => {
    const blocks = Array.from(document.querySelectorAll('[data-block]'))
    const labels = Array.from(document.querySelectorAll('.debug-label'))
    const pageWidth = document.documentElement.clientWidth
    return blocks.filter((block, index) => {
      const label = labels[index]
      const blockBox = block.getBoundingClientRect()
      if (blockBox.width === 0 && blockBox.height === 0) {
        return !label.hidden
      }
      const labelBox = label.getBoundingClientRect()
      const clampedToRightEdge = labelBox.right > pageWidth - 2
      const leftOff = Math.abs(labelBox.left - Math.max(0, blockBox.left)) > 1 && !clampedToRightEdge
      const topOff = labelBox.top < blockBox.top - labelBox.height - 1 || labelBox.top - blockBox.top > 160
      return leftOff || topOff || label.textContent !== block.getAttribute('data-block')
    }).length
  })()`

  for (const viewport of VIEWPORTS) {
    const label = `调试开关/${viewport.name}`
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      permissions: ['clipboard-read', 'clipboard-write']
    })
    context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
    const page = await context.newPage()
    watch(page, label)
    const labels = page.locator('.debug-label')
    const blocks = page.locator('[data-block]')

    // 默认关着。
    await visit(page, '/showcase', label)
    const plainHeight = await read<number>(page, 'document.documentElement.scrollHeight')
    if ((await labels.count()) !== 0 || (await page.getAttribute('html', 'data-debug')) !== null) {
      report(label, '没有加 ?debug=1 时，调试开关不应打开')
    }

    // 打开。
    await visit(page, '/showcase?debug=1', label)
    const blockCount = await blocks.count()
    if ((await page.getAttribute('html', 'data-debug')) !== 'on') {
      report(label, '加了 ?debug=1，页面没有进入调试状态')
    }
    if (blockCount === 0 || (await labels.count()) !== blockCount) {
      report(label, `功能块 ${blockCount} 个，标签 ${await labels.count()} 个，应当一一对应`)
    }
    const misplaced = await read<number>(page, misplacedExpression)
    if (misplaced > 0) {
      report(label, `有 ${misplaced} 个标签没有摆在它那个功能块的左上角，或者名字对不上`)
    }
    const bar = page.locator('[data-debug-bar]')
    if (!(await bar.isVisible()) || !((await bar.textContent()) ?? '').includes(`共 ${blockCount} 个`)) {
      report(label, '左下角的提示条没有出现，或者数目不对')
    }
    const debugHeight = await read<number>(page, 'document.documentElement.scrollHeight')
    if (debugHeight !== plainHeight) {
      report(label, `打开调试开关改变了页面的排版：页面高度从 ${plainHeight} 变成 ${debugHeight}`)
    }

    // 点标签：复制名字，不触发下面的链接。
    const firstLabel = labels.first()
    const firstName = (await firstLabel.textContent()) ?? ''
    const urlBeforeClick = page.url()
    await firstLabel.click()
    await page
      .waitForFunction(`document.querySelector('.debug-label').textContent.includes('已复制')`, undefined, {
        timeout: 3000
      })
      .catch(() => report(label, '点了标签，没有显示“已复制”'))
    const copied = await read<string>(page, 'navigator.clipboard.readText()')
    if (copied !== firstName) {
      report(label, `点了标签“${firstName}”，剪贴板里是“${copied}”`)
    }
    if (page.url() !== urlBeforeClick) {
      report(label, '点标签不应离开当前页面')
    }

    // 不带参数点到别的页面，开关还开着。
    await visit(page, '/blueprint', label)
    const carriedBlocks = await blocks.count()
    if (carriedBlocks === 0 || (await labels.count()) !== carriedBlocks) {
      report(label, '打开之后换到别的页面，调试开关没有保持')
    }
    if ((await read<number>(page, misplacedExpression)) > 0) {
      report(label, '工程图总览页上有标签没有摆对位置')
    }

    // 关闭，并且关掉之后不再回来。
    await page.locator('[data-debug-close]').click()
    await page.waitForURL((url) => url.searchParams.get('debug') === '0')
    if ((await labels.count()) !== 0 || (await page.getAttribute('html', 'data-debug')) !== null) {
      report(label, '点了“关闭”，调试开关没有关掉')
    }
    await visit(page, '/showcase', label)
    if ((await labels.count()) !== 0) {
      report(label, '关掉之后换到别的页面，调试开关又打开了')
    }

    await context.close()
  }
}

/** 页头的身份菜单现在是不是展开的。 */
function menuIsOpen(page: Page): Promise<boolean> {
  return read<boolean>(page, `document.querySelector('details[data-menu]')?.open === true`)
}

/**
 * 走一遍登录：填手机号、读出模拟显示的验证码、填验证码。调用之前页面要停在登录第一步。
 * @param wrongFirst 先故意填错一次，检查出错提示和剩余次数
 */
async function signInThroughPages(
  page: Page,
  label: string,
  phone: string,
  wrongFirst: boolean
): Promise<void> {
  await page.locator('input[name="phone"]').fill(phone)
  await page.locator('[data-login-form="phone"] button[type="submit"]').click()
  await page.waitForURL((url) => url.pathname === '/login/code' && url.searchParams.has('id'))

  const code = ((await page.locator('[data-simulated-code]').textContent()) ?? '').trim()
  if (!/^\d{6}$/.test(code)) {
    report(label, `第二步的页面上没有显示 6 位验证码，实际是“${code}”`)
  }
  if ((await page.locator('[data-simulated="region"]').count()) === 0) {
    report(label, '显示验证码的那一块没有标出“示意”')
  }
  if (((await page.locator('main').textContent()) ?? '').includes(phone)) {
    report(label, '第二步的页面上出现了完整的手机号，应当是打了码的')
  }

  if (wrongFirst) {
    await page.locator('input[name="code"]').fill(code === '000000' ? '000001' : '000000')
    await page.locator('[data-login-form="code"] button[type="submit"]').click()
    await page.locator('[data-field="invalid"]').waitFor()
    const formText = (await page.locator('[data-login-form="code"]').textContent()) ?? ''
    if (!formText.includes('验证码不对') || !formText.includes('还可以试 4 次')) {
      report(label, '填错验证码之后，没有说明原因，或者剩余次数不是 4 次')
    }
    if ((await page.locator('[data-simulated-code]').count()) !== 1) {
      report(label, '填错验证码之后，页面上应当仍然显示验证码')
    }
  }

  await page.locator('input[name="code"]').fill(code)
  await page.locator('[data-login-form="code"] button[type="submit"]').click()
  await page.waitForURL((url) => url.pathname === '/me/account')
}

/** 第五件事：账户。两种宽度各走一遍，每次用一个新的手机号。 */
async function walkAccount(browser: Browser): Promise<void> {
  for (const viewport of VIEWPORTS) {
    const label = `账户/${viewport.name}`
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.name === 'mobile' ? 2 : 1
    })
    context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
    const page = await context.newPage()
    // 表单填错时原页重新显示，状态码是 422。这是预期的，不算问题。
    watch(page, label, [422])

    const phone = `15${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, '0')}`
    const tail = phone.slice(-4)
    const companyName = `走查企业 ${tail}`
    const personName = `走查用户 ${tail}`
    const summary = page.locator('details[data-menu] summary')
    const actingName = page.locator('[data-acting-name]')

    // 零、从平台首页出发：根网址打开的是首页，不是工程图；点首页上的“登录或注册”到登录页。
    await visit(page, '/', label)
    if (
      new URL(page.url()).pathname !== '/' ||
      (await page.locator('[data-block="home/Intro"]').count()) !== 1
    ) {
      report(label, `根网址打开的应是平台首页，实际在 ${page.url()}`)
    }
    if (
      (await page
        .locator('main a[data-nav-available="false"], main [data-home-entry][data-available="false"] a')
        .count()) > 0
    ) {
      report(label, '首页上有尚未开放的入口仍然是链接')
    }
    await page.locator('[data-home-action="sign_in"]').click()
    await page.waitForURL((url) => url.pathname === '/login')

    // 一、注册。登录页上页头的“登录”不带回去的地址；登录凭证脚本读不到。
    await visit(page, '/login', label)
    if ((await page.locator('[data-nav-entry="login"]').getAttribute('href')) !== '/login') {
      report(label, '在登录页上，页头的“登录”不应带回去的地址')
    }
    await screenshot(page, `${viewport.name}-login`)
    await signInThroughPages(page, label, phone, true)
    if (!page.url().endsWith('/me/account?notice=welcome')) {
      report(label, `新号码登录之后应到账户页并说明刚注册，实际在 ${page.url()}`)
    }
    if (!((await page.locator('[data-page-notice]').textContent()) ?? '').includes('注册成功')) {
      report(label, '新号码登录之后，账户页顶部没有“注册成功”的提示')
    }
    if (!((await actingName.textContent()) ?? '').includes(`用户${tail}`)) {
      report(label, '刚注册的账户，当前身份的称呼应是“用户”加手机号后四位')
    }
    if ((await read<string>(page, 'document.cookie')).includes('dc_session')) {
      report(label, '页面上的脚本读到了登录凭证，它应当是 HttpOnly 的')
    }
    const sessionCookie = (await context.cookies()).find((cookie) => cookie.name === 'dc_session')
    if (sessionCookie === undefined || !sessionCookie.httpOnly || sessionCookie.sameSite !== 'Lax') {
      report(label, '登录凭证的 Cookie 不存在，或者不是 HttpOnly、SameSite=Lax')
    }
    if ((await page.locator('[data-nav-entry="login"]').count()) !== 0 || (await summary.count()) !== 1) {
      report(label, '登录之后页头右侧应是身份菜单，不再有“登录”')
    }
    await screenshot(page, `${viewport.name}-account`)

    // 二、添加企业；同名再添加一次被拦下。
    await page.locator('#company-name').fill(companyName)
    await page.locator('[data-block="auth/AddCompanyForm"] button[type="submit"]').click()
    await page.waitForURL((url) => url.searchParams.get('notice') === 'company_added')
    if ((await page.locator('[data-identity]').count()) !== 2) {
      report(label, '添加企业之后，身份列表里应有 2 个身份')
    }
    if (!((await actingName.textContent()) ?? '').includes(`用户${tail}`)) {
      report(label, '添加企业之后当前身份不应自动变成企业')
    }
    await page.locator('#company-name').fill(companyName)
    await page.locator('[data-block="auth/AddCompanyForm"] button[type="submit"]').click()
    await page.locator('[data-block="auth/AddCompanyForm"] [data-field="invalid"]').waitFor()
    if (
      !((await page.locator('[data-block="auth/AddCompanyForm"]').textContent()) ?? '').includes('同名的企业')
    ) {
      report(label, '同名的企业再添加一次，没有说明原因')
    }

    // 三、页头菜单：点开关展开；点外面收起；按 Esc 收起并把焦点还给开关。
    await visit(page, '/me/account', label)
    if (await menuIsOpen(page)) {
      report(label, '页头菜单一开始应当是收起的')
    }
    await summary.click()
    if (!(await menuIsOpen(page))) {
      report(label, '点了页头菜单的开关，菜单没有展开')
    }
    const panel = await page.locator('details[data-menu] > div').boundingBox()
    if (panel === null || panel.x < 0 || panel.x + panel.width > viewport.width) {
      report(label, '展开的菜单有一部分在屏幕外面')
    }
    const overflowWithMenu = await read<number>(
      page,
      'document.documentElement.scrollWidth - document.documentElement.clientWidth'
    )
    if (overflowWithMenu > 0) {
      report(label, `菜单展开之后页面横向溢出 ${overflowWithMenu} 像素`)
    }
    if ((await page.locator('details[data-menu] [data-identity-option]').count()) !== 2) {
      report(label, '菜单里应当列出 2 个身份')
    }
    await page.screenshot({ path: `${OUTPUT_DIRECTORY}/${viewport.name}-menu-open.png` })
    savedScreenshots.add(`${viewport.name}-menu-open`)
    // 点菜单外面：点屏幕左下角的页边空白。手机宽度下展开的菜单会盖住标题，所以不能拿标题当“外面”。
    await page.mouse.click(4, viewport.height - 4)
    if (await menuIsOpen(page)) {
      report(label, '点菜单外面，菜单没有收起')
    }
    await summary.click()
    await page.keyboard.press('Escape')
    if (await menuIsOpen(page)) {
      report(label, '按 Esc，菜单没有收起')
    }
    if ((await read<string>(page, 'document.activeElement?.tagName ?? ""')) !== 'SUMMARY') {
      report(label, '按 Esc 收起菜单之后，焦点应回到菜单的开关上')
    }

    // 四、从菜单切换到企业身份。
    await summary.click()
    await page.locator('details[data-menu] [data-identity-option]').nth(1).click()
    await page
      .locator('[data-acting-name]', { hasText: companyName })
      .waitFor()
      .catch(() => report(label, '从菜单切换到企业身份之后，账户页上的当前身份没有变'))
    if (!((await summary.textContent()) ?? '').includes(companyName)) {
      report(label, '切换到企业身份之后，页头上显示的不是这家企业')
    }
    await screenshot(page, `${viewport.name}-account-company`)

    // 五、在别的页面上切换：之后回到那一页。陈列页上的样品菜单不可操作，也不归脚本管。
    await visit(page, '/showcase?tab=model', label)
    await summary.click()
    await page.locator('details[data-menu] [data-identity-option]').first().click()
    await page
      .locator('details[data-menu] summary', { hasText: `用户${tail}` })
      .waitFor()
      .catch(() => report(label, '在陈列页上从菜单切换回个人身份，页头没有变'))
    const afterSwitch = new URL(page.url())
    if (afterSwitch.pathname !== '/showcase' || afterSwitch.searchParams.get('tab') !== 'model') {
      report(label, `切换身份之后应回到原来那一页，实际在 ${page.url()}`)
    }
    await page.mouse.click(4, viewport.height - 4)
    const sampleStillOpen = await read<boolean>(
      page,
      `document.querySelector('[data-identity-menu-sample] details')?.open === true`
    )
    const sampleInert = await read<boolean>(
      page,
      `document.querySelector('[data-identity-menu-sample]')?.inert === true`
    )
    if (!sampleStillOpen || !sampleInert) {
      report(label, '陈列页上的身份菜单样品应当一直展开，并且不可操作')
    }

    // 六、改称呼。
    await visit(page, '/me/account', label)
    await page.locator('#person-name').fill(personName)
    await page.locator('[data-block="auth/RenameForm"] button[type="submit"]').click()
    await page.waitForURL((url) => url.searchParams.get('notice') === 'renamed')
    if (!((await summary.textContent()) ?? '').includes(personName)) {
      report(label, '改了称呼之后，页头上显示的还是旧的')
    }

    // 七、从菜单退出。之后没有登录凭证，账户页进不去。
    await summary.click()
    await page.locator('details[data-menu] [data-sign-out]').click()
    await page.waitForURL(
      (url) => url.pathname === '/login' && url.searchParams.get('notice') === 'signed_out'
    )
    if (!((await page.locator('[data-page-notice]').textContent()) ?? '').includes('已退出登录')) {
      report(label, '退出之后，登录页顶部没有“已退出登录”的提示')
    }
    if ((await context.cookies()).some((cookie) => cookie.name === 'dc_session')) {
      report(label, '退出之后，浏览器里还留着登录凭证')
    }
    await screenshot(page, `${viewport.name}-signed-out`)

    // 八、回到原处：没登录打开账户页，被带去登录；老用户登录之后回到账户页，身份和企业都还在。
    await visit(page, '/me/account', label)
    if (!page.url().endsWith('/login?next=%2Fme%2Faccount')) {
      report(label, `没登录打开账户页，应被带去登录并记下原处，实际在 ${page.url()}`)
    }
    await signInThroughPages(page, label, phone, false)
    if (!page.url().endsWith('/me/account')) {
      report(label, `老用户登录之后应回到原处（不带“注册成功”的提示），实际在 ${page.url()}`)
    }
    if ((await page.locator('[data-identity]').count()) !== 2) {
      report(label, '重新登录之后，身份列表里应仍有 2 个身份')
    }
    if (!((await actingName.textContent()) ?? '').includes(personName)) {
      report(label, '重新登录之后，称呼应是改过的那个')
    }

    // 八之二、登录之后回到首页：主要动作换成“账户与身份”，并写着当前身份；点标志回首页。
    await page.locator('[data-block="layouts/SiteHeader"] a[aria-label="DeepConnect 首页"]').click()
    await page.waitForURL((url) => url.pathname === '/')
    if (!((await page.locator('[data-home-acting]').textContent()) ?? '').includes(personName)) {
      report(label, '登录之后的首页上，没有写出当前身份')
    }
    if ((await page.locator('[data-home-action="sign_in"]').count()) !== 0) {
      report(label, '登录之后的首页上，不应再有“登录或注册”')
    }
    await screenshot(page, `${viewport.name}-home-signed-in`)

    // 九、第二步的页面单独截一张：换一个号码，只走到显示验证码那一步。
    await context.clearCookies()
    await visit(page, '/login', label)
    await page.locator('input[name="phone"]').fill(`16${phone.slice(2)}`)
    await page.locator('[data-login-form="phone"] button[type="submit"]').click()
    await page.waitForURL((url) => url.pathname === '/login/code')
    await screenshot(page, `${viewport.name}-login-code`)

    await context.close()
  }
}

/** 打了码的手机号，与站点显示的写法一致。 */
function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

/** 编一个走查用的手机号。不同的人用不同的号段，打了码之后也分得开。 */
function randomPhone(prefix: '17' | '18' | '19'): string {
  return `${prefix}${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, '0')}`
}

/** 登记或拿掉一位走查用的运营人员。用的就是 npm run staff 那条命令。 */
function staffCommand(action: 'add' | 'remove', phone: string): void {
  const args = action === 'add' ? ['add', phone, '走查用运营人员'] : ['remove', phone]
  execFileSync('node', ['ops/staff.ts', ...args], { stdio: 'ignore' })
}

/** 点了链接或者提交了表单之后，核对当前页面有没有横向溢出。 */
async function checkOverflow(page: Page, label: string, what: string): Promise<void> {
  const overflow = await read<number>(
    page,
    'document.documentElement.scrollWidth - document.documentElement.clientWidth'
  )
  if (overflow > 0) {
    report(label, `${what} 横向溢出 ${overflow} 像素`)
  }
}

/** 认证页上“办理”那一段现在是什么状态。 */
function verifyStateOf(page: Page): Promise<string | null> {
  return page.locator('[data-verify-state]').getAttribute('data-verify-state')
}

/** 正文里的全部文字。 */
async function mainText(page: Page): Promise<string> {
  return (await page.locator('main').textContent()) ?? ''
}

/**
 * 运营人员在后台找到某个人提交的那份待审核的申请，通过它。
 * @param submitterMasked 提交人打了码的手机号，用来在列表里认出那一行
 */
async function approveFromAdmin(page: Page, label: string, submitterMasked: string): Promise<void> {
  await visit(page, '/admin/verifications', label)
  const row = page.locator('[data-block="admin/ReviewList"] tbody tr', { hasText: submitterMasked })
  if ((await row.count()) !== 1) {
    report(label, `待审核的列表里应当正好有一份 ${submitterMasked} 提交的申请，实际 ${await row.count()} 份`)
  }
  await row.first().locator('[data-review-open]').click()
  await page.waitForURL((url) => /^\/admin\/verifications\/[0-9a-f-]{36}$/.test(url.pathname))
  await page.locator('[data-review-form="approve"] button[type="submit"]').click()
  await page.waitForURL((url) => url.searchParams.get('notice') === 'approved')
}

/**
 * 第六件事：认证和运营后台。两种宽度各走一遍，每次三个新的手机号。
 * @returns 登录之后逐个打开的页面数；站点不在本机、这一件没有走时返回 null
 */
async function walkVerification(browser: Browser): Promise<number | null> {
  if (!IS_LOCAL) {
    return null
  }
  let signedInPages = 0
  for (const viewport of VIEWPORTS) {
    const label = `认证与后台/${viewport.name}`
    const staffPhone = randomPhone('19')
    const applicantPhone = randomPhone('17')
    const operatorPhone = randomPhone('18')
    const companyName = `走查认证企业 ${applicantPhone.slice(-4)}`
    const contexts: BrowserContext[] = []
    /** 给一个人开一个浏览器会话：各有各的登录凭证。 */
    const openPage = async (who: string, expectedStatuses: number[]): Promise<Page> => {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.name === 'mobile' ? 2 : 1
      })
      context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
      contexts.push(context)
      const page = await context.newPage()
      watch(page, `${label}/${who}`, expectedStatuses)
      return page
    }

    staffCommand('add', staffPhone)
    let staffListed = true
    try {
      // 表单填错是 422；不是运营人员打开后台是 404。这两种在这个环节里是预期的。
      const applicant = await openPage('申请人', [422, 404])
      const staff = await openPage('运营人员', [422, 404])
      const operator = await openPage('经办人', [422])
      const applicantMenu = applicant.locator('details[data-menu] summary')

      // 一、没登录：认证页和后台都把人带去登录，并记下原处。
      await visit(applicant, '/verify', label)
      if (!applicant.url().endsWith('/login?next=%2Fverify')) {
        report(label, `没登录打开认证页，应被带去登录并记下原处，实际在 ${applicant.url()}`)
      }
      await visit(applicant, '/admin', label)
      if (!applicant.url().endsWith('/login?next=%2Fadmin')) {
        report(label, `没登录打开后台，应被带去登录并记下原处，实际在 ${applicant.url()}`)
      }

      // 二、申请人注册。账户页和首页上都有去认证的入口；从首页点过去。
      await visit(applicant, '/login', label)
      await signInThroughPages(applicant, label, applicantPhone, false)
      if (!((await applicant.locator('[data-verify-entry]').textContent()) ?? '').includes('去办理认证')) {
        report(label, '刚注册的账户，账户页上的认证入口应写着“去办理认证”')
      }
      if ((await applicant.locator('details[data-menu] [data-account-link="verify"]').count()) !== 1) {
        report(label, '身份菜单里应当有“认证”')
      }
      if ((await applicant.locator('details[data-menu] [data-account-link="admin"]').count()) !== 0) {
        report(label, '不是运营人员，身份菜单里不应有“运营后台”')
      }
      await visit(applicant, '/', label)
      if (!((await applicant.locator('[data-home-acting]').textContent()) ?? '').includes('已注册')) {
        report(label, '刚注册的账户，首页上应写着“已注册”')
      }
      await applicant.locator('[data-home-verify]').click()
      await applicant.waitForURL((url) => url.pathname === '/verify')
      await checkOverflow(applicant, label, '认证页')
      if ((await verifyStateOf(applicant)) !== 'open') {
        report(label, '刚注册的人打开认证页，应当可以提交个人实名')
      }
      if ((await applicant.locator('[data-level]').count()) !== 3) {
        report(label, '认证页上应当列出三个级别')
      }
      await screenshot(applicant, `${viewport.name}-verify-open`)

      // 三、登录了但不是运营人员：后台是“页面不存在”。
      await visit(applicant, '/admin', label, 404)
      if ((await applicant.locator('[data-block="layouts/ErrorPage"]').count()) !== 1) {
        report(label, '不是运营人员打开后台，应当是通用的错误页')
      }

      // 四、提交个人实名：带着“办完回到哪里”；先填一个校验位不对的号码，再填对。
      await visit(applicant, '/verify?next=%2Fme%2Faccount', label)
      const personForm = applicant.locator('[data-verify-form="person"]')
      if ((await personForm.locator('input[name="next"]').inputValue()) !== '/me/account') {
        report(label, '被带来认证时，表单里应带着办完之后回到哪里')
      }
      if ((await applicant.locator('[data-simulated="region"]').count()) === 0) {
        report(label, '实名核验是模拟的，给出示例号码的那一块应标出“示意”')
      }
      const idNumber = ((await applicant.locator('[data-sample-number]').textContent()) ?? '').trim()
      if (!/^\d{17}[\dX]$/.test(idNumber)) {
        report(label, `认证页上没有给出 18 位的示例身份证号码，实际是“${idNumber}”`)
      }
      await personForm.locator('input[name="legalName"]').fill('走查实名')
      await personForm
        .locator('input[name="idNumber"]')
        .fill(`${idNumber.slice(0, 17)}${idNumber.endsWith('0') ? '1' : '0'}`)
      await personForm.locator('button[type="submit"]').click()
      await personForm.locator('[data-field="invalid"]').waitFor()
      if (!((await personForm.textContent()) ?? '').includes('校验位不对')) {
        report(label, '身份证号码的校验位不对时，没有说明原因')
      }
      if ((await personForm.locator('input[name="legalName"]').inputValue()) !== '走查实名') {
        report(label, '填错之后，填过的姓名应当还在')
      }
      await personForm.locator('input[name="idNumber"]').fill(idNumber)
      await personForm.locator('button[type="submit"]').click()
      await applicant.waitForURL((url) => url.searchParams.get('notice') === 'submitted')
      await checkOverflow(applicant, label, '提交之后的认证页')
      if ((await verifyStateOf(applicant)) !== 'pending') {
        report(label, '提交之后，认证页应显示申请正在审核')
      }
      if (!((await applicant.locator('[data-page-notice]').textContent()) ?? '').includes('认证申请已提交')) {
        report(label, '提交之后，认证页顶部没有“认证申请已提交”的提示')
      }
      const pendingText = await mainText(applicant)
      if (
        pendingText.includes(idNumber) ||
        !pendingText.includes(`${idNumber.slice(0, 6)}********${idNumber.slice(-4)}`)
      ) {
        report(label, '审核中的申请上，身份证号码应当是打了码的')
      }
      if ((await applicant.locator('[data-verify-form]').count()) !== 0) {
        report(label, '审核期间认证页上不应再有表单')
      }
      await screenshot(applicant, `${viewport.name}-verify-pending`)

      // 五、运营人员登录，从身份菜单进后台。
      await visit(staff, '/login', label)
      await signInThroughPages(staff, label, staffPhone, false)
      await staff.locator('details[data-menu] summary').click()
      await staff.locator('details[data-menu] [data-account-link="admin"]').click()
      await staff.waitForURL((url) => url.pathname === '/admin')
      await checkOverflow(staff, label, '后台首页')
      if ((await staff.locator('[data-admin-section]').count()) !== 4) {
        report(label, '后台首页应当列出 4 个栏目')
      }
      if ((await staff.locator('[data-admin-section][data-available="false"] a').count()) !== 0) {
        report(label, '后台首页上有尚未开放的栏目仍然是链接')
      }
      const waiting = /待处理 (\d+) 件/.exec(
        (await staff.locator('[data-admin-section="verifications"]').textContent()) ?? ''
      )?.[1]
      if (waiting === undefined || Number(waiting) < 1) {
        report(label, '有一份申请等着审核，后台首页上的待处理件数应当至少是 1')
      }
      await screenshot(staff, `${viewport.name}-admin-home`)

      // 六、认证审核的列表：三个页签；申请人的那一份在里面，手机号是打了码的。
      await staff.locator('[data-admin-section="verifications"] a').click()
      await staff.waitForURL((url) => url.pathname === '/admin/verifications')
      await checkOverflow(staff, label, '认证审核列表')
      if ((await staff.locator('[data-tabs] a').count()) !== 3) {
        report(label, '认证审核列表应当有 3 个页签')
      }
      if (
        !((await staff.locator('[data-tabs] a[aria-current="page"]').textContent()) ?? '').includes('待审核')
      ) {
        report(label, '认证审核列表默认应当看“待审核”')
      }
      const row = staff.locator('[data-block="admin/ReviewList"] tbody tr', {
        hasText: maskPhone(applicantPhone)
      })
      if ((await row.count()) !== 1) {
        report(label, `待审核的列表里应当正好有一份申请人的申请，实际 ${await row.count()} 份`)
      }
      if ((await mainText(staff)).includes(applicantPhone)) {
        report(label, '认证审核列表上出现了完整的手机号，应当是打了码的')
      }
      await screenshot(staff, `${viewport.name}-admin-review-list`)

      // 七、一份申请：内容齐全、号码打了码；驳回的原因写得不够时不执行；然后通过。
      await row.first().locator('[data-review-open]').click()
      await staff.waitForURL((url) => /^\/admin\/verifications\/[0-9a-f-]{36}$/.test(url.pathname))
      await checkOverflow(staff, label, '认证申请详情')
      const detailPath = new URL(staff.url()).pathname
      if ((await staff.locator('[data-review-form]').count()) !== 2) {
        report(label, '待审核的申请上应当有“通过”和“驳回”两张表单')
      }
      const detailText = await mainText(staff)
      if (detailText.includes(idNumber) || detailText.includes(applicantPhone)) {
        report(label, '审核的人也不应看到身份证号码和手机号的原文')
      }
      if ((await staff.locator('main [data-simulated]').count()) === 0) {
        report(label, '核验服务的结论是模拟的，应标出“示意”')
      }
      await screenshot(staff, `${viewport.name}-admin-review-detail`)
      await staff.locator('#reject-note').fill('差')
      await staff.locator('[data-review-form="reject"] button[type="submit"]').click()
      await staff.locator('[data-review-form="reject"] [data-field="invalid"]').waitFor()
      if (
        !((await staff.locator('[data-review-form="reject"]').textContent()) ?? '').includes('至少 2 个字')
      ) {
        report(label, '驳回的原因写得不够时，没有说明原因')
      }
      await staff.locator('#approve-note').fill('走查：核对无误')
      await staff.locator('[data-review-form="approve"] button[type="submit"]').click()
      await staff.waitForURL((url) => url.searchParams.get('notice') === 'approved')
      await checkOverflow(staff, label, '通过之后的认证申请详情')
      if (
        (await staff.locator('[data-review-closed]').count()) !== 1 ||
        (await staff.locator('[data-review-form]').count()) !== 0 ||
        (await staff.locator('[data-request-status="approved"]').count()) !== 1
      ) {
        report(label, '通过之后，这份申请应当只显示结果，不再有表单')
      }
      await screenshot(staff, `${viewport.name}-admin-review-approved`)

      // 八、申请人这边：已经实名，被带来认证时直接回到原处；认证页上能回到提交之前那一页；称呼锁定。
      await visit(applicant, '/verify?next=%2Fme%2Faccount', label)
      if (new URL(applicant.url()).pathname !== '/me/account') {
        report(label, `已经实名、又被带来认证，应直接回到原处，实际在 ${applicant.url()}`)
      }
      await visit(applicant, '/verify', label)
      if (
        (await verifyStateOf(applicant)) !== 'verified' ||
        (await applicant.locator('[data-verify-level]').getAttribute('data-verify-level')) !== 'verified'
      ) {
        report(label, '通过之后，认证页应显示已经通过、级别是已实名')
      }
      if ((await applicant.locator('[data-verify-resume]').getAttribute('href')) !== '/me/account') {
        report(label, '通过之后，认证页上应当能回到提交之前那一页')
      }
      await screenshot(applicant, `${viewport.name}-verify-verified`)
      await applicant.locator('[data-verify-resume]').click()
      await applicant.waitForURL((url) => url.pathname === '/me/account')
      if ((await applicant.locator('[data-block="auth/NameLocked"]').count()) !== 1) {
        report(label, '实名之后，账户页上的称呼应当不能再改')
      }
      if (!((await applicantMenu.textContent()) ?? '').includes('走查实名')) {
        report(label, '实名之后，页头上的称呼应换成认证的姓名')
      }
      if (!((await applicant.locator('[data-verify-entry]').textContent()) ?? '').includes('查看认证')) {
        report(label, '实名之后，账户页上的认证入口应写着“查看认证”')
      }
      await visit(applicant, '/', label)
      if (
        (await applicant.locator('[data-home-verify]').count()) !== 0 ||
        !((await applicant.locator('[data-home-acting]').textContent()) ?? '').includes('已实名')
      ) {
        report(label, '实名之后，首页上应写着“已实名”，不再有“去办理认证”')
      }

      // 九、添加企业、切换过去、办企业认证。认证之前不能授权经办人。
      await visit(applicant, '/me/account', label)
      await applicant.locator('#company-name').fill(companyName)
      await applicant.locator('[data-block="auth/AddCompanyForm"] button[type="submit"]').click()
      await applicant.waitForURL((url) => url.searchParams.get('notice') === 'company_added')
      await applicantMenu.click()
      await applicant.locator('details[data-menu] [data-identity-option]').nth(1).click()
      await applicant.locator('[data-acting-name]', { hasText: companyName }).waitFor()
      await visit(applicant, '/verify', label)
      const companyForm = applicant.locator('[data-verify-form="company"]')
      if ((await verifyStateOf(applicant)) !== 'open' || (await companyForm.count()) !== 1) {
        report(label, '本人已实名、是管理员，打开认证页应当可以提交企业认证')
      }
      if (
        (await applicant.locator('[data-block="verification/OperatorsPanel"]').count()) !== 1 ||
        (await applicant.locator('[data-representative]').count()) !== 1 ||
        (await applicant.locator('[data-verify-form="operator"]').count()) !== 0
      ) {
        report(label, '企业认证之前：代表名单里只有管理员，而且不能授权经办人')
      }
      const creditCode = ((await applicant.locator('[data-sample-number]').textContent()) ?? '').trim()
      if (!/^[0-9A-Z]{18}$/.test(creditCode)) {
        report(label, `认证页上没有给出 18 位的示例统一社会信用代码，实际是“${creditCode}”`)
      }
      await screenshot(applicant, `${viewport.name}-verify-company`)
      await companyForm.locator('input[name="creditCode"]').fill(creditCode)
      await companyForm.locator('input[name="legalRepresentative"]').fill('走查法人')
      await companyForm.locator('button[type="submit"]').click()
      await applicant.waitForURL((url) => url.searchParams.get('notice') === 'submitted')
      if (
        (await verifyStateOf(applicant)) !== 'pending' ||
        !(await mainText(applicant)).includes(creditCode)
      ) {
        report(label, '提交企业认证之后，应显示申请正在审核，信用代码完整显示')
      }
      await approveFromAdmin(staff, label, maskPhone(applicantPhone))
      await visit(applicant, '/verify', label)
      const operatorForm = applicant.locator('[data-verify-form="operator"]')
      if ((await verifyStateOf(applicant)) !== 'verified' || (await operatorForm.count()) !== 1) {
        report(label, '企业认证通过之后，认证页上应当可以授权经办人')
      }

      // 十、授权经办人：对方注册了但还没实名时授权不了；对方实名之后可以。
      await visit(operator, '/login', label)
      await signInThroughPages(operator, label, operatorPhone, false)
      await operatorForm.locator('input[name="phone"]').fill(operatorPhone)
      await operatorForm.locator('button[type="submit"]').click()
      await operatorForm.locator('[data-field="invalid"]').waitFor()
      if (!((await operatorForm.textContent()) ?? '').includes('还没有完成个人实名')) {
        report(label, '对方还没实名时授权经办人，没有说明原因')
      }
      await visit(operator, '/verify', label)
      const operatorIdNumber = ((await operator.locator('[data-sample-number]').textContent()) ?? '').trim()
      await operator.locator('[data-verify-form="person"] input[name="legalName"]').fill('走查经办')
      await operator.locator('[data-verify-form="person"] input[name="idNumber"]').fill(operatorIdNumber)
      await operator.locator('[data-verify-form="person"] button[type="submit"]').click()
      await operator.waitForURL((url) => url.searchParams.get('notice') === 'submitted')
      await approveFromAdmin(staff, label, maskPhone(operatorPhone))

      await visit(applicant, '/verify', label)
      await operatorForm.locator('input[name="phone"]').fill(operatorPhone)
      await operatorForm.locator('button[type="submit"]').click()
      await applicant.waitForURL((url) => url.searchParams.get('notice') === 'operator_added')
      await checkOverflow(applicant, label, '授权经办人之后的认证页')
      if (!((await applicant.locator('[data-page-notice]').textContent()) ?? '').includes('经办人已授权')) {
        report(label, '授权之后，认证页顶部没有“经办人已授权”的提示')
      }
      if (
        (await applicant.locator('[data-representative]').count()) !== 2 ||
        (await applicant.locator('form[action="/verify/operators/revoke"]').count()) !== 1
      ) {
        report(label, '授权之后，代表名单里应有 2 位，经办人那一行带着“撤销”')
      }
      const panelText =
        (await applicant.locator('[data-block="verification/OperatorsPanel"]').textContent()) ?? ''
      if (panelText.includes(operatorPhone) || !panelText.includes(maskPhone(operatorPhone))) {
        report(label, '代表名单里的手机号应当是打了码的')
      }
      await screenshot(applicant, `${viewport.name}-verify-operators`)

      // 十一、经办人这边：身份菜单里多了这家企业；切换过去之后看得到名单，但不能授权也不能撤销。
      await visit(operator, '/', label)
      const operatorMenu = operator.locator('details[data-menu] summary')
      if ((await operator.locator('details[data-menu] [data-identity-option]').count()) !== 2) {
        report(label, '被授权之后，经办人的身份菜单里应有 2 个身份')
      }
      await operatorMenu.click()
      await operator.locator('details[data-menu] [data-identity-option]').nth(1).click()
      await operator
        .locator('details[data-menu] summary', { hasText: companyName })
        .waitFor()
        .catch(() => report(label, '经办人切换到企业身份之后，页头没有变'))
      await visit(operator, '/verify', label)
      if (
        (await verifyStateOf(operator)) !== 'verified' ||
        !(await mainText(operator)).includes('只有管理员可以授权和撤销经办人') ||
        (await operator.locator('[data-verify-form="operator"]').count()) !== 0 ||
        (await operator.locator('form[action="/verify/operators/revoke"]').count()) !== 0
      ) {
        report(label, '经办人看到的认证页：看得到名单，但不应有授权表单和“撤销”')
      }

      // 十二、撤销经办人：名单里少一位；对方下一次打开页面就退回个人身份。
      await applicant.locator('form[action="/verify/operators/revoke"] button[type="submit"]').click()
      await applicant.waitForURL((url) => url.searchParams.get('notice') === 'operator_removed')
      if ((await applicant.locator('[data-representative]').count()) !== 1) {
        report(label, '撤销之后，代表名单里应只剩管理员')
      }
      await visit(operator, '/', label)
      if (
        !((await operatorMenu.textContent()) ?? '').includes('走查经办') ||
        (await operator.locator('details[data-menu] [data-identity-option]').count()) !== 1
      ) {
        report(label, '被撤销之后，经办人应退回个人身份，身份菜单里只剩 1 个身份')
      }

      // 十三、登录之后才能看的页面，逐个打开：状态码、控制台、横向溢出。
      const staffPaths = [
        '/',
        '/me/account',
        '/verify',
        '/admin',
        '/admin/verifications',
        '/admin/verifications?status=approved',
        '/admin/verifications?status=rejected',
        detailPath
      ]
      for (const path of staffPaths) {
        await visit(staff, path, label)
      }
      // 申请人此刻代表着一家已认证的企业：账户页和认证页是另一副样子。
      const companyPaths = ['/', '/me/account', '/verify']
      for (const path of companyPaths) {
        await visit(applicant, path, label)
      }
      signedInPages = staffPaths.length + companyPaths.length

      // 十四、把运营人员从名单里拿掉：不用等他重新登录，后台立刻进不去。
      staffCommand('remove', staffPhone)
      staffListed = false
      await visit(staff, '/admin', label, 404)
      await visit(staff, detailPath, label, 404)
    } finally {
      if (staffListed) {
        staffCommand('remove', staffPhone)
      }
      for (const context of contexts) {
        await context.close()
      }
    }
  }
  return signedInPages
}

/** 第七件事：截图。 */
async function takeScreenshots(browser: Browser, registry: RegistrySnapshot): Promise<number> {
  const builtModule = registry.modules.find((module) => module.status === 'built')
  const buildingModule = registry.modules.find((module) => module.status === 'building')
  const plannedModule = registry.modules.find((module) => module.status === 'planned')
  const simulatedModule = registry.modules.find((module) => module.simulated.length > 0)
  const longestFlow = [...registry.flows].sort((a, b) => b.steps.length - a.steps.length)[0]

  const shots: { name: string; path: string }[] = [
    { name: 'home', path: '/' },
    { name: 'showcase', path: '/showcase' },
    { name: 'overview', path: '/blueprint' },
    { name: 'system-foundation', path: '/blueprint/systems/foundation' },
    { name: 'system-engineering', path: '/blueprint/systems/engineering' },
    { name: 'flows', path: '/blueprint/flows' },
    { name: 'rules', path: '/blueprint/rules' },
    { name: 'bricks', path: '/blueprint/bricks' },
    { name: 'not-found', path: '/no-such-page' }
  ]
  if (builtModule !== undefined) {
    shots.push({ name: 'module-built', path: `/blueprint/modules/${builtModule.id}` })
  }
  if (buildingModule !== undefined) {
    shots.push({ name: 'module-building', path: `/blueprint/modules/${buildingModule.id}` })
  }
  if (plannedModule !== undefined) {
    shots.push({ name: 'module-planned', path: `/blueprint/modules/${plannedModule.id}` })
  }
  if (simulatedModule !== undefined) {
    shots.push({ name: 'module-simulated', path: `/blueprint/modules/${simulatedModule.id}` })
  }
  if (longestFlow !== undefined) {
    shots.push({ name: 'flow', path: `/blueprint/flows/${longestFlow.id}` })
    shots.push({ name: 'overview-flow', path: `/blueprint#flow=${longestFlow.id}` })
  }
  // 调试开关在同一个标签页里会一直开着，所以这两张放在最后。
  shots.push({ name: 'showcase-debug', path: '/showcase?debug=1' })
  shots.push({ name: 'overview-debug', path: '/blueprint?debug=1' })

  let taken = 0
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.name === 'mobile' ? 2 : 1
    })
    context.setDefaultTimeout(ACTION_TIMEOUT_MILLISECONDS)
    const page = await context.newPage()
    for (const shot of shots) {
      // 这里不监听异常：404 页的 404 是预期的，其余页面已在“逐页”里检查过。
      await page.goto('about:blank')
      await page.goto(`${BASE_URL}${shot.path}`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(300)
      await screenshot(page, `${viewport.name}-${shot.name}`)
      taken += 1
    }
    await context.close()
  }
  return taken
}

/**
 * 执行走查的一个环节。环节中途出错（例如要点的按钮一直不出现）时，
 * 把它记成一个问题并继续后面的环节，这样已经发现的问题不会因为一次崩溃而丢失。
 */
async function runPhase<Result>(name: string, phase: () => Promise<Result>): Promise<Result | null> {
  try {
    return await phase()
  } catch (error) {
    const message = error instanceof Error ? (error.message.split('\n')[0] ?? error.message) : String(error)
    report(name, `这个环节没有走完：${message}`)
    return null
  }
}

async function main(): Promise<void> {
  rmSync(OUTPUT_DIRECTORY, { recursive: true, force: true })
  mkdirSync(OUTPUT_DIRECTORY, { recursive: true })

  const registry = await loadRegistry()
  const browser = await chromium.launch()
  let pageCount: number | null = null
  let shotCount: number | null = null
  let signedInCount: number | null = null
  try {
    pageCount = await runPhase('逐页', () => walkAllPages(browser, registry))
    await runPhase('交互/总览', () => walkInteractions(browser, registry))
    await runPhase('陈列页', () => walkShowcase(browser))
    await runPhase('调试开关', () => walkDebug(browser))
    await runPhase('账户', () => walkAccount(browser))
    signedInCount = await runPhase('认证与后台', () => walkVerification(browser))
    shotCount = await runPhase('截图', () => takeScreenshots(browser, registry))
  } finally {
    await browser.close()
  }

  console.log(`走查地址：${BASE_URL}`)
  console.log(`逐页打开：${pageCount ?? '未完成'} 个页面 × ${VIEWPORTS.length} 种宽度`)
  console.log(
    IS_LOCAL
      ? `登录之后逐页打开：${signedInCount ?? '未完成'} 个页面 × ${VIEWPORTS.length} 种宽度`
      : '认证与后台：没有走。站点不在本机，登记运营人员的命令改不了它的数据库'
  )
  const unfinished = shotCount === null ? '（截图环节没有走完）' : ''
  console.log(`截图：${savedScreenshots.size} 张${unfinished}，在 ${OUTPUT_DIRECTORY}/`)

  if (problems.length === 0) {
    console.log('问题：0')
    return
  }
  console.log(`问题：${problems.length}`)
  for (const problem of problems) {
    console.log(`  [${problem.where}] ${problem.detail}`)
  }
  process.exitCode = 1
}

await main()
