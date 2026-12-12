/**
 * 账户功能业务流程的实测 · 登录与会话。
 *
 * 用的是 wrangler 在本机启动的真实 D1，表结构来自迁移文件。时间由测试指定，不依赖真实时钟。
 * 这里直接调用业务流程；从网址进来的整条路在 routes.test.ts 和 account-routes.test.ts 里。
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  LOGIN_CODE_MAX_ATTEMPTS,
  LOGIN_CODE_TTL_SECONDS,
  LOGIN_CODE_WINDOW_LIMIT,
  LOGIN_CODE_WINDOW_SECONDS,
  SESSION_TTL_SECONDS
} from '../../../src/features/auth/schema'
import {
  defaultPersonName,
  getLoginChallenge,
  requestLoginCode,
  resolveViewer,
  signOut,
  switchIdentity,
  verifyLoginCode
} from '../../../src/features/auth/service'
import { addCompany } from '../../../src/features/auth/subjects.service'
import { sha256Hex } from '../../../src/platform/crypto'
import type { Operation } from '../../../src/platform/operation'
import { listAuditRecords } from '../../../src/platform/repo'
import type { Viewer } from '../../../src/platform/viewer'
import type { SmsProvider } from '../../../src/providers/sms'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'

let testDatabase: TestDatabase
let database: D1Database

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
})

afterAll(async () => {
  await testDatabase.dispose()
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** 测试里的“现在”。各个时刻都写成比它晚多少秒。 */
const BASE = new Date('2026-12-12T13:30:00.000Z')
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function moment(seconds = 0): Date {
  return new Date(BASE.getTime() + seconds * 1000)
}

let requestCounter = 0
/** 一次写入操作的环境。每次的请求编号都不同。 */
function at(seconds = 0): Operation {
  requestCounter += 1
  return { requestId: `request-${requestCounter}`, now: moment(seconds) }
}

let phoneCounter = 0
/** 每个测试用自己的手机号，互不干扰（请求次数的上限是按手机号算的）。 */
function nextPhone(): string {
  phoneCounter += 1
  return `138${String(phoneCounter).padStart(8, '0')}`
}

/** 一个把发出去的验证码记下来的短信服务。 */
function capturingProvider(simulated: boolean): {
  provider: SmsProvider
  sent: { phone: string; code: string }[]
} {
  const sent: { phone: string; code: string }[] = []
  return {
    sent,
    provider: {
      name: simulated ? 'capture-simulated' : 'capture-real',
      simulated,
      sendLoginCode(phone, code) {
        sent.push({ phone, code })
        return Promise.resolve()
      }
    }
  }
}

/** 给一个手机号发验证码，返回它的编号和验证码原文。 */
async function issue(phone: string, seconds = 0): Promise<{ id: string; code: string }> {
  const { provider, sent } = capturingProvider(true)
  const result = await requestLoginCode(database, provider, phone, at(seconds))
  const code = sent[0]?.code
  if (result.status !== 'sent' || code === undefined) {
    throw new Error(`验证码没有发出：${result.status}`)
  }
  return { id: result.loginCodeId, code }
}

/** 一个肯定不对的验证码。 */
function wrongCodeFor(code: string): string {
  return code === '000000' ? '000001' : '000000'
}

/** 走完登录，返回登录凭证和认出来的访问者。 */
async function signInDirect(phone: string, seconds = 0): Promise<{ token: string; viewer: Viewer }> {
  const { id, code } = await issue(phone, seconds)
  const result = await verifyLoginCode(database, { loginCodeId: id, code }, at(seconds))
  if (result.status !== 'signed_in') {
    throw new Error(`登录没有成功：${result.status}`)
  }
  const viewer = await resolveViewer(database, result.token, moment(seconds))
  if (viewer === null) {
    throw new Error('登录之后认不出访问者')
  }
  return { token: result.token, viewer }
}

async function first<Row>(sql: string, ...values: (string | number)[]): Promise<Row | null> {
  return database
    .prepare(sql)
    .bind(...values)
    .first<Row>()
}

async function count(sql: string, ...values: (string | number)[]): Promise<number> {
  return (await first<{ total: number }>(sql, ...values))?.total ?? -1
}

type CodeRow = {
  id: string
  phone: string
  code_hash: string
  simulated_code: string | null
  created_at: string
  expires_at: string
  attempts: number
  consumed_at: string | null
  consumed_session_id: string | null
  revoked_at: string | null
}

function codeRow(id: string): Promise<CodeRow | null> {
  return first<CodeRow>('SELECT * FROM login_codes WHERE id = ?', id)
}

describe('defaultPersonName', () => {
  it('“用户”加手机号后四位', () => {
    expect(defaultPersonName('13800001234')).toBe('用户1234')
  })
})

