/**
 * 认证功能的业务流程 · 申请人这一侧。数据库是 wrangler 在本机启动的真实 D1，表结构来自迁移文件。
 *
 * 要紧的几条：证件号码的原文不进数据库、不进操作记录；一个身份同一时间只有一份待审核的申请，
 * 同时来几个请求也一样；一个证件只能认证一个身份；提交次数有上限。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RequestRow } from '../../../src/features/verification/repo'
import { approveRequest, rejectRequest } from '../../../src/features/verification/review.service'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import {
  creditCodeSchema,
  idNumberSchema,
  VERIFICATION_WINDOW_LIMIT,
  VERIFICATION_WINDOW_SECONDS
} from '../../../src/features/verification/schema'
import {
  getVerificationState,
  levelGuide,
  submitCompanyVerification,
  submitPersonVerification,
  toRequestSummary
} from '../../../src/features/verification/service'
import { parseField } from '../../../src/platform/forms'
import type { Operation } from '../../../src/platform/operation'
import { listAuditRecords } from '../../../src/platform/repo'
import type { Viewer } from '../../../src/platform/viewer'
import { getIdentityProvider } from '../../../src/providers/identity'
import type { IdentityProvider } from '../../../src/providers/identity'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { addCompanyAndSwitch, signInStaff, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let database: D1Database
let staff: Viewer
const provider = getIdentityProvider()

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staff = await viewerFor(env, await signInStaff(env, '13300000001'))
})

afterAll(async () => {
  await testDatabase.dispose()
})

const BASE = Date.now()
let requestCounter = 0
/** 一次操作：发生在基准时刻之后若干秒。 */
function at(seconds = 0): Operation {
  requestCounter += 1
  return { requestId: `request-${requestCounter}`, now: new Date(BASE + seconds * 1000) }
}

type Person = { phone: string; cookie: string; viewer: Viewer }

let phoneCounter = 0
async function newPerson(): Promise<Person> {
  phoneCounter += 1
  const phone = `134${String(phoneCounter).padStart(8, '0')}`
  const cookie = await signIn(env, phone)
  return { phone, cookie, viewer: await viewerFor(env, cookie) }
}

/** 提交个人实名并由运营人员通过，返回实名之后的访问者。 */
async function verify(person: Person, idNumber = sampleIdNumber()): Promise<Viewer> {
  const submitted = await submitPersonVerification(
    database,
    provider,
    person.viewer,
    { legalName: '张三', idNumber, returnTo: null },
    at()
  )
  if (submitted.status !== 'submitted') {
    throw new Error(`提交没有成功：${submitted.status}`)
  }
  expect(await approveRequest(database, staff, submitted.requestId, null, at())).toEqual({ status: 'done' })
  return viewerFor(env, person.cookie)
}

let companyCounter = 0
/** 给一个人添加一家企业并切换过去，返回切换之后的访问者。 */
async function asNewCompany(person: Person): Promise<Viewer> {
  companyCounter += 1
  await addCompanyAndSwitch(env, person.phone, person.cookie, `测试企业第${companyCounter}号`)
  return viewerFor(env, person.cookie)
}

async function requestRow(id: string): Promise<Record<string, unknown>> {
  const row = await database.prepare('SELECT * FROM verification_requests WHERE id = ?').bind(id).first()
  if (row === null) {
    throw new Error(`没有这份申请：${id}`)
  }
  return row
}

async function countRequests(subjectId: string): Promise<number> {
  const row = await database
    .prepare('SELECT COUNT(*) AS total FROM verification_requests WHERE subject_id = ?')
    .bind(subjectId)
    .first<{ total: number }>()
  return row?.total ?? -1
}

