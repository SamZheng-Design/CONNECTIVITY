/**
 * 测试用的登录辅助：走一遍真实的登录流程，拿到浏览器会带上的登录凭证。
 *
 * 不绕过任何环节：请求验证码 → 打开第二步的页面读出模拟显示的验证码 → 提交验证码 → 取出 Cookie。
 * 所以用它登录成功，本身就说明登录流程是通的。
 */
import app from '../../src/index'
import type { Bindings } from '../../src/platform/env'

/** 发请求时带上的运行环境。 */
export type TestEnv = Pick<Bindings, 'DB'>

/** 把表单各项写成请求正文。 */
export function formBody(fields: Record<string, string>): URLSearchParams {
  return new URLSearchParams(fields)
}

/** 以表单方式提交。cookie 不传时是没登录的访问者。 */
export function postForm(
  env: TestEnv,
  path: string,
  fields: Record<string, string>,
  cookie?: string
): Promise<Response> {
  return Promise.resolve(
    app.request(
      path,
      { method: 'POST', body: formBody(fields), headers: cookie === undefined ? {} : { cookie } },
      env
    )
  )
}

/** 打开一个页面。cookie 不传时是没登录的访问者。 */
export function getPage(env: TestEnv, path: string, cookie?: string): Promise<Response> {
  return Promise.resolve(app.request(path, { headers: cookie === undefined ? {} : { cookie } }, env))
}

/** 请求一个验证码，返回第二步页面的网址（带验证码的编号）。 */
export async function requestCode(env: TestEnv, phone: string, next?: string): Promise<string> {
  const response = await postForm(env, '/login', next === undefined ? { phone } : { phone, next })
  const location = response.headers.get('location')
  if (response.status !== 303 || location === null) {
    throw new Error(`请求验证码没有成功：${response.status}`)
  }
  return location
}

/** 从第二步的页面上读出验证码的编号和模拟显示的验证码。 */
export async function readChallenge(
  env: TestEnv,
  codePagePath: string
): Promise<{ id: string; code: string }> {
  const page = await (await getPage(env, codePagePath)).text()
  const id = /name="id" value="([^"]+)"/.exec(page)?.[1]
  const code = /data-simulated-code[^>]*>(\d+)</.exec(page)?.[1]
  if (id === undefined || code === undefined) {
    throw new Error('第二步的页面上没有找到验证码')
  }
  return { id, code }
}

/** 从响应里取出登录凭证，写成请求头 cookie 的样子。没有时返回 null。 */
export function sessionCookieOf(response: Response): string | null {
  const header = response.headers.get('set-cookie')
  const match = header === null ? null : /dc_session=([^;]+)/.exec(header)
  return match === null || match[1] === '' ? null : `dc_session=${match[1] ?? ''}`
}

/**
 * 用一个手机号登录（第一次用这个号码就是注册）。
 * @returns 之后的请求要带上的 cookie
 */
export async function signIn(env: TestEnv, phone: string): Promise<string> {
  const challenge = await readChallenge(env, await requestCode(env, phone))
  const response = await postForm(env, '/login/code', challenge)
  const cookie = sessionCookieOf(response)
  if (response.status !== 303 || cookie === null) {
    throw new Error(`登录没有成功：${response.status}`)
  }
  return cookie
}
