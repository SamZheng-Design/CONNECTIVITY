/**
 * 门槛的实测：级别不够时带去登录或认证，并记下原处；够了放行。
 * 用一个只有几条路由的小应用来测，访问者由测试直接指定。
 */
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import type { SubjectLevel } from '../../src/domain/permissions/levels'
import type { AppEnv } from '../../src/platform/env'
import { AppError } from '../../src/platform/errors'
import { GATE_PATHS, requireAction, requireLevel } from '../../src/platform/gate'
import type { Viewer, ViewerSubject } from '../../src/platform/viewer'

/** 一个访问者。actingKind 为 company 时，他本人已实名，当前代表的企业是指定的级别。 */
function viewerAt(level: SubjectLevel, actingKind: 'person' | 'company' = 'person'): Viewer {
  const person: ViewerSubject = {
    id: 'person-1',
    kind: 'person',
    name: '甲',
    level: actingKind === 'person' ? level : 'verified',
    scope: 'owner'
  }
  const company: ViewerSubject = { id: 'company-1', kind: 'company', name: '乙公司', level, scope: 'admin' }
  return {
    accountId: 'account-1',
    sessionId: 'session-1',
    phoneMasked: '138****0000',
    sessionExpiresAt: '2027-01-11T13:30:00.000Z',
    staff: false,
    acting: actingKind === 'person' ? person : company,
    subjects: actingKind === 'person' ? [person] : [person, company]
  }
}

function build(viewer: Viewer | null): Hono<AppEnv> {
  const app = new Hono<AppEnv>()
  app.use('*', async (context, next) => {
    context.set('requestId', 'test-request')
    context.set('viewer', viewer)
    await next()
  })
  app.onError((error, context) =>
    context.json(
      { code: error instanceof AppError ? error.code : 'other', message: error.message },
      error instanceof AppError ? error.status : 500
    )
  )
  app.get('/open', (context) => requireLevel(context, 'visitor') ?? context.text('ok'))
  app.get('/thing', (context) => requireLevel(context, 'verified') ?? context.text('ok'))
  app.post('/thing/submit', (context) => requireLevel(context, 'verified', '/thing') ?? context.text('ok'))
  app.post('/bare', (context) => requireLevel(context, 'verified') ?? context.text('ok'))
  app.get('/sign', (context) => requireLevel(context, 'onboarded') ?? context.text('ok'))
  app.post('/sign/submit', (context) => requireLevel(context, 'onboarded', '/sign') ?? context.text('ok'))
  app.get('/evil', (context) => requireLevel(context, 'verified', '//evil.example/x') ?? context.text('ok'))
  app.get('/create', (context) => requireAction(context, 'project.create') ?? context.text('ok'))
  app.get('/follow', (context) => requireAction(context, 'project.follow') ?? context.text('ok'))
  return app
}

async function go(
  viewer: Viewer | null,
  path: string,
  method = 'GET'
): Promise<{ status: number; location: string | null; body: string }> {
  const response = await build(viewer).request(path, { method })
  return { status: response.status, location: response.headers.get('location'), body: await response.text() }
}

describe('requireLevel', () => {
  it('三个去处：登录、认证、开户。开户也在认证页上办，多带一个参数说明这一趟是来办开户的', () => {
    expect(GATE_PATHS).toEqual({ signIn: '/login', verify: '/verify', onboard: '/verify?step=onboard' })
  })

  it('不要求级别的事，谁都能做', async () => {
    expect((await go(null, '/open')).status).toBe(200)
    expect((await go(viewerAt('registered'), '/open')).status).toBe(200)
  })

  it('没登录：带去登录，并记下原处，连网址参数一起', async () => {
    expect(await go(null, '/thing?tab=2&q=a%20b')).toMatchObject({
      status: 302,
      location: '/login?next=%2Fthing%3Ftab%3D2%26q%3Da%2520b'
    })
  })

  it('已注册、还没实名：带去认证，并记下原处', async () => {
    expect(await go(viewerAt('registered'), '/thing?tab=2')).toMatchObject({
      status: 302,
      location: '/verify?next=%2Fthing%3Ftab%3D2'
    })
  })

  it('已实名、已开户：放行', async () => {
    expect(await go(viewerAt('verified'), '/thing')).toMatchObject({ status: 200, body: 'ok' })
    expect(await go(viewerAt('onboarded'), '/thing')).toMatchObject({ status: 200, body: 'ok' })
  })

  it('看的是当前身份的级别：本人已实名，但现在代表的企业只是已注册，照样被带去认证', async () => {
    expect((await go(viewerAt('registered', 'company'), '/thing')).location).toBe('/verify?next=%2Fthing')
    expect((await go(viewerAt('verified', 'company'), '/thing')).status).toBe(200)
  })

  it('提交表单时：跳转用 303，回去的是表单所在的那一页，不是“提交”这个网址', async () => {
    expect(await go(null, '/thing/submit', 'POST')).toMatchObject({
      status: 303,
      location: '/login?next=%2Fthing'
    })
    expect(await go(viewerAt('registered'), '/thing/submit', 'POST')).toMatchObject({
      status: 303,
      location: '/verify?next=%2Fthing'
    })
    expect((await go(viewerAt('verified'), '/thing/submit', 'POST')).status).toBe(200)
  })

  it('提交表单而没有说回到哪里：不带回去的地址，不把“提交”这个网址记成原处', async () => {
    expect(await go(null, '/bare', 'POST')).toMatchObject({ status: 303, location: '/login' })
    expect(await go(viewerAt('registered'), '/bare', 'POST')).toMatchObject({
      status: 303,
      location: '/verify'
    })
  })

  it('回去的地址不是本站内部的路径时，不带它', async () => {
    expect((await go(viewerAt('registered'), '/evil')).location).toBe('/verify')
    expect((await go(null, '/evil')).location).toBe('/login')
  })

  it('需要“已开户”：没登录先登录，已注册先实名', async () => {
    expect((await go(null, '/sign')).location).toBe('/login?next=%2Fsign')
    expect((await go(viewerAt('registered'), '/sign')).location).toBe('/verify?next=%2Fsign')
    expect((await go(viewerAt('onboarded'), '/sign')).status).toBe(200)
  })

  it('需要“已开户”而只是“已实名”：带去办开户，并记下原处；不是一句“不能做”把人晾在那里', async () => {
    expect(await go(viewerAt('verified'), '/sign')).toMatchObject({
      status: 302,
      location: '/verify?step=onboard&next=%2Fsign'
    })
  })

  it('需要“已开户”的表单：跳转用 303，回去的是表单所在的那一页', async () => {
    expect(await go(viewerAt('verified'), '/sign/submit', 'POST')).toMatchObject({
      status: 303,
      location: '/verify?step=onboard&next=%2Fsign'
    })
    expect((await go(viewerAt('onboarded'), '/sign/submit', 'POST')).status).toBe(200)
  })
})

describe('requireAction', () => {
  it('动作要求的级别取自动作清单：发起项目要已实名，关注项目只要已注册', async () => {
    expect((await go(null, '/create')).location).toBe('/login?next=%2Fcreate')
    expect((await go(viewerAt('registered'), '/create')).location).toBe('/verify?next=%2Fcreate')
    expect((await go(viewerAt('verified'), '/create')).status).toBe(200)
    expect((await go(null, '/follow')).location).toBe('/login?next=%2Ffollow')
    expect((await go(viewerAt('registered'), '/follow')).status).toBe(200)
  })
})