describe('levelGuide 级别与能做的事', () => {
  it('三个级别按先后排列，条件与 PRE-SETTING 第 3.3 节一致，能做的事取自动作清单', () => {
    const guide = levelGuide('registered')
    expect(guide.map((step) => step.level)).toEqual(['registered', 'verified', 'onboarded'])
    expect(guide.map((step) => step.label)).toEqual(['已注册', '已实名', '已开户'])
    expect(guide.map((step) => step.condition)).toEqual([
      '手机号验证',
      '个人实名或企业认证通过',
      '电子签和支付机构开户完成'
    ])
    expect(guide[1]?.actions).toEqual([
      '发起项目',
      '确认方案',
      '看 Marketplace 上项目的详情',
      '认购',
      '评价共事过的人'
    ])
    expect(guide[2]?.actions).toEqual(['签约', '出资', '收款'])
  })

  it('标出走到了哪一级：达到的都算达到，只有正好所在的那一级标为当前', () => {
    expect(levelGuide('registered').map((step) => [step.reached, step.current])).toEqual([
      [true, true],
      [false, false],
      [false, false]
    ])
    expect(levelGuide('verified').map((step) => [step.reached, step.current])).toEqual([
      [true, false],
      [true, true],
      [false, false]
    ])
    expect(levelGuide('onboarded').map((step) => [step.reached, step.current])).toEqual([
      [true, false],
      [true, false],
      [true, true]
    ])
  })
})

describe('toRequestSummary', () => {
  const row: RequestRow = {
    id: 'r-1',
    subject_id: 's-1',
    kind: 'person',
    status: 'pending',
    legal_name: '张三',
    document_display: '110105********002X',
    legal_representative: null,
    provider_name: 'simulated',
    provider_outcome: 'needs_review',
    submitted_by_account_id: 'a-1',
    submitted_at: '2026-12-12T13:30:00.000Z',
    reviewed_at: null,
    review_note: null,
    return_to: '/showcase'
  }

  it('逐项对应', () => {
    expect(toRequestSummary(row)).toEqual({
      id: 'r-1',
      subjectId: 's-1',
      kind: 'person',
      status: 'pending',
      legalName: '张三',
      documentDisplay: '110105********002X',
      legalRepresentative: null,
      providerName: 'simulated',
      providerOutcome: 'needs_review',
      submittedByAccountId: 'a-1',
      submittedAt: '2026-12-12T13:30:00.000Z',
      reviewedAt: null,
      reviewNote: null,
      returnTo: '/showcase'
    })
  })

  it('种类、状态、核验结论不是约定的值时报错，不带着坏数据往下走', () => {
    expect(() => toRequestSummary({ ...row, kind: 'robot' })).toThrow('认证申请 r-1 的数据不合约定')
    expect(() => toRequestSummary({ ...row, status: 'done' })).toThrow('认证申请 r-1 的数据不合约定')
    expect(() => toRequestSummary({ ...row, provider_outcome: 'maybe' })).toThrow('数据不合约定')
  })
})

