/**
 * 冒烟检查：站点起来之后，用几秒钟确认最要紧的几件事是通的。
 *
 * 与浏览器走查的分工：冒烟检查不开浏览器，只发请求，快；走查开真实浏览器，慢但能看到页面和交互。
 * 每次重启或部署之后先冒烟，冒烟不过就不必走查。
 *
 * 用法：npm run smoke。站点地址默认 http://localhost:3000，可用环境变量 SMOKE_BASE_URL 改，
 *       所以部署之后可以拿同一个脚本去检查线上地址。
 */

// 本文件没有引用其他文件。这一行把它声明为模块，这样才能在最外层使用 await。
export {}

const BASE_URL = process.env['SMOKE_BASE_URL'] ?? 'http://localhost:3000'
/** 单个请求超过这个时间就算不通过。 */
const SLOW_MILLISECONDS = 2000

/** 一项检查的结果。 */
type Outcome = {
  name: string
  ok: boolean
  detail: string
  milliseconds: number
}

const outcomes: Outcome[] = []

/** 取对象的一个字段。不是对象时返回 undefined。 */
function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined
}

/** 把文本解析成 JSON。解析不了时返回 null。 */
function parseJson(body: string): unknown {
  try {
    return JSON.parse(body) as unknown
  } catch {
    return null
  }
}

/**
 * 发一个请求并检查。
 * @param verify 返回 null 表示通过；返回文字表示哪里不对
 * @returns 响应正文，供后续检查使用；请求失败时返回空字符串
 */
async function probe(
  name: string,
  path: string,
  verify: (response: Response, body: string) => string | null
): Promise<string> {
  const started = performance.now()
  try {
    const response = await fetch(`${BASE_URL}${path}`, { redirect: 'manual' })
    const body = await response.text()
    const milliseconds = Math.round(performance.now() - started)
    const slow =
      milliseconds > SLOW_MILLISECONDS ? `耗时 ${milliseconds} 毫秒，超过 ${SLOW_MILLISECONDS}` : null
    const problem = verify(response, body) ?? slow
    outcomes.push({ name, ok: problem === null, detail: problem ?? String(response.status), milliseconds })
    return body
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    outcomes.push({
      name,
      ok: false,
      detail: `请求失败：${message}`,
      milliseconds: Math.round(performance.now() - started)
    })
    return ''
  }
}

/** 检查状态码和内容类型。 */
function expectResponse(response: Response, status: number, contentType: string): string | null {
  if (response.status !== status) {
    return `状态码应为 ${status}，实际 ${response.status}`
  }
  const actualType = response.headers.get('content-type') ?? ''
  return actualType.includes(contentType) ? null : `内容类型应含 ${contentType}，实际 ${actualType}`
}

await probe('健康检查', '/api/health', (response, body) => {
  const report = parseJson(body)
  if (response.headers.get('x-request-id') === null) {
    return '响应头里没有请求编号'
  }
  const checks = field(report, 'checks')
  if (field(checks, 'database') !== 'ok') {
    return `数据库连不上：${body.slice(0, 200)}`
  }
  if (field(checks, 'schema') !== 'ok') {
    const missing = field(report, 'missingTables')
    const names = Array.isArray(missing) && missing.length > 0 ? missing.join('、') : '读不到表清单'
    return `数据库里缺表（${names}）。迁移没有执行：本地执行 npm run db:migrate`
  }
  if (field(report, 'status') !== 'ok') {
    return `站点不正常：${body.slice(0, 200)}`
  }
  return expectResponse(response, 200, 'application/json')
})

await probe('平台首页', '/', (response, body) => {
  if (!body.includes('data-block="home/Intro"') || !body.includes('data-block="layouts/SiteHeader"')) {
    return '根网址打开的不是平台首页，或者没有套上页头'
  }
  return expectResponse(response, 200, 'text/html')
})

const overview = await probe('工程图总览', '/blueprint', (response, body) => {
  if (!body.includes('data-block="blueprint/Summary"')) {
    return '页面里没有总览的内容'
  }
  return expectResponse(response, 200, 'text/html')
})