describe('请求验证码', () => {
  it('发出去：存下一个 10 分钟内有效的验证码，短信服务收到手机号和 6 位数字', async () => {
    const phone = nextPhone()
    const { provider, sent } = capturingProvider(true)
    const result = await requestLoginCode(database, provider, phone, at())
    expect(result.status).toBe('sent')
    if (result.status !== 'sent') {
      return
    }
    expect(result.loginCodeId).toMatch(UUID_PATTERN)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.phone).toBe(phone)
    expect(sent[0]?.code).toMatch(/^\d{6}$/)

    const row = await codeRow(result.loginCodeId)
    expect(row).toMatchObject({
      phone,
      created_at: '2026-12-12T13:30:00.000Z',
      expires_at: '2026-12-12T13:40:00.000Z',
      attempts: 0,
      consumed_at: null,
      consumed_session_id: null,
      revoked_at: null
    })
  })

  it('数据库里只存验证码的摘要，而且摘要把验证码的编号一起算了进去', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const row = await codeRow(id)
    expect(row?.code_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(row?.code_hash).toBe(await sha256Hex(`${id}:${code}`))
    expect(row?.code_hash).not.toBe(await sha256Hex(code))
  })

  it('短信是模拟的：另存一份验证码原文供页面显示', async () => {
    const { id, code } = await issue(nextPhone())
    expect((await codeRow(id))?.simulated_code).toBe(code)
    expect((await getLoginChallenge(database, id, moment()))?.simulatedCode).toBe(code)
  })

  it('短信是真实的：数据库里没有验证码原文，页面也拿不到', async () => {
    const { provider, sent } = capturingProvider(false)
    const result = await requestLoginCode(database, provider, nextPhone(), at())
    if (result.status !== 'sent') {
      throw new Error('验证码没有发出')
    }
    const row = await codeRow(result.loginCodeId)
    expect(row?.simulated_code).toBeNull()
    expect(JSON.stringify(row)).not.toContain(sent[0]?.code ?? '没有验证码')
    expect((await getLoginChallenge(database, result.loginCodeId, moment()))?.simulatedCode).toBeNull()
  })

  it('记一条操作记录：手机号是打了码的，写明短信服务和是否模拟，不含验证码', async () => {
    const phone = nextPhone()
    const { provider, sent } = capturingProvider(true)
    const operation = at()
    const result = await requestLoginCode(database, provider, phone, operation)
    if (result.status !== 'sent') {
      throw new Error('验证码没有发出')
    }
    const records = await listAuditRecords(database, 'login_code', result.loginCodeId)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      action: 'login_code.requested',
      accountId: null,
      subjectId: null,
      requestId: operation.requestId,
      occurredAt: '2026-12-12T13:30:00.000Z',
      detail: {
        phone: `${phone.slice(0, 3)}****${phone.slice(-4)}`,
        provider: 'capture-simulated',
        simulated: true
      }
    })
    expect(JSON.stringify(records)).not.toContain(phone)
    expect(JSON.stringify(records[0]?.detail)).not.toContain(sent[0]?.code ?? '没有验证码')
  })

  it('同一个手机号同一时间只有最新的一个有效：再请求一次，上一个就作废', async () => {
    const phone = nextPhone()
    const older = await issue(phone, 0)
    const newer = await issue(phone, 30)
    expect((await codeRow(older.id))?.revoked_at).toBe('2026-12-12T13:30:30.000Z')
    expect((await codeRow(newer.id))?.revoked_at).toBeNull()
    expect((await getLoginChallenge(database, older.id, moment(30)))?.state).toBe('revoked')
    expect((await getLoginChallenge(database, newer.id, moment(30)))?.state).toBe('open')
  })

  it('别的手机号的验证码不受影响', async () => {
    const mine = await issue(nextPhone())
    await issue(nextPhone())
    expect((await codeRow(mine.id))?.revoked_at).toBeNull()
  })

  it('请求得太频繁：10 分钟内第 6 次被拒绝，什么都不写，也不发短信', async () => {
    const phone = nextPhone()
    const issued: { id: string; code: string }[] = []
    for (let index = 0; index < LOGIN_CODE_WINDOW_LIMIT; index += 1) {
      issued.push(await issue(phone, index))
    }
    const { provider, sent } = capturingProvider(true)
    const result = await requestLoginCode(database, provider, phone, at(LOGIN_CODE_WINDOW_LIMIT))
    expect(result).toEqual({ status: 'rate_limited' })
    expect(sent).toEqual([])
    expect(await count('SELECT COUNT(*) AS total FROM login_codes WHERE phone = ?', phone)).toBe(
      LOGIN_CODE_WINDOW_LIMIT
    )
    expect(
      await count(
        "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'login_code.requested' AND detail LIKE ?",
        `%${phone.slice(0, 3)}****${phone.slice(-4)}%`
      )
    ).toBe(LOGIN_CODE_WINDOW_LIMIT)
  })

  it('被拒绝时，之前拿到的最后一个验证码仍然有效，照样可以登录', async () => {
    const phone = nextPhone()
    let last = await issue(phone, 0)
    for (let index = 1; index < LOGIN_CODE_WINDOW_LIMIT; index += 1) {
      last = await issue(phone, index)
    }
    const limited = await requestLoginCode(database, capturingProvider(true).provider, phone, at(10))
    expect(limited.status).toBe('rate_limited')
    expect((await codeRow(last.id))?.revoked_at).toBeNull()
    const verified = await verifyLoginCode(database, { loginCodeId: last.id, code: last.code }, at(11))
    expect(verified.status).toBe('signed_in')
  })

  it('次数按最近 10 分钟算：最早的那一次满 10 分钟之后，又可以请求了', async () => {
    const phone = nextPhone()
    for (let index = 0; index < LOGIN_CODE_WINDOW_LIMIT; index += 1) {
      await issue(phone, index)
    }
    const provider = capturingProvider(true).provider
    const justBefore = await requestLoginCode(database, provider, phone, at(LOGIN_CODE_WINDOW_SECONDS - 1))
    expect(justBefore.status).toBe('rate_limited')
    const justAfter = await requestLoginCode(database, provider, phone, at(LOGIN_CODE_WINDOW_SECONDS))
    expect(justAfter.status).toBe('sent')
  })

  it('同时来的多个请求不能一起越过上限', async () => {
    const phone = nextPhone()
    const results = await Promise.all(
      Array.from({ length: LOGIN_CODE_WINDOW_LIMIT + 4 }, () =>
        requestLoginCode(database, capturingProvider(true).provider, phone, at())
      )
    )
    expect(results.filter((result) => result.status === 'sent')).toHaveLength(LOGIN_CODE_WINDOW_LIMIT)
    expect(results.filter((result) => result.status === 'rate_limited')).toHaveLength(4)
    expect(await count('SELECT COUNT(*) AS total FROM login_codes WHERE phone = ?', phone)).toBe(
      LOGIN_CODE_WINDOW_LIMIT
    )
    // 不管谁先谁后，最后有效的至多一个。
    expect(
      await count(
        'SELECT COUNT(*) AS total FROM login_codes WHERE phone = ? AND revoked_at IS NULL AND consumed_at IS NULL',
        phone
      )
    ).toBeLessThanOrEqual(1)
  })

  it('短信没发出去：照实返回，这个验证码作废，并记下来', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const phone = nextPhone()
    const failing: SmsProvider = {
      name: 'failing',
      simulated: true,
      sendLoginCode: () => Promise.reject(new Error('短信网关超时'))
    }
    const operation = at()
    const result = await requestLoginCode(database, failing, phone, operation)
    expect(result).toEqual({ status: 'send_failed' })

    const row = await first<CodeRow>('SELECT * FROM login_codes WHERE phone = ?', phone)
    expect(row?.revoked_at).toBe('2026-12-12T13:30:00.000Z')
    expect((await getLoginChallenge(database, row?.id ?? '', moment()))?.state).toBe('revoked')

    const records = await listAuditRecords(database, 'login_code', row?.id ?? '')
    expect(records.map((record) => record.action)).toEqual(['login_code.requested', 'login_code.send_failed'])
    expect(records[1]?.detail).toEqual({ provider: 'failing' })

    expect(logged).toHaveBeenCalledOnce()
    expect(logged.mock.calls[0]?.[0]).toBe(`[${operation.requestId}] 验证码没有发出去`)
    expect((logged.mock.calls[0]?.[1] as Error).message).toBe('短信网关超时')
  })

  it('短信没发出去的那个验证码不能用来登录', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const phone = nextPhone()
    let leaked = ''
    const failing: SmsProvider = {
      name: 'failing',
      simulated: true,
      sendLoginCode: (_phone, code) => {
        leaked = code
        return Promise.reject(new Error('短信网关超时'))
      }
    }
    await requestLoginCode(database, failing, phone, at())
    const row = await first<CodeRow>('SELECT * FROM login_codes WHERE phone = ?', phone)
    const result = await verifyLoginCode(database, { loginCodeId: row?.id ?? '', code: leaked }, at(1))
    expect(result).toEqual({ status: 'closed', state: 'revoked' })
  })
})