describe('getVerificationState 当前身份的认证状态', () => {
  it('刚注册的人：可以提交，没有申请；核验是模拟的，所以给出示例号码，而且示例号码过得了核对', async () => {
    const person = await newPerson()
    const state = await getVerificationState(database, person.viewer, provider)
    expect(state.block).toBeNull()
    expect(state.latest).toBeNull()
    expect(state.subject).toEqual(person.viewer.acting)
    expect(state.personSubjectId).toBe(person.viewer.acting.id)
    expect(state.simulated).toBe(true)
    expect(state.levels.map((step) => step.current)).toEqual([true, false, false])
    expect(parseField(idNumberSchema, state.samples?.idNumber ?? '').ok).toBe(true)
    expect(parseField(creditCodeSchema, state.samples?.creditCode ?? '').ok).toBe(true)
  })

  it('核验不是模拟的：不给示例号码', async () => {
    const person = await newPerson()
    const state = await getVerificationState(database, person.viewer, { simulated: false })
    expect(state.simulated).toBe(false)
    expect(state.samples).toBeNull()
    expect(state.block).toBeNull()
  })

  it('有一份申请在审核：不能再提交，也不再给示例号码', async () => {
    const person = await newPerson()
    await submitPersonVerification(
      database,
      provider,
      person.viewer,
      { legalName: '张三', idNumber: sampleIdNumber(), returnTo: '/showcase' },
      at()
    )
    const state = await getVerificationState(database, person.viewer, provider)
    expect(state.block).toBe('pending')
    expect(state.latest).toMatchObject({ status: 'pending', kind: 'person', returnTo: '/showcase' })
    expect(state.samples).toBeNull()
  })

  it('已经通过：不能再提交', async () => {
    const person = await newPerson()
    const verified = await verify(person)
    const state = await getVerificationState(database, verified, provider)
    expect(state.block).toBe('verified')
    expect(state.latest?.status).toBe('approved')
    expect(state.levels.map((step) => step.current)).toEqual([false, true, false])
  })

  it('当前身份是企业、本人还没实名：先办个人实名', async () => {
    const person = await newPerson()
    const asCompany = await asNewCompany(person)
    const state = await getVerificationState(database, asCompany, provider)
    expect(state.block).toBe('person_first')
    expect(state.subject.kind).toBe('company')
    expect(state.personSubjectId).toBe(person.viewer.acting.id)
  })

  it('当前身份是企业、本人已实名、是管理员：可以提交', async () => {
    const person = await newPerson()
    await verify(person)
    const state = await getVerificationState(database, await asNewCompany(person), provider)
    expect(state.block).toBeNull()
    expect(state.samples).not.toBeNull()
  })

  it('账户下找不到个人身份（数据坏了才会这样）：不报错，个人身份的编号为空；办企业认证仍然要求先实名', async () => {
    const owner = await newPerson()
    const asCompany = await asNewCompany(owner)
    const broken = {
      ...asCompany,
      subjects: asCompany.subjects.filter((subject) => subject.scope !== 'owner')
    }
    const state = await getVerificationState(database, broken, provider)
    expect(state.personSubjectId).toBeNull()
    expect(state.block).toBe('person_first')
  })

  it('当前身份是企业、访问者只是经办人：不能替它提交', async () => {
    const owner = await newPerson()
    const company = (await asNewCompany(owner)).acting
    const other = await newPerson()
    await database
      .prepare(
        "INSERT INTO representations (id, account_id, subject_id, scope, created_at) VALUES (?, ?, ?, 'operator', ?)"
      )
      .bind(crypto.randomUUID(), other.viewer.accountId, company.id, new Date().toISOString())
      .run()
    const asOperator = { ...(await viewerFor(env, other.cookie)) }
    const acting = asOperator.subjects.find((subject) => subject.id === company.id)
    expect(acting?.scope).toBe('operator')
    const state = await getVerificationState(
      database,
      { ...asOperator, acting: acting ?? asOperator.acting },
      provider
    )
    expect(state.block).toBe('operator')
  })
})