const showcase = await probe('组件陈列页', '/showcase', (response, body) => {
  if (!body.includes('data-block="showcase/Intro"') || !body.includes('data-block="layouts/SiteHeader"')) {
    return '页面里没有陈列页的内容，或者没有套上页头'
  }
  return expectResponse(response, 200, 'text/html')
})

await probe('登录页', '/login', (response, body) => {
  if (!body.includes('data-login-form="phone"') || !body.includes('data-block="auth/AuthPanel"')) {
    return '页面里没有填手机号的表单'
  }
  if (response.headers.get('set-cookie') !== null) {
    return '只是打开登录页，不应当写入任何 Cookie'
  }
  return expectResponse(response, 200, 'text/html')
})

await probe('需要登录的页面', '/me/account', (response) => {
  const location = response.headers.get('location') ?? ''
  return response.status === 302 && location === '/login?next=%2Fme%2Faccount'
    ? null
    : `没登录时应被带去登录并记下原处，实际 ${response.status} ${location}`
})

await probe('认证页（没登录）', '/verify', (response) => {
  const location = response.headers.get('location') ?? ''
  return response.status === 302 && location === '/login?next=%2Fverify'
    ? null
    : `没登录时应被带去登录并记下原处，实际 ${response.status} ${location}`
})

await probe('运营后台（没登录）', '/admin', (response, body) => {
  const location = response.headers.get('location') ?? ''
  if (body.includes('data-block="admin/')) {
    return '没登录就看到了后台的内容'
  }
  return response.status === 302 && location === '/login?next=%2Fadmin'
    ? null
    : `没登录时应被带去登录，实际 ${response.status} ${location}`
})

const stylesheet = /href="(\/static\/app\.css[^"]*)"/.exec(overview)?.[1]
/** 两个页面引用的全部交互块，去掉重复的。 */
const scripts = [
  ...new Set(
    [...`${overview}${showcase}`.matchAll(/src="(\/static\/[^"]+\.js[^"]*)"/g)].map((match) => match[1] ?? '')
  )
]
if (stylesheet === undefined) {
  outcomes.push({ name: '样式文件', ok: false, detail: '总览页没有引用样式文件', milliseconds: 0 })
} else {
  await probe('样式文件', stylesheet, (response, body) =>
    body.length === 0 ? '样式文件是空的' : expectResponse(response, 200, 'text/css')
  )
}
if (scripts.length === 0) {
  outcomes.push({ name: '交互块', ok: false, detail: '页面没有引用任何交互块', milliseconds: 0 })
}
if (!scripts.some((script) => script.includes('/islands/layouts/debug.js'))) {
  outcomes.push({ name: '调试开关', ok: false, detail: '页面没有引用调试开关的交互块', milliseconds: 0 })
}
for (const script of scripts) {
  await probe(`交互块 ${script.split('?')[0]}`, script, (response, body) =>
    body.length === 0 ? '脚本是空的' : expectResponse(response, 200, 'javascript')
  )
}

await probe('登记表接口', '/api/blueprint', (response, body) => {
  const modules = field(parseJson(body), 'modules')
  if (!Array.isArray(modules) || modules.length === 0) {
    return '登记表里没有模块'
  }
  return expectResponse(response, 200, 'application/json')
})

await probe('不存在的页面', '/no-such-page', (response) => expectResponse(response, 404, 'text/html'))

await probe('不存在的接口', '/api/no-such-endpoint', (response, body) => {
  if (field(field(parseJson(body), 'error'), 'code') !== 'not_found') {
    return '错误的结构不对'
  }
  return expectResponse(response, 404, 'application/json')
})

console.log(`冒烟检查：${BASE_URL}`)
for (const outcome of outcomes) {
  console.log(`${outcome.ok ? '✓' : '✗'} ${outcome.name}  ${outcome.detail}  ${outcome.milliseconds}ms`)
}
const failed = outcomes.filter((outcome) => !outcome.ok).length
console.log(failed === 0 ? `冒烟检查：${outcomes.length} 项全部通过` : `冒烟检查：${failed} 项不通过`)
if (failed > 0) {
  process.exitCode = 1
}
