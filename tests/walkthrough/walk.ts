/**
 * 浏览器走查脚本。工序 G5 用它在真实浏览器里把站点走一遍。
 *
 * 做五件事：
 *   1. 逐页打开全部页面，记录控制台报错、脚本异常、失败的请求、横向溢出。
 *   2. 在工程图总览页上把“选流程、选步骤、清除、带 # 打开”这几个交互实际点一遍。
 *   3. 在组件陈列页上检查：颜色数值填上了、目录能跳、页签能切、键盘能跳到正文；并给每个分区单独截图。
 *   4. 检查调试开关：默认关着、?debug=1 打开、标签对得上功能块、能复制、带到下一页、能关掉、不改变排版。
 *   5. 给有代表性的页面截图，供人工做观感检查。
 * 第 3、4 件在桌面和手机两种宽度下各做一遍。
 *
 * 用法：先在本地把站点跑起来，再执行 npm run walk。
 *       站点地址默认是 http://localhost:3000，可用环境变量 WALK_BASE_URL 改。
 * 截图输出到 .walkthrough/ 目录，该目录不进版本库。
 *
 * 本文件不引用 src 里的代码：它只通过网址和接口与站点打交道，和真实用户一样。
 */
import { mkdirSync, rmSync } from 'node:fs'
import { chromium } from 'playwright'
import type { Browser, Page } from 'playwright'

const BASE_URL = process.env['WALK_BASE_URL'] ?? 'http://localhost:3000'
const OUTPUT_DIRECTORY = '.walkthrough'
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

/** 监听一个页面上的各类异常，记到问题清单里。 */
function watch(page: Page, label: string): void {
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      report(label, `控制台 ${message.type()}：${message.text()}`)
    }
  })
  page.on('pageerror', (error) => report(label, `脚本异常：${error.message}`))
  page.on('requestfailed', (request) => report(label, `请求失败：${request.url()}`))
  page.on('response', (response) => {
    if (response.status() >= 400) {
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
    '/showcase',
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
    if (!page.url().endsWith('#main')) {
      report(label, '在“跳到正文”上按回车，没有跳到正文')
    }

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

/** 第五件事：截图。 */
async function takeScreenshots(browser: Browser, registry: RegistrySnapshot): Promise<number> {
  const builtModule = registry.modules.find((module) => module.status === 'built')
  const buildingModule = registry.modules.find((module) => module.status === 'building')
  const plannedModule = registry.modules.find((module) => module.status === 'planned')
  const simulatedModule = registry.modules.find((module) => module.simulated.length > 0)
  const longestFlow = [...registry.flows].sort((a, b) => b.steps.length - a.steps.length)[0]

  const shots: { name: string; path: string }[] = [
    { name: 'showcase', path: '/showcase' },
    { name: 'overview', path: '/blueprint' },
    { name: 'system-project', path: '/blueprint/systems/project' },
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
  try {
    pageCount = await runPhase('逐页', () => walkAllPages(browser, registry))
    await runPhase('交互/总览', () => walkInteractions(browser, registry))
    await runPhase('陈列页', () => walkShowcase(browser))
    await runPhase('调试开关', () => walkDebug(browser))
    shotCount = await runPhase('截图', () => takeScreenshots(browser, registry))
  } finally {
    await browser.close()
  }

  console.log(`走查地址：${BASE_URL}`)
  console.log(`逐页打开：${pageCount ?? '未完成'} 个页面 × ${VIEWPORTS.length} 种宽度`)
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