describe('submitPersonVerification 提交个人实名', () => {
  it('存下一份待审核的申请；证件号码的原文不进数据库，只有打了码的写法和摘要', async () => {
    const person = await newPerson()
    const idNumber = sampleIdNumber()
    const result = await submitPersonVerification(
      database,
      provider,
      person.viewer,
      { legalName: '张三', idNumber, returnTo: '/showcase?tab=model' },
      at(5)
    )
    expect(result.status).toBe('submitted')
    const id = result.status === 'submitted' ? result.requestId : ''
    const row = await requestRow(id)
    expect(row).toMatchObject({
      subject_id: person.viewer.acting.id,
      kind: 'person',
      status: 'pending',
      legal_name: '张三',
      document_display: `${idNumber.slice(0, 6)}********${idNumber.slice(-4)}`,
      legal_representative: null,
      provider_name: 'simulated',
      provider_outcome: 'needs_review',
      submitted_by_account_id: person.viewer.accountId,
      submitted_at: new Date(BASE + 5000).toISOString(),
      review_id: null,
      reviewed_at: null,
      return_to: '/showcase?tab=model'
    })
    expect(String(row['document_hash'])).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(row)).not.toContain(idNumber)
    // 这个身份的级别还没变：要等审核。
    expect((await viewerFor(env, person.cookie)).acting.level).toBe('registered')
  })

  it('留一条操作记录，里面没有姓名，也没有证件号码', async () => {
    const person = await newPerson()
    const idNumber = sampleIdNumber()
    const operation = at()
    const result = await submitPersonVerification(
      database,
      provider,
      person.viewer,
      { legalName: '王小明', idNumber, returnTo: null },
      operation
    )
    const id = result.status === 'submitted' ? result.requestId : ''
    const records = await listAuditRecords(database, 'verification_request', id)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      action: 'verification.submitted',
      accountId: person.viewer.accountId,
      subjectId: person.viewer.acting.id,
      requestId: operation.requestId,
      detail: { kind: 'person', provider: 'simulated', simulated: true, outcome: 'needs_review' }
    })
    const everything = JSON.stringify(records)
    expect(everything).not.toContain('王小明')
    expect(everything).not.toContain(idNumber)
    expect(everything).not.toContain(idNumber.slice(6, 14))
    expect((await requestRow(id))['return_to']).toBeNull()
  })

  it('当前身份是企业：不能办个人实名，什么都不写', async () => {
    const person = await newPerson()
    const asCompany = await asNewCompany(person)
    expect(
      await submitPersonVerification(
        database,
        provider,
        asCompany,
        { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null },
        at()
      )
    ).toEqual({ status: 'wrong_identity' })
    expect(await countRequests(asCompany.acting.id)).toBe(0)
    expect(await countRequests(person.viewer.acting.id)).toBe(0)
  })

  it('已经有一份在审核：第二次提交不收', async () => {
    const person = await newPerson()
    const input = { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null }
    expect((await submitPersonVerification(database, provider, person.viewer, input, at())).status).toBe(
      'submitted'
    )
    expect(await submitPersonVerification(database, provider, person.viewer, input, at(1))).toEqual({
      status: 'blocked',
      block: 'pending'
    })
    expect(await countRequests(person.viewer.acting.id)).toBe(1)
  })

  it('已经通过：不能再提交。拿着通过之前的旧访问者来提交也不行', async () => {
    const person = await newPerson()
    const verified = await verify(person)
    const input = { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null }
    expect(await submitPersonVerification(database, provider, verified, input, at())).toEqual({
      status: 'blocked',
      block: 'verified'
    })
    // person.viewer 是通过之前认出来的，里面的级别还是“已注册”。拦它的是数据库里的条件。
    expect(person.viewer.acting.level).toBe('registered')
    expect(await submitPersonVerification(database, provider, person.viewer, input, at())).toEqual({
      status: 'blocked',
      block: 'verified'
    })
    expect(await countRequests(person.viewer.acting.id)).toBe(1)
  })

  it('一个证件只能认证一个身份：已经认证过别人的号码不收；只是别人提交过、还没通过的不算', async () => {
    const first = await newPerson()
    const second = await newPerson()
    const third = await newPerson()
    const idNumber = sampleIdNumber()
    const input = { legalName: '张三', idNumber, returnTo: null }
    // 两个人先后用同一个号码提交，都收下：谁是真的由审核的人判断。
    expect((await submitPersonVerification(database, provider, first.viewer, input, at())).status).toBe(
      'submitted'
    )
    const pending = await submitPersonVerification(database, provider, second.viewer, input, at())
    expect(pending.status).toBe('submitted')
    // 第一个人通过之后，第三个人再用这个号码就不收了。
    const firstRow = await database
      .prepare('SELECT id FROM verification_requests WHERE subject_id = ?')
      .bind(first.viewer.acting.id)
      .first<{ id: string }>()
    expect(await approveRequest(database, staff, firstRow?.id ?? '', null, at())).toEqual({ status: 'done' })
    expect(await submitPersonVerification(database, provider, third.viewer, input, at())).toEqual({
      status: 'document_taken'
    })
    expect(await countRequests(third.viewer.acting.id)).toBe(0)
  })

  it('核验服务联系不上：照样收下申请，记成“联系不上”，由人工审核', async () => {
    const broken: IdentityProvider = {
      name: 'broken',
      simulated: false,
      checkPerson: () => Promise.reject(new Error('服务不可用')),
      checkCompany: () => Promise.reject(new Error('服务不可用'))
    }
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const person = await newPerson()
    const operation = at()
    const result = await submitPersonVerification(
      database,
      broken,
      person.viewer,
      { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null },
      operation
    )
    expect(result.status).toBe('submitted')
    const row = await requestRow(result.status === 'submitted' ? result.requestId : '')
    expect(row).toMatchObject({ provider_name: 'broken', provider_outcome: 'unavailable', status: 'pending' })
    expect(logged).toHaveBeenCalledTimes(1)
    expect(String(logged.mock.calls[0]?.[0])).toContain(operation.requestId)
    logged.mockRestore()
  })

  it('核验服务给了结论：原样记下，申请仍然是待审核，由人决定', async () => {
    const calls: unknown[] = []
    const matching: IdentityProvider = {
      name: 'real-provider',
      simulated: false,
      checkPerson: (input) => {
        calls.push(input)
        return Promise.resolve('mismatched')
      },
      checkCompany: () => Promise.resolve('matched')
    }
    const person = await newPerson()
    const idNumber = sampleIdNumber()
    const result = await submitPersonVerification(
      database,
      matching,
      person.viewer,
      { legalName: '张三', idNumber, returnTo: null },
      at()
    )
    const id = result.status === 'submitted' ? result.requestId : ''
    expect(await requestRow(id)).toMatchObject({
      provider_name: 'real-provider',
      provider_outcome: 'mismatched',
      status: 'pending'
    })
    // 交给核验服务的是号码的原文。
    expect(calls).toEqual([{ legalName: '张三', idNumber }])
    const records = await listAuditRecords(database, 'verification_request', id)
    expect(records[0]?.detail).toMatchObject({ simulated: false, outcome: 'mismatched' })
  })

  it('同一个身份一天最多提交 5 次：被驳回之后可以再交，到了上限就不收；过了一天又可以', async () => {
    const person = await newPerson()
    const input = { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null }
    for (let round = 0; round < VERIFICATION_WINDOW_LIMIT; round += 1) {
      const result = await submitPersonVerification(database, provider, person.viewer, input, at(round * 10))
      expect(result.status, String(round)).toBe('submitted')
      const id = result.status === 'submitted' ? result.requestId : ''
      expect(await rejectRequest(database, staff, id, '资料不清楚', at(round * 10 + 1))).toEqual({
        status: 'done'
      })
    }
    expect(await submitPersonVerification(database, provider, person.viewer, input, at(100))).toEqual({
      status: 'rate_limited'
    })
    expect(await countRequests(person.viewer.acting.id)).toBe(VERIFICATION_WINDOW_LIMIT)
    const nextDay = at(VERIFICATION_WINDOW_SECONDS + 60)
    expect((await submitPersonVerification(database, provider, person.viewer, input, nextDay)).status).toBe(
      'submitted'
    )
  })

  it('核对的时候这个号码还没人用、存的那一刻刚被别人认证掉：不收，告知证件已经被用过', async () => {
    const first = await newPerson()
    const second = await newPerson()
    const idNumber = sampleIdNumber()
    const submitted = await submitPersonVerification(
      database,
      provider,
      first.viewer,
      { legalName: '张三', idNumber, returnTo: null },
      at()
    )
    const firstId = submitted.status === 'submitted' ? submitted.requestId : ''
    // 用一个数据库外壳：第二个人的申请整批提交之前，先把第一个人的申请通过。
    const racing = new Proxy(database, {
      get(target, property) {
        if (property === 'batch') {
          return async (statements: D1PreparedStatement[]) => {
            expect(await approveRequest(target, staff, firstId, null, at())).toEqual({ status: 'done' })
            return target.batch(statements)
          }
        }
        const value: unknown = Reflect.get(target, property)
        return typeof value === 'function' ? value.bind(target) : value
      }
    })
    expect(
      await submitPersonVerification(
        racing,
        provider,
        second.viewer,
        { legalName: '李四', idNumber, returnTo: null },
        at()
      )
    ).toEqual({ status: 'document_taken' })
    expect(await countRequests(second.viewer.acting.id)).toBe(0)
  })

  it('同时来 6 个提交：只收下 1 份，其余的被告知已经有一份在审核', async () => {
    const person = await newPerson()
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        submitPersonVerification(
          database,
          provider,
          person.viewer,
          { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null },
          at()
        )
      )
    )
    expect(results.filter((result) => result.status === 'submitted')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'blocked')).toHaveLength(5)
    for (const result of results) {
      if (result.status === 'blocked') {
        expect(result.block).toBe('pending')
      }
    }
    expect(await countRequests(person.viewer.acting.id)).toBe(1)
    const audits = await database
      .prepare(
        "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'verification.submitted' AND subject_id = ?"
      )
      .bind(person.viewer.acting.id)
      .first<{ total: number }>()
    expect(audits?.total).toBe(1)
  })
})

