/**
 * 账户功能的网址测试 · 登录流程。从应用入口发真实的请求，数据库是 wrangler 在本机启动的真实 D1。
 *
 * 账户页、切换身份、添加企业、改称呼、退出登录在 account-routes.test.ts 里。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { NOTICE_PARAMETER, resolveNotice, withNotice } from '../../../src/features/auth/notices'
import app from '../../../src/index'
import { listAuditRecords } from '../../../src/platform/repo'
import { simulatedSmsProvider } from '../../../src/providers/sms/simulated'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { countOccurrences } from '../../support/render'
import { getPage, postForm, readChallenge, requestCode, sessionCookieOf, signIn } from '../../support/session'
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

afterEach(() => {
  vi.restoreAllMocks()
})

const CODE_PAGE_PATTERN = /^\/login\/code\?id=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

let phoneCounter = 0
/** 每个测试用自己的手机号，互不干扰。 */
function nextPhone(): string {
  phoneCounter += 1
  return `137${String(phoneCounter).padStart(8, '0')}`
}

function masked(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

/** 一个肯定不对的验证码。 */
function wrongCodeFor(code: string): string {
  return code === '000000' ? '000001' : '000000'
}

async function count(sql: string, ...values: string[]): Promise<number> {
  const row = await env.DB.prepare(sql)
    .bind(...values)
    .first<{ total: number }>()
  return row?.total ?? -1
}

describe('跳转之后的提示', () => {
  it('名单里有的名字取得到；没有的、没写的、对象自带的属性名都取不到', () => {
    expect(resolveNotice('signed_out')).toEqual({ tone: 'success', title: '已退出登录。' })
    expect(resolveNotice('welcome')?.title).toBe('注册成功，已经登录。')
    expect(resolveNotice('company_added')?.title).toBe('企业已添加。')
    expect(resolveNotice('renamed')?.title).toBe('称呼已修改。')
    for (const key of [
      undefined,
      '',
      'no-such-notice',
      'toString',
      'constructor',
      '__proto__',
      'hasOwnProperty'
    ]) {
      expect(resolveNotice(key), String(key)).toBeNull()
    }
  })

  it('给网址带上提示的名字：没有参数时用问号接，已经有参数时用 & 接', () => {
    expect(NOTICE_PARAMETER).toBe('notice')
    expect(withNotice('/me/account', 'renamed')).toBe('/me/account?notice=renamed')
    expect(withNotice('/login?next=%2Fshowcase', 'signed_out')).toBe(
      '/login?next=%2Fshowcase&notice=signed_out'
    )
  })
})

describe('GET /login 登录第一步', () => {
  it('是一张填手机号的表单，套在整页骨架里，并写明短信验证码是模拟的', async () => {
    const response = await getPage(env, '/login')
    const page = await response.text()
    expect(response.status).toBe(200)
    expect(page).toContain('<title>登录 · DeepConnect</title>')
    expect(page).toContain('data-block="layouts/SiteHeader"')
    expect(page).toContain('data-block="auth/AuthPanel"')
    expect(page).toContain('<form method="post" action="/login"')
    expect(page).toContain('data-login-form="phone"')
    expect(page).toContain('name="phone"')
    expect(page).toContain('第 1 步，共 2 步')
    expect(page).toContain('data-simulated="tag"')
    expect(page).toContain('演示版本不会真的发出短信。')
    expect(countOccurrences(page, '<h1')).toBe(1)
  })

  it('页头的“登录”在登录页上不带回去的地址', async () => {
    const page = await (await getPage(env, '/login?notice=signed_out')).text()
    expect(page).toContain('<a href="/login" ')
    expect(page).not.toContain('next=')
  })

  it('网址里带着回去的地址：放进表单里跟着走', async () => {
    const page = await (await getPage(env, '/login?next=%2Fshowcase%3Ftab%3Dmodel')).text()
    expect(page).toContain('<input type="hidden" name="next" value="/showcase?tab=model"/>')
  })

  it('回去的地址不是本站内部的路径：丢掉，不放进表单', async () => {
    for (const next of [
      'https://evil.example/',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)'
    ]) {
      const page = await (await getPage(env, `/login?next=${encodeURIComponent(next)}`)).text()
      expect(page, next).not.toContain('name="next"')
      expect(page, next).not.toContain('evil.example')
    }
  })

  it('提示只显示名单里有的：别人改写网址参数，没法让页面显示任意文字', async () => {
    const signedOut = await (await getPage(env, '/login?notice=signed_out')).text()
    expect(signedOut).toContain('data-page-notice')
    expect(signedOut).toContain('已退出登录。')

    for (const notice of ['no-such-notice', '%3Cscript%3Ealert(1)%3C%2Fscript%3E', 'toString', '__proto__']) {
      const page = await (await getPage(env, `/login?notice=${notice}`)).text()
      expect(page, notice).not.toContain('data-page-notice')
      expect(page, notice).not.toContain('<script>alert(1)</script>')
    }
  })

  it('已经登录的人打开登录页：直接送到账户页，或者送回原处', async () => {
    const cookie = await signIn(env, nextPhone())
    const plain = await getPage(env, '/login', cookie)
    expect(plain.status).toBe(302)
    expect(plain.headers.get('location')).toBe('/me/account')

    const withNext = await getPage(env, '/login?next=%2Fshowcase', cookie)
    expect(withNext.status).toBe(302)
    expect(withNext.headers.get('location')).toBe('/showcase')

    const unsafe = await getPage(env, '/login?next=%2F%2Fevil.example', cookie)
    expect(unsafe.headers.get('location')).toBe('/me/account')
  })
})