describe('验证码现在的状态', () => {
  it('编号不存在：没有', async () => {
    expect(await getLoginChallenge(database, crypto.randomUUID(), moment())).toBeNull()
  })

  it('还能用：手机号打了码，可以试 5 次', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    expect(await getLoginChallenge(database, id, moment(5))).toEqual({
      id,
      phoneMasked: `${phone.slice(0, 3)}****${phone.slice(-4)}`,
      state: 'open',
      attemptsLeft: LOGIN_CODE_MAX_ATTEMPTS,
      simulatedCode: code
    })
  })

  it('过期：到第 10 分钟整就不能用了，页面也不再显示验证码', async () => {
    const { id } = await issue(nextPhone())
    expect((await getLoginChallenge(database, id, moment(LOGIN_CODE_TTL_SECONDS - 1)))?.state).toBe('open')
    const expired = await getLoginChallenge(database, id, moment(LOGIN_CODE_TTL_SECONDS))
    expect(expired?.state).toBe('expired')
    expect(expired?.simulatedCode).toBeNull()
  })

  it('试错一次之后，剩余次数少一次', async () => {
    const { id, code } = await issue(nextPhone())
    await verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, at(1))
    expect((await getLoginChallenge(database, id, moment(2)))?.attemptsLeft).toBe(LOGIN_CODE_MAX_ATTEMPTS - 1)
  })
})