describe('submitCompanyVerification 提交企业认证', () => {
  const input = (
    creditCode = sampleCreditCode()
  ): { creditCode: string; legalRepresentative: string; returnTo: null } => ({
    creditCode,
    legalRepresentative: '李四',
    returnTo: null
  })

  it('认证的名称就是添加企业时填的名称；统一社会信用代码是公开信息，完整地存', async () => {
    const person = await newPerson()
    await verify(person)
    const asCompany = await asNewCompany(person)
    const creditCode = sampleCreditCode()
    const result = await submitCompanyVerification(database, provider, asCompany, input(creditCode), at())
    expect(result.status).toBe('submitted')
    const id = result.status === 'submitted' ? result.requestId : ''
    expect(await requestRow(id)).toMatchObject({
      subject_id: asCompany.acting.id,
      kind: 'company',
      status: 'pending',
      legal_name: asCompany.acting.name,
      document_display: creditCode,
      legal_representative: '李四',
      submitted_by_account_id: person.viewer.accountId
    })
    const records = await listAuditRecords(database, 'verification_request', id)
    expect(records[0]).toMatchObject({ action: 'verification.submitted', subjectId: asCompany.acting.id })
    expect(records[0]?.detail).toMatchObject({ kind: 'company' })
  })

  it('当前身份是个人：不能办企业认证', async () => {
    const person = await newPerson()
    expect(await submitCompanyVerification(database, provider, person.viewer, input(), at())).toEqual({
      status: 'wrong_identity'
    })
  })

  it('本人还没实名：不收', async () => {
    const person = await newPerson()
    const asCompany = await asNewCompany(person)
    expect(await submitCompanyVerification(database, provider, asCompany, input(), at())).toEqual({
      status: 'blocked',
      block: 'person_first'
    })
    expect(await countRequests(asCompany.acting.id)).toBe(0)
  })

  it('经办人不能替企业提交', async () => {
    const owner = await newPerson()
    const company = (await asNewCompany(owner)).acting
    const other = await newPerson()
    await verify(other)
    await database
      .prepare(
        "INSERT INTO representations (id, account_id, subject_id, scope, created_at) VALUES (?, ?, ?, 'operator', ?)"
      )
      .bind(crypto.randomUUID(), other.viewer.accountId, company.id, new Date().toISOString())
      .run()
    const viewer = await viewerFor(env, other.cookie)
    const acting = viewer.subjects.find((subject) => subject.id === company.id)
    expect(
      await submitCompanyVerification(
        database,
        provider,
        { ...viewer, acting: acting ?? viewer.acting },
        input(),
        at()
      )
    ).toEqual({ status: 'blocked', block: 'operator' })
    expect(await countRequests(company.id)).toBe(0)
  })

  it('一个统一社会信用代码只能认证一家企业', async () => {
    const person = await newPerson()
    await verify(person)
    const creditCode = sampleCreditCode()
    const first = await asNewCompany(person)
    const submitted = await submitCompanyVerification(database, provider, first, input(creditCode), at())
    const id = submitted.status === 'submitted' ? submitted.requestId : ''
    expect(await approveRequest(database, staff, id, null, at())).toEqual({ status: 'done' })
    const second = await asNewCompany(person)
    expect(await submitCompanyVerification(database, provider, second, input(creditCode), at())).toEqual({
      status: 'document_taken'
    })
  })

  it('身份证号码和信用代码碰巧写法相同也不会互相占用：摘要里算进了种类', async () => {
    const person = await newPerson()
    const sameText = sampleCreditCode()
    const asPerson = await submitPersonVerification(
      database,
      provider,
      person.viewer,
      { legalName: '张三', idNumber: sameText, returnTo: null },
      at()
    )
    const personRow = await requestRow(asPerson.status === 'submitted' ? asPerson.requestId : '')
    const other = await newPerson()
    await verify(other)
    const asCompany = await submitCompanyVerification(
      database,
      provider,
      await asNewCompany(other),
      input(sameText),
      at()
    )
    const companyRow = await requestRow(asCompany.status === 'submitted' ? asCompany.requestId : '')
    expect(personRow['document_hash']).not.toBe(companyRow['document_hash'])
  })
})