describe('POST /login 发验证码', () => {
  it('手机号合规：存下验证码，跳到第二步（303），刷新不会重复提交', async () => {
    const phone = nextPhone()
    const response = await postForm(env, '/login', { phone })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toMatch(CODE_PAGE_PATTERN)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(await count('SELECT COUNT(*) AS total FROM login_codes WHERE phone = ?', phone)).toBe(1)
  })

  it('手机号的各种写法整理成同一个号码', async () => {
    const phone = nextPhone()
    const written = `+86 ${phone.slice(0, 3)}-${phone.slice(3, 7)} ${phone.slice(7)}`
    const response = await postForm(env, '/login', { phone: written })
    expect(response.status).toBe(303)
    expect(await count('SELECT COUNT(*) AS total FROM login_codes WHERE phone = ?', phone)).toBe(1)
  })

  it('带着回去的地址：接着带到第二步；不安全的地址丢掉', async () => {
    const kept = await postForm(env, '/login', { phone: nextPhone(), next: '/showcase?tab=model' })
    expect(kept.headers.get('location')).toMatch(/&next=%2Fshowcase%3Ftab%3Dmodel$/)

    const dropped = await postForm(env, '/login', { phone: nextPhone(), next: 'https://evil.example/' })
    expect(dropped.headers.get('location')).toMatch(CODE_PAGE_PATTERN)
  })

  it('手机号不合规：原页重新显示（422），带着填过的内容和出错提示，什么都不存', async () => {
    const before = await count('SELECT COUNT(*) AS total FROM login_codes')
    for (const phone of ['', '12345', '12800000000', 'abc']) {
      const response = await postForm(env, '/login', { phone, next: '/showcase' })
      const page = await response.text()
      expect(response.status, phone).toBe(422)
      expect(page, phone).toContain('请填写 11 位中国大陆手机号。')
      expect(page, phone).toContain('aria-invalid="true"')
      expect(page, phone).toContain('data-field="invalid"')
      expect(page, phone).toContain('<input type="hidden" name="next" value="/showcase"/>')
      if (phone !== '') {
        expect(page, phone).toContain(`value="${phone}"`)
      }
    }
    expect(await count('SELECT COUNT(*) AS total FROM login_codes')).toBe(before)
  })

  it('没有填手机号这一项、或者这一项不是文字：按没填处理，不报系统错误', async () => {
    const missing = await postForm(env, '/login', {})
    expect(missing.status).toBe(422)

    const body = new FormData()
    body.append('phone', new File(['13800000000'], 'phone.txt'))
    const file = await app.request('/login', { method: 'POST', body }, env)
    expect(file.status).toBe(422)
    expect(await file.text()).toContain('请填写 11 位中国大陆手机号。')
  })

  it('填的内容里有页面代码：原样带回输入框，但不会被当成代码执行', async () => {
    const response = await postForm(env, '/login', { phone: '"><script>alert(1)</script>' })
    const page = await response.text()
    expect(response.status).toBe(422)
    expect(page).not.toContain('<script>alert(1)</script>')
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('请求得太频繁：第 6 次返回 429，说明原因，不再存验证码', async () => {
    const phone = nextPhone()
    for (let index = 0; index < 5; index += 1) {
      expect((await postForm(env, '/login', { phone })).status, String(index)).toBe(303)
    }
    const response = await postForm(env, '/login', { phone, next: '/showcase' })
    const page = await response.text()
    expect(response.status).toBe(429)
    expect(page).toContain('data-page-notice')
    expect(page).toContain('data-notice="warning"')
    expect(page).toContain('这个手机号请求验证码太频繁了。')
    expect(page).toContain(`value="${phone}"`)
    expect(page).toContain('<input type="hidden" name="next" value="/showcase"/>')
    expect(await count('SELECT COUNT(*) AS total FROM login_codes WHERE phone = ?', phone)).toBe(5)
  })

  it('短信没发出去：返回 503，照实说，不跳到第二步', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(simulatedSmsProvider, 'sendLoginCode').mockRejectedValueOnce(new Error('短信网关超时'))
    const phone = nextPhone()
    const response = await postForm(env, '/login', { phone })
    const page = await response.text()
    expect(response.status).toBe(503)
    expect(response.headers.get('location')).toBeNull()
    expect(page).toContain('data-notice="error"')
    expect(page).toContain('验证码没有发出去。')
    expect(page).not.toContain('短信网关超时')
    expect(
      await count(
        'SELECT COUNT(*) AS total FROM login_codes WHERE phone = ? AND revoked_at IS NOT NULL',
        phone
      )
    ).toBe(1)
  })

  it('操作记录里的请求编号，就是这次响应头里的请求编号', async () => {
    const response = await postForm(env, '/login', { phone: nextPhone() })
    const id =
      new URL(response.headers.get('location') ?? '', 'http://localhost').searchParams.get('id') ?? ''
    const records = await listAuditRecords(env.DB, 'login_code', id)
    expect(records).toHaveLength(1)
    expect(records[0]?.requestId).toBe(response.headers.get('X-Request-Id'))
  })
})

describe('GET /login/code 登录第二步', () => {
  it('显示打了码的手机号、模拟的验证码（标明是示意）、填验证码的表单', async () => {
    const phone = nextPhone()
    const path = await requestCode(env, phone)
    const response = await getPage(env, path)
    const page = await response.text()
    const { id, code } = await readChallenge(env, path)
    expect(response.status).toBe(200)
    expect(page).toContain('<title>输入验证码 · DeepConnect</title>')
    expect(page).toContain('第 2 步，共 2 步')
    expect(page).toContain(masked(phone))
    expect(page).not.toContain(phone)
    expect(page).toContain('data-simulated="region"')
    expect(page).toContain('短信验证码是模拟的：没有任何短信发出，验证码直接显示在这里。')
    expect(code).toMatch(/^\d{6}$/)
    expect(page).toContain('<form method="post" action="/login/code"')
    expect(page).toContain('data-login-form="code"')
    expect(page).toContain(`<input type="hidden" name="id" value="${id}"/>`)
    expect(page).toContain('autocomplete="one-time-code"')
    expect(page).toContain('还可以试 5 次。')
    expect(page).not.toContain('data-login-closed')
  })

  it('带着回去的地址：放进表单；“重新获取”的链接也带着它', async () => {
    const path = await requestCode(env, nextPhone(), '/showcase')
    const page = await (await getPage(env, path)).text()
    expect(page).toContain('<input type="hidden" name="next" value="/showcase"/>')
    expect(page).toContain('<a href="/login?next=%2Fshowcase"')
  })

  it('编号没写、写得不对、或者不存在：404', async () => {
    for (const path of [
      '/login/code',
      '/login/code?id=',
      '/login/code?id=not-an-id',
      `/login/code?id=${crypto.randomUUID()}`,
      "/login/code?id=x'%20OR%20'1'='1"
    ]) {
      const response = await getPage(env, path)
      expect(response.status, path).toBe(404)
      expect(await response.text(), path).toContain('data-block="layouts/ErrorPage"')
    }
  })

  it('已经登录的人打开这一页：直接送到账户页，或者送回原处', async () => {
    const cookie = await signIn(env, nextPhone())
    const path = await requestCode(env, nextPhone(), '/showcase')
    const response = await getPage(env, path, cookie)
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/showcase')
    expect((await getPage(env, '/login/code', cookie)).headers.get('location')).toBe('/me/account')
  })

  it('验证码已经不能用了：不显示表单和验证码，说明原因，给出重新获取的入口', async () => {
    const closedPage = async (path: string): Promise<string> => (await getPage(env, path)).text()
    const idOf = (path: string): string => new URL(path, 'http://localhost').searchParams.get('id') ?? ''

    // 被新的验证码取代
    const phone = nextPhone()
    const revokedPath = await requestCode(env, phone, '/showcase')
    await requestCode(env, phone)
    const revoked = await closedPage(revokedPath)
    expect(revoked).toContain('data-login-closed="revoked"')
    expect(revoked).toContain('这个验证码已经被新的验证码取代。')
    expect(revoked).toContain('<a href="/login?next=%2Fshowcase"')

    // 过期
    const expiredPath = await requestCode(env, nextPhone())
    await env.DB.prepare("UPDATE login_codes SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?")
      .bind(idOf(expiredPath))
      .run()
    const expired = await closedPage(expiredPath)
    expect(expired).toContain('data-login-closed="expired"')
    expect(expired).toContain('这个验证码已经过期。')

    // 已经用过
    const usedPath = await requestCode(env, nextPhone())
    await postForm(env, '/login/code', await readChallenge(env, usedPath))
    const used = await closedPage(usedPath)
    expect(used).toContain('data-login-closed="used"')
    expect(used).toContain('这个验证码已经用过了。')

    for (const page of [revoked, expired, used]) {
      expect(page).not.toContain('data-login-form')
      expect(page).not.toContain('data-simulated-code')
      expect(page).toContain('data-notice="warning"')
      expect(page).toContain('重新获取验证码')
    }
  })
})

describe('POST /login/code 核对验证码并登录', () => {
  it('新号码填对：注册并登录，把登录凭证交给浏览器，跳到账户页并说明刚注册', async () => {
    const phone = nextPhone()
    const challenge = await readChallenge(env, await requestCode(env, phone))
    const response = await postForm(env, '/login/code', challenge)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/me/account?notice=welcome')
    expect(sessionCookieOf(response)).toMatch(/^dc_session=[A-Za-z0-9_-]{43}$/)
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(1)
  })

  it('登录凭证的 Cookie：脚本读不到，别的网站发起的表单提交不带它，30 天后过期', async () => {
    const challenge = await readChallenge(env, await requestCode(env, nextPhone()))
    const before = Date.now()
    const response = await postForm(env, '/login/code', challenge)
    const header = response.headers.get('set-cookie') ?? ''
    expect(header).toContain('HttpOnly')
    expect(header).toContain('SameSite=Lax')
    expect(header).toContain('Path=/')
    expect(header).not.toContain('Domain=')
    const expires = Date.parse(/Expires=([^;]+)/.exec(header)?.[1] ?? '')
    const thirtyDays = 30 * 24 * 60 * 60 * 1000
    expect(expires).toBeGreaterThanOrEqual(before + thirtyDays - 2000)
    expect(expires).toBeLessThanOrEqual(Date.now() + thirtyDays + 2000)
  })

  it('Cookie 的 Secure：经由 https 到达时加，本地 http 时不加', async () => {
    const submit = async (url: string, headers: Record<string, string>): Promise<string> => {
      const challenge = await readChallenge(env, await requestCode(env, nextPhone()))
      const response = await app.request(
        url,
        { method: 'POST', body: new URLSearchParams(challenge), headers },
        env
      )
      expect(response.status, url).toBe(303)
      return response.headers.get('set-cookie') ?? ''
    }
    expect(await submit('/login/code', {})).not.toContain('Secure')
    expect(await submit('https://example.com/login/code', {})).toContain('Secure')
    expect(await submit('/login/code', { 'X-Forwarded-Proto': 'https' })).toContain('Secure')
    expect(await submit('/login/code', { 'X-Forwarded-Proto': 'http' })).not.toContain('Secure')
  })

  it('老号码填对：登录，跳到账户页，不再说“注册成功”', async () => {
    const phone = nextPhone()
    await signIn(env, phone)
    const challenge = await readChallenge(env, await requestCode(env, phone))
    const response = await postForm(env, '/login/code', challenge)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/me/account')
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(1)
  })

  it('带着回去的地址：登录之后回到原处；不安全的地址丢掉，去账户页', async () => {
    const kept = await readChallenge(env, await requestCode(env, nextPhone()))
    const back = await postForm(env, '/login/code', { ...kept, next: '/showcase?tab=model' })
    expect(back.headers.get('location')).toBe('/showcase?tab=model')

    for (const next of ['https://evil.example/', '//evil.example', '/\\evil.example']) {
      const challenge = await readChallenge(env, await requestCode(env, nextPhone()))
      const response = await postForm(env, '/login/code', { ...challenge, next })
      expect(response.status, next).toBe(303)
      expect(response.headers.get('location'), next).toBe('/me/account?notice=welcome')
    }
  })

  it('验证码里带空格：照样认', async () => {
    const challenge = await readChallenge(env, await requestCode(env, nextPhone()))
    const spaced = `${challenge.code.slice(0, 3)} ${challenge.code.slice(3)}`
    expect((await postForm(env, '/login/code', { id: challenge.id, code: spaced })).status).toBe(303)
  })

  it('验证码不对：原页重新显示（422），说明原因，剩余次数少一次，不给登录凭证', async () => {
    const phone = nextPhone()
    const challenge = await readChallenge(env, await requestCode(env, phone, '/showcase'))
    const response = await postForm(env, '/login/code', {
      id: challenge.id,
      code: wrongCodeFor(challenge.code),
      next: '/showcase'
    })
    const page = await response.text()
    expect(response.status).toBe(422)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(page).toContain('验证码不对，请核对后重新填写。')
    expect(page).toContain('还可以试 4 次。')
    expect(page).toContain('aria-invalid="true"')
    expect(page).toContain('<input type="hidden" name="next" value="/showcase"/>')
    expect(page).toContain(`<input type="hidden" name="id" value="${challenge.id}"/>`)
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(0)
  })

  it('验证码的格式不对：原页重新显示（422），不算一次试错', async () => {
    const challenge = await readChallenge(env, await requestCode(env, nextPhone()))
    for (const code of ['', '123', 'abcdef', '1234567']) {
      const response = await postForm(env, '/login/code', { id: challenge.id, code })
      const page = await response.text()
      expect(response.status, code).toBe(422)
      expect(page, code).toContain('验证码是 6 位数字。')
      expect(page, code).toContain('还可以试 5 次。')
    }
    expect((await postForm(env, '/login/code', challenge)).status).toBe(303)
  })

  it('连错 5 次之后：第 5 次的页面已经不再显示表单；之后填对也登录不了', async () => {
    const phone = nextPhone()
    const challenge = await readChallenge(env, await requestCode(env, phone))
    const wrong = { id: challenge.id, code: wrongCodeFor(challenge.code) }
    for (let index = 0; index < 4; index += 1) {
      const page = await (await postForm(env, '/login/code', wrong)).text()
      expect(page, String(index)).toContain(`还可以试 ${4 - index} 次。`)
    }
    const fifth = await postForm(env, '/login/code', wrong)
    const fifthPage = await fifth.text()
    expect(fifth.status).toBe(422)
    expect(fifthPage).toContain('data-login-closed="exhausted"')
    expect(fifthPage).toContain('这个验证码的试错次数已经用完。')
    expect(fifthPage).not.toContain('data-login-form')

    const correct = await postForm(env, '/login/code', challenge)
    expect(correct.status).toBe(422)
    expect(correct.headers.get('set-cookie')).toBeNull()
    expect(await correct.text()).toContain('data-login-closed="exhausted"')
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(0)
  })

  it('一个验证码只能登录一次：再提交一次，不给登录凭证，并说明已经用过', async () => {
    const challenge = await readChallenge(env, await requestCode(env, nextPhone()))
    expect((await postForm(env, '/login/code', challenge)).status).toBe(303)
    const again = await postForm(env, '/login/code', challenge)
    expect(again.status).toBe(422)
    expect(again.headers.get('set-cookie')).toBeNull()
    expect(await again.text()).toContain('data-login-closed="used"')
    expect(await count('SELECT COUNT(*) AS total FROM sessions WHERE login_code_id = ?', challenge.id)).toBe(
      1
    )
  })

  it('编号写得不对、或者不存在：404，不管验证码填的是什么', async () => {
    for (const fields of [
      { id: '', code: '123456' },
      { id: 'not-an-id', code: '123456' },
      { id: crypto.randomUUID(), code: '123456' },
      { id: crypto.randomUUID(), code: 'abc' },
      { code: '123456' }
    ]) {
      const response = await postForm(env, '/login/code', fields as Record<string, string>)
      expect(response.status, JSON.stringify(fields)).toBe(404)
      expect(response.headers.get('set-cookie')).toBeNull()
    }
  })
})

describe('回到原处：从需要登录的页面出发，登录之后回到这一页', () => {
  it('每一步都带着原处走，最后回到账户页，并且真的登录了', async () => {
    const start = await getPage(env, '/me/account')
    expect(start.status).toBe(302)
    const loginPath = start.headers.get('location') ?? ''
    expect(loginPath).toBe('/login?next=%2Fme%2Faccount')

    const loginPage = await (await getPage(env, loginPath)).text()
    expect(loginPage).toContain('<input type="hidden" name="next" value="/me/account"/>')

    const codePath = await requestCode(env, nextPhone(), '/me/account')
    expect(codePath).toMatch(/&next=%2Fme%2Faccount$/)
    const challenge = await readChallenge(env, codePath)

    const signedIn = await postForm(env, '/login/code', { ...challenge, next: '/me/account' })
    expect(signedIn.status).toBe(303)
    expect(signedIn.headers.get('location')).toBe('/me/account')

    const account = await getPage(env, '/me/account', sessionCookieOf(signedIn) ?? '')
    expect(account.status).toBe(200)
    expect(await account.text()).toContain('data-block="auth/AccountSummary"')
  })
})