describe('核对验证码并登录', () => {
  it('新号码：自动注册，建账户、个人身份、会话；返回登录凭证', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const result = await verifyLoginCode(database, { loginCodeId: id, code }, at(20))
    expect(result.status).toBe('signed_in')
    if (result.status !== 'signed_in') {
      return
    }
    expect(result.created).toBe(true)
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(result.expiresAt.toISOString()).toBe(moment(20 + SESSION_TTL_SECONDS).toISOString())

    const account = await first<{ id: string; created_at: string }>(
      'SELECT id, created_at FROM accounts WHERE phone = ?',
      phone
    )
    expect(account?.id).toMatch(UUID_PATTERN)
    expect(account?.created_at).toBe('2026-12-12T13:30:20.000Z')

    const subject = await first<Record<string, unknown>>(
      'SELECT * FROM subjects WHERE owner_account_id = ?',
      account?.id ?? ''
    )
    expect(subject).toMatchObject({
      kind: 'person',
      name: `用户${phone.slice(-4)}`,
      level: 'registered',
      owner_account_id: account?.id,
      created_by_account_id: account?.id
    })

    const session = await first<Record<string, unknown>>('SELECT * FROM sessions WHERE login_code_id = ?', id)
    expect(session).toMatchObject({
      account_id: account?.id,
      acting_subject_id: subject?.id,
      created_at: '2026-12-12T13:30:20.000Z',
      expires_at: moment(20 + SESSION_TTL_SECONDS).toISOString(),
      revoked_at: null
    })
  })

  it('数据库里只存登录凭证的摘要，凭证原文哪里都没有', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const result = await verifyLoginCode(database, { loginCodeId: id, code }, at())
    if (result.status !== 'signed_in') {
      throw new Error('登录没有成功')
    }
    const session = await first<Record<string, unknown>>('SELECT * FROM sessions WHERE login_code_id = ?', id)
    expect(session?.token_hash).toBe(await sha256Hex(result.token))
    expect(JSON.stringify(session)).not.toContain(result.token)
    expect(
      await count('SELECT COUNT(*) AS total FROM audit_logs WHERE detail LIKE ?', `%${result.token}%`)
    ).toBe(0)
  })

  it('验证码被用掉，并记下它换成了哪个会话', async () => {
    const { id, code } = await issue(nextPhone())
    await verifyLoginCode(database, { loginCodeId: id, code }, at(7))
    const row = await codeRow(id)
    const session = await first<{ id: string }>('SELECT id FROM sessions WHERE login_code_id = ?', id)
    expect(row?.consumed_at).toBe('2026-12-12T13:30:07.000Z')
    expect(row?.consumed_session_id).toBe(session?.id)
    expect(row?.attempts).toBe(1)
  })

  it('新号码登录的操作记录：建账户、建个人身份、开始会话，各一条，都带着同一个请求编号', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const operation = at(3)
    await verifyLoginCode(database, { loginCodeId: id, code }, operation)
    const account = await first<{ id: string }>('SELECT id FROM accounts WHERE phone = ?', phone)
    const subject = await first<{ id: string }>(
      'SELECT id FROM subjects WHERE owner_account_id = ?',
      account?.id ?? ''
    )
    const session = await first<{ id: string }>('SELECT id FROM sessions WHERE login_code_id = ?', id)

    const actor = { accountId: account?.id, subjectId: subject?.id, requestId: operation.requestId }
    expect(await listAuditRecords(database, 'account', account?.id ?? '')).toMatchObject([
      { ...actor, action: 'account.created', detail: { phone: `${phone.slice(0, 3)}****${phone.slice(-4)}` } }
    ])
    expect(await listAuditRecords(database, 'subject', subject?.id ?? '')).toMatchObject([
      { ...actor, action: 'subject.created', detail: { kind: 'person', name: `用户${phone.slice(-4)}` } }
    ])
    expect(await listAuditRecords(database, 'session', session?.id ?? '')).toMatchObject([
      { ...actor, action: 'session.started', detail: { loginCodeId: id } }
    ])
  })

  it('老号码：不重复建账户和个人身份，只新开一个会话；操作记录只有“开始会话”', async () => {
    const phone = nextPhone()
    const firstTime = await signInDirect(phone, 0)
    const again = await issue(phone, 60)
    const result = await verifyLoginCode(database, { loginCodeId: again.id, code: again.code }, at(61))
    expect(result.status).toBe('signed_in')
    if (result.status !== 'signed_in') {
      return
    }
    expect(result.created).toBe(false)
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(1)
    expect(
      await count(
        'SELECT COUNT(*) AS total FROM subjects WHERE owner_account_id = ?',
        firstTime.viewer.accountId
      )
    ).toBe(1)
    expect(
      await count('SELECT COUNT(*) AS total FROM sessions WHERE account_id = ?', firstTime.viewer.accountId)
    ).toBe(2)
    expect(await listAuditRecords(database, 'account', firstTime.viewer.accountId)).toHaveLength(1)

    const second = await resolveViewer(database, result.token, moment(61))
    expect(second?.accountId).toBe(firstTime.viewer.accountId)
    expect(second?.acting.id).toBe(firstTime.viewer.acting.id)
    expect(second?.sessionId).not.toBe(firstTime.viewer.sessionId)
  })

  it('老号码改过称呼之后再登录：称呼不会被改回默认的', async () => {
    const phone = nextPhone()
    const { viewer } = await signInDirect(phone, 0)
    await database
      .prepare("UPDATE subjects SET name = '改过的称呼' WHERE id = ?")
      .bind(viewer.acting.id)
      .run()
    const again = await signInDirect(phone, 60)
    expect(again.viewer.acting.name).toBe('改过的称呼')
  })

  it('验证码不对：不登录，什么都不建；告诉他还能试几次，并记一条', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const operation = at(1)
    const result = await verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, operation)
    expect(result).toEqual({ status: 'wrong_code', attemptsLeft: LOGIN_CODE_MAX_ATTEMPTS - 1 })

    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(0)
    expect(await count('SELECT COUNT(*) AS total FROM sessions WHERE login_code_id = ?', id)).toBe(0)
    const row = await codeRow(id)
    expect(row).toMatchObject({ attempts: 1, consumed_at: null, consumed_session_id: null })

    const records = await listAuditRecords(database, 'login_code', id)
    expect(records.map((record) => record.action)).toEqual(['login_code.requested', 'login_code.rejected'])
    expect(records[1]).toMatchObject({
      accountId: null,
      subjectId: null,
      requestId: operation.requestId,
      detail: { attempt: 1 }
    })
  })

  it('错了之后填对：照样登录', async () => {
    const { id, code } = await issue(nextPhone())
    await verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, at(1))
    const result = await verifyLoginCode(database, { loginCodeId: id, code }, at(2))
    expect(result.status).toBe('signed_in')
    expect((await codeRow(id))?.attempts).toBe(2)
  })

  it('连错 5 次：剩余次数依次是 4、3、2、1、0；之后即使填对也不行', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const left: number[] = []
    for (let index = 0; index < LOGIN_CODE_MAX_ATTEMPTS; index += 1) {
      const result = await verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, at(index))
      if (result.status === 'wrong_code') {
        left.push(result.attemptsLeft)
      }
    }
    expect(left).toEqual([4, 3, 2, 1, 0])

    const challenge = await getLoginChallenge(database, id, moment(10))
    expect(challenge).toMatchObject({ state: 'exhausted', attemptsLeft: 0, simulatedCode: null })

    const correct = await verifyLoginCode(database, { loginCodeId: id, code }, at(11))
    expect(correct).toEqual({ status: 'closed', state: 'exhausted' })
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(0)
    expect((await codeRow(id))?.attempts).toBe(LOGIN_CODE_MAX_ATTEMPTS)

    const actions = (await listAuditRecords(database, 'login_code', id)).map((record) => record.action)
    expect(actions.filter((action) => action === 'login_code.rejected')).toHaveLength(LOGIN_CODE_MAX_ATTEMPTS)
  })

  it('第 5 次才填对：可以登录', async () => {
    const { id, code } = await issue(nextPhone())
    for (let index = 0; index < LOGIN_CODE_MAX_ATTEMPTS - 1; index += 1) {
      await verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, at(index))
    }
    const result = await verifyLoginCode(database, { loginCodeId: id, code }, at(9))
    expect(result.status).toBe('signed_in')
  })

  it('过期：到第 10 分钟整，填对也不行；差一秒还可以', async () => {
    const lateOne = await issue(nextPhone())
    expect(
      await verifyLoginCode(
        database,
        { loginCodeId: lateOne.id, code: lateOne.code },
        at(LOGIN_CODE_TTL_SECONDS)
      )
    ).toEqual({ status: 'closed', state: 'expired' })
    expect((await codeRow(lateOne.id))?.attempts).toBe(0)

    const inTime = await issue(nextPhone())
    const result = await verifyLoginCode(
      database,
      { loginCodeId: inTime.id, code: inTime.code },
      at(LOGIN_CODE_TTL_SECONDS - 1)
    )
    expect(result.status).toBe('signed_in')
  })

  it('被新的验证码取代：旧的填对也不行，新的可以', async () => {
    const phone = nextPhone()
    const older = await issue(phone, 0)
    const newer = await issue(phone, 10)
    expect(await verifyLoginCode(database, { loginCodeId: older.id, code: older.code }, at(11))).toEqual({
      status: 'closed',
      state: 'revoked'
    })
    expect(
      (await verifyLoginCode(database, { loginCodeId: newer.id, code: newer.code }, at(12))).status
    ).toBe('signed_in')
  })

  it('一个验证码只能登录一次：再用一次不行，也不会多出一个会话', async () => {
    const { id, code } = await issue(nextPhone())
    expect((await verifyLoginCode(database, { loginCodeId: id, code }, at(1))).status).toBe('signed_in')
    expect(await verifyLoginCode(database, { loginCodeId: id, code }, at(2))).toEqual({
      status: 'closed',
      state: 'used'
    })
    expect(await count('SELECT COUNT(*) AS total FROM sessions WHERE login_code_id = ?', id)).toBe(1)
  })

  it('编号不存在：没有这个验证码', async () => {
    expect(
      await verifyLoginCode(database, { loginCodeId: crypto.randomUUID(), code: '123456' }, at())
    ).toEqual({
      status: 'not_found'
    })
  })

  it('这个验证码的摘要配不上别的验证码：拿甲的验证码去试乙的编号，不行', async () => {
    const mine = await issue(nextPhone())
    const theirs = await issue(nextPhone())
    if (mine.code === theirs.code) {
      return
    }
    const result = await verifyLoginCode(database, { loginCodeId: theirs.id, code: mine.code }, at(1))
    expect(result.status).toBe('wrong_code')
  })
})