describe('数据库里的约束', () => {
  async function insert(overrides: Record<string, string | null>): Promise<unknown> {
    const person = await newPerson()
    const base: Record<string, string | null> = {
      id: crypto.randomUUID(),
      subject_id: person.viewer.acting.id,
      kind: 'person',
      status: 'pending',
      legal_name: '张三',
      document_display: '110105********0000',
      document_hash: crypto.randomUUID(),
      legal_representative: null,
      provider_name: 'simulated',
      provider_outcome: 'needs_review',
      submitted_by_account_id: person.viewer.accountId,
      submitted_at: new Date().toISOString(),
      review_id: null,
      reviewed_by_account_id: null,
      reviewed_at: null,
      review_note: null,
      ...overrides
    }
    const columns = Object.keys(base)
    return database
      .prepare(
        `INSERT INTO verification_requests (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
      )
      .bind(...Object.values(base))
      .run()
  }

  it('合规的一行存得下', async () => {
    await expect(insert({})).resolves.toBeDefined()
  })

  it('种类、状态、核验结论只能是约定的值', async () => {
    await expect(insert({ kind: 'robot' })).rejects.toThrow()
    await expect(insert({ status: 'done' })).rejects.toThrow()
    await expect(insert({ provider_outcome: 'maybe' })).rejects.toThrow()
  })

  it('企业认证必须有法定代表人，个人实名不能有', async () => {
    await expect(insert({ kind: 'company' })).rejects.toThrow()
    await expect(insert({ legal_representative: '李四' })).rejects.toThrow()
  })

  it('待审核的申请不能带着审核的痕迹；审过的申请这几项必须齐全；驳回必须有原因', async () => {
    await expect(insert({ review_id: 'x' })).rejects.toThrow()
    await expect(insert({ status: 'approved' })).rejects.toThrow()
    await expect(
      insert({ status: 'approved', review_id: 'x', reviewed_at: new Date().toISOString() })
    ).rejects.toThrow()
    await expect(
      insert({
        status: 'rejected',
        review_id: 'x',
        reviewed_by_account_id: staff.accountId,
        reviewed_at: new Date().toISOString()
      })
    ).rejects.toThrow()
  })

  it('一个身份同一时间只有一份待审核的申请：绕过程序直接写第二份，数据库拒绝', async () => {
    const person = await newPerson()
    const direct = (): Promise<unknown> =>
      database
        .prepare(
          `INSERT INTO verification_requests
             (id, subject_id, kind, status, legal_name, document_display, document_hash,
              provider_name, provider_outcome, submitted_by_account_id, submitted_at)
           VALUES (?, ?, 'person', 'pending', '张三', 'x', ?, 'simulated', 'needs_review', ?, ?)`
        )
        .bind(
          crypto.randomUUID(),
          person.viewer.acting.id,
          crypto.randomUUID(),
          person.viewer.accountId,
          new Date().toISOString()
        )
        .run()
    await direct()
    await expect(direct()).rejects.toThrow()
  })
})
