/**
 * 浏览器走查脚本。工序 G5 用它在真实浏览器里把站点走一遍。
 *
 * 做三件事：
 *   1. 逐页打开工程图的全部页面，记录控制台报错、脚本异常、失败的请求、横向溢出。
 *   2. 在总览页上把“选流程、选步骤、清除、带 # 打开”这几个交互实际点一遍。
 *   3. 给有代表性的页面截图（桌面和手机两种宽度），供人工做观感检查。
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

/** 第三件事：截图。 */
async function takeScreenshots(browser: Browser, registry: RegistrySnapshot): Promise<number> {
  const builtModule = registry.modules.find((module) => module.status === 'built')
  const buildingModule = registry.modules.find((module) => module.status === 'building')
  const plannedModule = registry.modules.find((module) => module.status === 'planned')
  const simulatedModule = registry.modules.find((module) => module.simulated.length > 0)
  const longestFlow = [...registry.flows].sort((a, b) => b.steps.length - a.steps.length)[0]

  const shots: { name: string; path: string }[] = [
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