describe('记不上尝试时怎么说原因', () => {
  it('重新读的时候这个验证码读不到了：按一开始读到的样子说，而不是崩溃', async () => {
    // 这种情况在真实数据库里不会出现（验证码从不删除），所以用一个按顺序应答的假数据库来走这条路：
    // 第一次读到一个已经过期的验证码；记尝试时记不上；再读一次时读不到。
    const answers: unknown[] = [
      {
        id: 'code-gone',
        phone: '13800000000',
        simulated_code: null,
        created_at: '2026-12-12T13:00:00.000Z',
        expires_at: '2026-12-12T13:10:00.000Z',
        attempts: 0,
        consumed_at: null,
        revoked_at: null
      },
      null,
      null
    ]
    const statement = { bind: () => statement, first: () => Promise.resolve(answers.shift() ?? null) }
    const vanishing = { prepare: () => statement } as unknown as D1Database
    expect(await verifyLoginCode(vanishing, { loginCodeId: 'code-gone', code: '123456' }, at())).toEqual({
      status: 'closed',
      state: 'expired'
    })
    expect(answers).toEqual([])
  })
})

describe('同时来的请求', () => {
  it('同一个正确的验证码同时提交两次：只有一次登录成功，另一次被告知已经用过', async () => {
    const phone = nextPhone()
    const { id, code } = await issue(phone)
    const results = await Promise.all([
      verifyLoginCode(database, { loginCodeId: id, code }, at(1)),
      verifyLoginCode(database, { loginCodeId: id, code }, at(1))
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['closed', 'signed_in'])
    expect(results.find((result) => result.status === 'closed')).toEqual({ status: 'closed', state: 'used' })

    expect(await count('SELECT COUNT(*) AS total FROM sessions WHERE login_code_id = ?', id)).toBe(1)
    expect(await count('SELECT COUNT(*) AS total FROM accounts WHERE phone = ?', phone)).toBe(1)
    const account = await first<{ id: string }>('SELECT id FROM accounts WHERE phone = ?', phone)
    expect(
      await count('SELECT COUNT(*) AS total FROM subjects WHERE owner_account_id = ?', account?.id ?? '')
    ).toBe(1)
    expect(await listAuditRecords(database, 'account', account?.id ?? '')).toHaveLength(1)
  })

  it('同时来 8 次错的：只有 5 次被计数，各自拿到的剩余次数互不相同；其余 3 次被告知次数已用完', async () => {
    const { id, code } = await issue(nextPhone())
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, at(1))
      )
    )
    const left = results.flatMap((result) => (result.status === 'wrong_code' ? [result.attemptsLeft] : []))
    expect([...left].sort()).toEqual([0, 1, 2, 3, 4])
    expect(results.filter((result) => result.status === 'closed')).toEqual(
      Array.from({ length: 3 }, () => ({ status: 'closed', state: 'exhausted' }))
    )
    expect((await codeRow(id))?.attempts).toBe(LOGIN_CODE_MAX_ATTEMPTS)

    const attempts = (await listAuditRecords(database, 'login_code', id))
      .filter((record) => record.action === 'login_code.rejected')
      .map((record) => record.detail.attempt)
    expect([...attempts].sort()).toEqual([1, 2, 3, 4, 5])
  })

  it('4 次错的和 1 次对的同时来：对的那次登录成功', async () => {
    const { id, code } = await issue(nextPhone())
    const results = await Promise.all([
      ...Array.from({ length: 4 }, () =>
        verifyLoginCode(database, { loginCodeId: id, code: wrongCodeFor(code) }, at(1))
      ),
      verifyLoginCode(database, { loginCodeId: id, code }, at(1))
    ])
    expect(results.filter((result) => result.status === 'signed_in')).toHaveLength(1)
    expect(await count('SELECT COUNT(*) AS total FROM sessions WHERE login_code_id = ?', id)).toBe(1)
  })
})

describe('从登录凭证认出访问者', () => {
  it('认得出：账户、会话、打了码的手机号、当前身份、可以代表的全部身份', async () => {
    const phone = nextPhone()
    const { token, viewer } = await signInDirect(phone)
    const session = await first<{ id: string; account_id: string; acting_subject_id: string }>(
      'SELECT id, account_id, acting_subject_id FROM sessions WHERE token_hash = ?',
      await sha256Hex(token)
    )
    const person = {
      id: session?.acting_subject_id,
      kind: 'person',
      name: `用户${phone.slice(-4)}`,
      level: 'registered',
      scope: 'owner'
    }
    expect(viewer).toEqual({
      accountId: session?.account_id,
      sessionId: session?.id,
      phoneMasked: `${phone.slice(0, 3)}****${phone.slice(-4)}`,
      sessionExpiresAt: moment(SESSION_TTL_SECONDS).toISOString(),
      staff: false,
      acting: person,
      subjects: [person]
    })
  })

  it('凭证不对：认不出。差一个字符也不行', async () => {
    const { token } = await signInDirect(nextPhone())
    expect(await resolveViewer(database, 'no-such-token', moment())).toBeNull()
    expect(await resolveViewer(database, '', moment())).toBeNull()
    expect(await resolveViewer(database, `${token}x`, moment())).toBeNull()
    expect(await resolveViewer(database, token.slice(0, -1), moment())).toBeNull()
  })

  it('拿凭证的摘要来冒充凭证：认不出', async () => {
    const { token } = await signInDirect(nextPhone())
    expect(await resolveViewer(database, await sha256Hex(token), moment())).toBeNull()
  })

  it('登录保持 30 天：差一秒还认得出，到点就认不出了', async () => {
    const { token } = await signInDirect(nextPhone())
    expect(await resolveViewer(database, token, moment(SESSION_TTL_SECONDS - 1))).not.toBeNull()
    expect(await resolveViewer(database, token, moment(SESSION_TTL_SECONDS))).toBeNull()
  })

  it('会话里记着的身份已经不能代表了（代表关系被撤销）：退回到个人身份', async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    const added = await addCompany(database, viewer, '被撤销代表关系的企业', at(1))
    if (added.status !== 'created') {
      throw new Error('企业没有添加成功')
    }
    const withCompany = await resolveViewer(database, token, moment(2))
    if (withCompany === null) {
      throw new Error('认不出访问者')
    }
    await switchIdentity(database, withCompany, added.subjectId, at(3))
    expect((await resolveViewer(database, token, moment(4)))?.acting.id).toBe(added.subjectId)

    await database.prepare('DELETE FROM representations WHERE subject_id = ?').bind(added.subjectId).run()
    const after = await resolveViewer(database, token, moment(5))
    expect(after?.acting.id).toBe(viewer.acting.id)
    expect(after?.acting.scope).toBe('owner')
    expect(after?.subjects.map((subject) => subject.id)).toEqual([viewer.acting.id])
  })

  it('账户下一个身份都没有：说明数据坏了，报错而不是装作没登录', async () => {
    const statement = {
      bind: () => statement,
      first: () =>
        Promise.resolve({
          session_id: 'session-broken',
          account_id: 'account-broken',
          acting_subject_id: 'subject-gone',
          phone: '13800000000',
          created_at: '2026-12-12T13:30:00.000Z',
          expires_at: '2027-01-11T13:30:00.000Z'
        }),
      all: () => Promise.resolve({ results: [] })
    }
    const broken = { prepare: () => statement } as unknown as D1Database
    await expect(resolveViewer(broken, 'any-token', moment())).rejects.toThrow(
      '账户 account-broken 没有任何主体'
    )
  })
})

describe('切换身份', () => {
  /** 登录，并添加一家企业。返回带着企业的访问者。 */
  async function signInWithCompany(
    name: string
  ): Promise<{ token: string; viewer: Viewer; companyId: string }> {
    const { token, viewer } = await signInDirect(nextPhone())
    const added = await addCompany(database, viewer, name, at(1))
    const refreshed = await resolveViewer(database, token, moment(2))
    if (added.status !== 'created' || refreshed === null) {
      throw new Error('企业没有添加成功')
    }
    return { token, viewer: refreshed, companyId: added.subjectId }
  }

  it('切换到自己代表的企业：之后认出来的当前身份就是它，并记一条', async () => {
    const { token, viewer, companyId } = await signInWithCompany('切换用的企业甲')
    const operation = at(3)
    expect(await switchIdentity(database, viewer, companyId, operation)).toEqual({ status: 'switched' })

    const after = await resolveViewer(database, token, moment(4))
    expect(after?.acting).toMatchObject({
      id: companyId,
      kind: 'company',
      name: '切换用的企业甲',
      scope: 'admin'
    })

    const records = await listAuditRecords(database, 'session', viewer.sessionId)
    expect(records.map((record) => record.action)).toEqual(['session.started', 'session.identity_switched'])
    expect(records[1]).toMatchObject({
      accountId: viewer.accountId,
      subjectId: companyId,
      requestId: operation.requestId,
      detail: { from: viewer.acting.id, to: companyId }
    })
  })

  it('再切换回个人身份', async () => {
    const { token, viewer, companyId } = await signInWithCompany('切换用的企业乙')
    await switchIdentity(database, viewer, companyId, at(3))
    const asCompany = await resolveViewer(database, token, moment(4))
    if (asCompany === null) {
      throw new Error('认不出访问者')
    }
    const personId = viewer.subjects[0]?.id ?? ''
    expect(await switchIdentity(database, asCompany, personId, at(5))).toEqual({ status: 'switched' })
    expect((await resolveViewer(database, token, moment(6)))?.acting.id).toBe(personId)
  })

  it('要切换到的就是现在的身份：什么都不改，也不记', async () => {
    const { viewer } = await signInWithCompany('切换用的企业丙')
    expect(await switchIdentity(database, viewer, viewer.acting.id, at(3))).toEqual({ status: 'unchanged' })
    expect(await listAuditRecords(database, 'session', viewer.sessionId)).toHaveLength(1)
  })

  it('别人的身份切换不过去：不改，不记', async () => {
    const mine = await signInWithCompany('我的企业')
    const theirs = await signInWithCompany('别人的企业')
    for (const target of [theirs.companyId, theirs.viewer.subjects[0]?.id ?? '', crypto.randomUUID(), '']) {
      expect(await switchIdentity(database, mine.viewer, target, at(3)), target).toEqual({
        status: 'not_allowed'
      })
    }
    expect((await resolveViewer(database, mine.token, moment(4)))?.acting.id).toBe(mine.viewer.acting.id)
    expect(await listAuditRecords(database, 'session', mine.viewer.sessionId)).toHaveLength(1)
  })

  it('只影响这一次登录：同一个账户在另一台设备上的登录，当前身份不变', async () => {
    const phone = nextPhone()
    const laptop = await signInDirect(phone, 0)
    const mobile = await signInDirect(phone, 30)
    const added = await addCompany(database, laptop.viewer, '两台设备的企业', at(31))
    const refreshed = await resolveViewer(database, laptop.token, moment(32))
    if (added.status !== 'created' || refreshed === null) {
      throw new Error('企业没有添加成功')
    }
    await switchIdentity(database, refreshed, added.subjectId, at(33))
    expect((await resolveViewer(database, laptop.token, moment(34)))?.acting.id).toBe(added.subjectId)
    expect((await resolveViewer(database, mobile.token, moment(34)))?.acting.id).toBe(mobile.viewer.acting.id)
  })
})

describe('退出登录', () => {
  it('会话结束，这个登录凭证从此无效，并记一条', async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    const operation = at(50)
    await signOut(database, viewer, operation)

    expect(await resolveViewer(database, token, moment(51))).toBeNull()
    const session = await first<{ revoked_at: string | null }>(
      'SELECT revoked_at FROM sessions WHERE id = ?',
      viewer.sessionId
    )
    expect(session?.revoked_at).toBe('2026-12-12T13:30:50.000Z')

    const records = await listAuditRecords(database, 'session', viewer.sessionId)
    expect(records.map((record) => record.action)).toEqual(['session.started', 'session.ended'])
    expect(records[1]).toMatchObject({
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      requestId: operation.requestId,
      detail: {}
    })
  })

  it('只结束这一次登录：同一个账户的另一次登录不受影响', async () => {
    const phone = nextPhone()
    const laptop = await signInDirect(phone, 0)
    const mobile = await signInDirect(phone, 30)
    await signOut(database, laptop.viewer, at(40))
    expect(await resolveViewer(database, laptop.token, moment(41))).toBeNull()
    expect(await resolveViewer(database, mobile.token, moment(41))).not.toBeNull()
  })

  it('退出两次：第一次结束的时间不会被第二次改掉', async () => {
    const { viewer } = await signInDirect(nextPhone())
    await signOut(database, viewer, at(10))
    await signOut(database, viewer, at(20))
    const session = await first<{ revoked_at: string | null }>(
      'SELECT revoked_at FROM sessions WHERE id = ?',
      viewer.sessionId
    )
    expect(session?.revoked_at).toBe('2026-12-12T13:30:10.000Z')
  })

  it('退出之后可以重新登录，账户还是原来那个', async () => {
    const phone = nextPhone()
    const before = await signInDirect(phone, 0)
    await signOut(database, before.viewer, at(10))
    const after = await signInDirect(phone, 20)
    expect(after.viewer.accountId).toBe(before.viewer.accountId)
    expect(after.viewer.sessionId).not.toBe(before.viewer.sessionId)
  })
})
