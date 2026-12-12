/**
 * 认证功能的业务流程 · 审核这一侧。数据库是 wrangler 在本机启动的真实 D1，表结构来自迁移文件。
 *
 * 要紧的几条：通过一份申请时，改状态、升级别、两条操作记录是一批，要么全有要么全无；
 * 自己提交的不能自己审；一个证件只能认证一个身份；同时来两次审核只成一次；不是运营人员什么都做不了。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  approveRequest,
  countReviewQueue,
  getReviewItem,
  listReviewQueue,
  rejectRequest,
  REVIEW_LIST_LIMIT
} from '../../../src/features/verification/review.service'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import { maskIdNumber } from '../../../src/features/verification/schema'
import {
  submitCompanyVerification,
  submitPersonVerification
} from '../../../src/features/verification/service'
import type { Operation } from '../../../src/platform/operation'
import { listAuditRecords } from '../../../src/platform/repo'
import type { AuditRecord } from '../../../src/platform/repo'
import type { Viewer } from '../../../src/platform/viewer'
import { getIdentityProvider } from '../../../src/providers/identity'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { addCompanyAndSwitch, signInStaff, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let database: D1Database
let staff: Viewer
let secondStaff: Viewer
const provider = getIdentityProvider()

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staff = await viewerFor(env, await signInStaff(env, '13300000001'))
  secondStaff = await viewerFor(env, await signInStaff(env, '13300000002'))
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
  const phone = `135${String(phoneCounter).padStart(8, '0')}`
  const cookie = await signIn(env, phone)
  return { phone, cookie, viewer: await viewerFor(env, cookie) }
}

/** 提交一份个人实名，返回申请的编号。 */
async function submitPerson(
  viewer: Viewer,
  legalName = '张三',
  idNumber = sampleIdNumber(),
  seconds = 0
): Promise<string> {
  const result = await submitPersonVerification(
    database,
    provider,
    viewer,
    { legalName, idNumber, returnTo: null },
    at(seconds)
  )
  if (result.status !== 'submitted') {
    throw new Error(`提交没有成功：${result.status}`)
  }
  return result.requestId
}

let companyCounter = 0
/** 一个已经实名的人添加一家企业、切换过去并提交企业认证。 */
async function submitCompany(
  person: Person,
  creditCode = sampleCreditCode()
): Promise<{ requestId: string; viewer: Viewer; name: string }> {
  companyCounter += 1
  const name = `审核测试企业第${companyCounter}号`
  await addCompanyAndSwitch(env, person.phone, person.cookie, name)
  const viewer = await viewerFor(env, person.cookie)
  const result = await submitCompanyVerification(
    database,
    provider,
    viewer,
    { creditCode, legalRepresentative: '李四', returnTo: null },
    at()
  )
  if (result.status !== 'submitted') {
    throw new Error(`提交企业认证没有成功：${result.status}`)
  }
  return { requestId: result.requestId, viewer, name }
}

type RequestRecord = {
  status: string
  review_id: string | null
  reviewed_by_account_id: string | null
  reviewed_at: string | null
  review_note: string | null
}

async function requestRow(id: string): Promise<RequestRecord> {
  const row = await database
    .prepare(
      'SELECT status, review_id, reviewed_by_account_id, reviewed_at, review_note FROM verification_requests WHERE id = ?'
    )
    .bind(id)
    .first<RequestRecord>()
  if (row === null) {
    throw new Error(`没有这份申请：${id}`)
  }
  return row
}

async function subjectRow(id: string): Promise<{ name: string; level: string; updated_at: string }> {
  const row = await database
    .prepare('SELECT name, level, updated_at FROM subjects WHERE id = ?')
    .bind(id)
    .first<{ name: string; level: string; updated_at: string }>()
  if (row === null) {
    throw new Error(`没有这个身份：${id}`)
  }
  return row
}

/** 一份申请身上的操作记录，只留动作的名字。 */
async function requestActions(id: string): Promise<string[]> {
  return (await listAuditRecords(database, 'verification_request', id)).map((record) => record.action)
}

/** 一个身份身上“级别变了”的操作记录。 */
async function levelChanges(subjectId: string): Promise<AuditRecord[]> {
  return (await listAuditRecords(database, 'subject', subjectId)).filter(
    (record) => record.action === 'subject.level_changed'
  )
}

describe('待审核和审过的申请', () => {
  it('一份申请都没有：三个状态都是 0，列表是空的', async () => {
    const empty = await createMigratedDatabase()
    try {
      expect(await countReviewQueue(empty.database)).toEqual({ pending: 0, approved: 0, rejected: 0 })
      expect(await listReviewQueue(empty.database, 'pending', staff)).toEqual([])
    } finally {
      await empty.dispose()
    }
  })

  it('审核的人看到的一份申请：申请内容，加上身份现在的名称和级别、提交人打了码的手机号', async () => {
    const person = await newPerson()
    const idNumber = sampleIdNumber()
    const id = await submitPerson(person.viewer, '王小明', idNumber)
    const item = await getReviewItem(database, id, staff)
    expect(item).toMatchObject({
      id,
      subjectId: person.viewer.acting.id,
      kind: 'person',
      status: 'pending',
      legalName: '王小明',
      documentDisplay: maskIdNumber(idNumber),
      legalRepresentative: null,
      providerOutcome: 'needs_review',
      subjectName: person.viewer.acting.name,
      subjectLevel: 'registered',
      submitterPhoneMasked: `${person.phone.slice(0, 3)}****${person.phone.slice(-4)}`,
      ownSubmission: false,
      reviewedAt: null,
      reviewNote: null
    })
    // 审核的人也拿不到证件号码的原文。
    expect(JSON.stringify(item)).not.toContain(idNumber)
  })

  it('待审核的先来的排前面；审过的最近审的排前面；数目跟着变', async () => {
    const fresh = await createMigratedDatabase()
    const freshEnv: TestEnv = { DB: fresh.database }
    try {
      const reviewer = await viewerFor(freshEnv, await signInStaff(freshEnv, '13300000009'))
      const ids: string[] = []
      for (let index = 0; index < 3; index += 1) {
        const viewer = await viewerFor(freshEnv, await signIn(freshEnv, `1350000010${index}`))
        const result = await submitPersonVerification(
          fresh.database,
          provider,
          viewer,
          { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null },
          at(index * 10)
        )
        ids.push(result.status === 'submitted' ? result.requestId : '')
      }
      const [first = '', second = '', third = ''] = ids
      expect(await countReviewQueue(fresh.database)).toEqual({ pending: 3, approved: 0, rejected: 0 })
      expect((await listReviewQueue(fresh.database, 'pending', reviewer)).map((item) => item.id)).toEqual(ids)

      // 先驳回第三份，再驳回第一份：已驳回的列表里，后审的第一份排在前面。
      expect(await rejectRequest(fresh.database, reviewer, third, '照片不清楚', at(100))).toEqual({
        status: 'done'
      })
      expect(await rejectRequest(fresh.database, reviewer, first, '姓名对不上', at(200))).toEqual({
        status: 'done'
      })
      expect(await approveRequest(fresh.database, reviewer, second, null, at(300))).toEqual({
        status: 'done'
      })

      expect(await countReviewQueue(fresh.database)).toEqual({ pending: 0, approved: 1, rejected: 2 })
      expect(await listReviewQueue(fresh.database, 'pending', reviewer)).toEqual([])
      expect((await listReviewQueue(fresh.database, 'rejected', reviewer)).map((item) => item.id)).toEqual([
        first,
        third
      ])
      const approved = await listReviewQueue(fresh.database, 'approved', reviewer)
      expect(approved.map((item) => item.id)).toEqual([second])
      expect(approved[0]).toMatchObject({ status: 'approved', subjectLevel: 'verified', subjectName: '张三' })
    } finally {
      await fresh.dispose()
    }
  })

  it(`一页最多列 ${REVIEW_LIST_LIMIT} 份：多出来的不列，但数目照实数`, async () => {
    const fresh = await createMigratedDatabase()
    const freshEnv: TestEnv = { DB: fresh.database }
    try {
      const reviewer = await viewerFor(freshEnv, await signInStaff(freshEnv, '13300000009'))
      const viewer = await viewerFor(freshEnv, await signIn(freshEnv, '13500000200'))
      const total = REVIEW_LIST_LIMIT + 3
      const statement = fresh.database.prepare(
        `INSERT INTO verification_requests
           (id, subject_id, kind, status, legal_name, document_display, document_hash, provider_name,
            provider_outcome, submitted_by_account_id, submitted_at,
            review_id, reviewed_by_account_id, reviewed_at, review_note)
         VALUES (?, ?, 'person', 'rejected', '张三', '110105********0011', ?, 'simulated',
                 'needs_review', ?, ?, ?, ?, ?, '资料不清楚')`
      )
      const rows = Array.from({ length: total }, (_, index) => {
        const stamp = new Date(BASE + index * 1000).toISOString()
        return statement.bind(
          `bulk-${index}`,
          viewer.acting.id,
          `hash-${index}`,
          viewer.accountId,
          stamp,
          `review-${index}`,
          reviewer.accountId,
          stamp
        )
      })
      await fresh.database.batch(rows)

      const listed = await listReviewQueue(fresh.database, 'rejected', reviewer)
      expect(listed).toHaveLength(REVIEW_LIST_LIMIT)
      expect(listed[0]?.id).toBe(`bulk-${total - 1}`)
      expect((await countReviewQueue(fresh.database)).rejected).toBe(total)
    } finally {
      await fresh.dispose()
    }
  })

  it('自己提交的那一份标着“是自己的”', async () => {
    const id = await submitPerson(secondStaff)
    expect((await getReviewItem(database, id, secondStaff))?.ownSubmission).toBe(true)
    expect((await getReviewItem(database, id, staff))?.ownSubmission).toBe(false)
    const mine = (await listReviewQueue(database, 'pending', secondStaff)).find((item) => item.id === id)
    expect(mine?.ownSubmission).toBe(true)
    // 收尾：由另一位运营人员驳回，免得影响后面的用例。
    expect(await rejectRequest(database, staff, id, '测试收尾', at())).toEqual({ status: 'done' })
  })

  it('不是运营人员：列表是空的，按编号也取不到', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    expect(person.viewer.staff).toBe(false)
    expect(await listReviewQueue(database, 'pending', person.viewer)).toEqual([])
    expect(await getReviewItem(database, id, person.viewer)).toBeNull()
    expect(await getReviewItem(database, id, staff)).not.toBeNull()
  })

  it('没有这份申请：取不到', async () => {
    expect(await getReviewItem(database, crypto.randomUUID(), staff)).toBeNull()
  })

  it('数据库里出现约定之外的值：级别不对时报错，不带着坏数据往下走；状态不对的那些不计数', async () => {
    const broken = await createMigratedDatabase()
    const brokenEnv: TestEnv = { DB: broken.database }
    try {
      const reviewer = await viewerFor(brokenEnv, await signInStaff(brokenEnv, '13300000009'))
      const viewer = await viewerFor(brokenEnv, await signIn(brokenEnv, '13500000300'))
      const submitted = await submitPersonVerification(
        broken.database,
        provider,
        viewer,
        { legalName: '张三', idNumber: sampleIdNumber(), returnTo: null },
        at()
      )
      const id = submitted.status === 'submitted' ? submitted.requestId : ''
      // 正常情况下数据库的约束不让这样的值写进去。这里临时放开约束，模拟数据坏了。
      await broken.database.batch([
        broken.database.prepare('PRAGMA ignore_check_constraints = ON'),
        broken.database.prepare("UPDATE subjects SET level = 'platinum' WHERE id = ?").bind(viewer.acting.id)
      ])
      await expect(getReviewItem(broken.database, id, reviewer)).rejects.toThrow(
        `认证申请 ${id} 所属身份的级别不合约定：platinum`
      )
      await expect(listReviewQueue(broken.database, 'pending', reviewer)).rejects.toThrow('级别不合约定')

      await broken.database.batch([
        broken.database.prepare('PRAGMA ignore_check_constraints = ON'),
        broken.database.prepare("UPDATE verification_requests SET status = 'archived' WHERE id = ?").bind(id)
      ])
      expect(await countReviewQueue(broken.database)).toEqual({ pending: 0, approved: 0, rejected: 0 })
    } finally {
      await broken.dispose()
    }
  })
})

describe('approveRequest 通过', () => {
  it('个人实名：申请变成已通过并带着这次审核的痕迹；身份升为已实名，称呼换成认证的姓名', async () => {
    const person = await newPerson()
    const before = await subjectRow(person.viewer.acting.id)
    expect(before).toMatchObject({ level: 'registered', name: `用户${person.phone.slice(-4)}` })
    const id = await submitPerson(person.viewer, '王小明')
    const operation = at(60)

    expect(await approveRequest(database, staff, id, '证件核对无误', operation)).toEqual({ status: 'done' })

    const request = await requestRow(id)
    expect(request).toMatchObject({
      status: 'approved',
      reviewed_by_account_id: staff.accountId,
      reviewed_at: operation.now.toISOString(),
      review_note: '证件核对无误'
    })
    expect(request.review_id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await subjectRow(person.viewer.acting.id)).toEqual({
      level: 'verified',
      name: '王小明',
      updated_at: operation.now.toISOString()
    })

    // 这个人下一次请求认出来的就是已实名、叫认证的姓名。
    const after = await viewerFor(env, person.cookie)
    expect(after.acting).toMatchObject({ level: 'verified', name: '王小明' })
  })

  it('留两条操作记录：申请被通过、身份的级别变了；都记着是谁、哪一次请求、哪一次审核', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    const operation = at(60)
    await approveRequest(database, staff, id, null, operation)
    const reviewId = (await requestRow(id)).review_id

    const onRequest = await listAuditRecords(database, 'verification_request', id)
    expect(onRequest.map((record) => record.action)).toEqual([
      'verification.submitted',
      'verification.approved'
    ])
    expect(onRequest[1]).toMatchObject({
      accountId: staff.accountId,
      subjectId: person.viewer.acting.id,
      requestId: operation.requestId,
      occurredAt: operation.now.toISOString(),
      detail: { kind: 'person', reviewId }
    })

    const changes = await levelChanges(person.viewer.acting.id)
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({
      accountId: staff.accountId,
      subjectId: person.viewer.acting.id,
      requestId: operation.requestId,
      detail: { from: 'registered', to: 'verified', verificationRequestId: id }
    })
    // 操作记录里没有姓名。
    expect(JSON.stringify([...onRequest, ...changes])).not.toContain('张三')
  })

  it('备注可以没有：存成空', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    expect(await approveRequest(database, staff, id, null, at())).toEqual({ status: 'done' })
    expect((await requestRow(id)).review_note).toBeNull()
  })

  it('企业认证：企业升为已实名，名称不变；提交人的个人身份不受影响', async () => {
    const person = await newPerson()
    await approveRequest(database, staff, await submitPerson(person.viewer, '赵六'), null, at())
    const personSubjectId = person.viewer.acting.id
    const company = await submitCompany(person)

    expect(await approveRequest(database, staff, company.requestId, null, at())).toEqual({ status: 'done' })

    expect(await subjectRow(company.viewer.acting.id)).toMatchObject({
      level: 'verified',
      name: company.name
    })
    expect(await subjectRow(personSubjectId)).toMatchObject({ level: 'verified', name: '赵六' })
    expect(await requestActions(company.requestId)).toEqual([
      'verification.submitted',
      'verification.approved'
    ])
    const changes = await levelChanges(company.viewer.acting.id)
    expect(changes).toHaveLength(1)
    expect(changes[0]?.detail).toMatchObject({ verificationRequestId: company.requestId })
    const records = await listAuditRecords(database, 'verification_request', company.requestId)
    expect(records[1]?.detail).toMatchObject({ kind: 'company' })
  })

  it('不是运营人员：什么都不变，也不留操作记录', async () => {
    const person = await newPerson()
    const other = await newPerson()
    const id = await submitPerson(person.viewer)
    expect(await approveRequest(database, other.viewer, id, null, at())).toEqual({ status: 'not_staff' })
    // 自己也不行。
    expect(await approveRequest(database, person.viewer, id, null, at())).toEqual({ status: 'not_staff' })
    expect((await requestRow(id)).status).toBe('pending')
    expect((await subjectRow(person.viewer.acting.id)).level).toBe('registered')
    expect(await requestActions(id)).toEqual(['verification.submitted'])
  })

  it('没有这份申请', async () => {
    expect(await approveRequest(database, staff, crypto.randomUUID(), null, at())).toEqual({
      status: 'not_found'
    })
  })

  it('已经审过的不能再审：通过过的、驳回过的都一样，第二次什么都不变', async () => {
    const approved = await newPerson()
    const approvedId = await submitPerson(approved.viewer)
    await approveRequest(database, staff, approvedId, '第一次', at())
    const afterFirst = await requestRow(approvedId)
    expect(await approveRequest(database, secondStaff, approvedId, '第二次', at(5))).toEqual({
      status: 'already_reviewed'
    })
    expect(await requestRow(approvedId)).toEqual(afterFirst)
    expect(await levelChanges(approved.viewer.acting.id)).toHaveLength(1)

    const rejected = await newPerson()
    const rejectedId = await submitPerson(rejected.viewer)
    await rejectRequest(database, staff, rejectedId, '资料不清楚', at())
    expect(await approveRequest(database, secondStaff, rejectedId, null, at(5))).toEqual({
      status: 'already_reviewed'
    })
    expect((await requestRow(rejectedId)).status).toBe('rejected')
    expect((await subjectRow(rejected.viewer.acting.id)).level).toBe('registered')
  })

  it('自己提交的不能自己审：运营人员也不例外；换一位运营人员就可以', async () => {
    const id = await submitPerson(staff, '运营甲')
    expect(await approveRequest(database, staff, id, null, at())).toEqual({ status: 'own_request' })
    expect((await requestRow(id)).status).toBe('pending')
    expect((await subjectRow(staff.acting.id)).level).toBe('registered')
    expect(await requestActions(id)).toEqual(['verification.submitted'])

    expect(await approveRequest(database, secondStaff, id, null, at())).toEqual({ status: 'done' })
    expect((await subjectRow(staff.acting.id)).level).toBe('verified')
  })

  it('一个证件只能认证一个身份：两个人交了同一个号码，先通过的算数，后面那份不能通过，只能驳回', async () => {
    const first = await newPerson()
    const second = await newPerson()
    const idNumber = sampleIdNumber()
    const firstId = await submitPerson(first.viewer, '张三', idNumber)
    const secondId = await submitPerson(second.viewer, '张三', idNumber)

    expect(await approveRequest(database, staff, firstId, null, at())).toEqual({ status: 'done' })
    expect(await approveRequest(database, staff, secondId, null, at())).toEqual({ status: 'document_taken' })

    expect((await requestRow(secondId)).status).toBe('pending')
    expect((await subjectRow(second.viewer.acting.id)).level).toBe('registered')
    expect(await requestActions(secondId)).toEqual(['verification.submitted'])
    expect(await levelChanges(second.viewer.acting.id)).toEqual([])

    expect(await rejectRequest(database, staff, secondId, '这个证件已经认证过另一个身份', at())).toEqual({
      status: 'done'
    })
  })

  it('同时来两次通过：只成一次，操作记录也只有一套', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    const results = await Promise.all([
      approveRequest(database, staff, id, '甲通过', at()),
      approveRequest(database, secondStaff, id, '乙通过', at())
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['already_reviewed', 'done'])

    const request = await requestRow(id)
    const winner = results[0]?.status === 'done' ? staff : secondStaff
    expect(request).toMatchObject({ status: 'approved', reviewed_by_account_id: winner.accountId })
    const onRequest = await listAuditRecords(database, 'verification_request', id)
    expect(onRequest.map((record) => record.action)).toEqual([
      'verification.submitted',
      'verification.approved'
    ])
    expect(onRequest[1]).toMatchObject({
      accountId: winner.accountId,
      detail: { reviewId: request.review_id }
    })
    const changes = await levelChanges(person.viewer.acting.id)
    expect(changes).toHaveLength(1)
    expect(changes[0]?.accountId).toBe(winner.accountId)
  })

  it('同时来一次通过、一次驳回：只有一个算数，级别和操作记录都跟着算数的那一个', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    const [approved, rejected] = await Promise.all([
      approveRequest(database, staff, id, null, at()),
      rejectRequest(database, secondStaff, id, '资料不清楚', at())
    ])
    expect([approved.status, rejected.status].sort()).toEqual(['already_reviewed', 'done'])

    const request = await requestRow(id)
    const actions = await requestActions(id)
    const changes = await levelChanges(person.viewer.acting.id)
    if (approved.status === 'done') {
      expect(request.status).toBe('approved')
      expect(actions).toEqual(['verification.submitted', 'verification.approved'])
      expect(changes).toHaveLength(1)
      expect((await subjectRow(person.viewer.acting.id)).level).toBe('verified')
    } else {
      expect(request.status).toBe('rejected')
      expect(actions).toEqual(['verification.submitted', 'verification.rejected'])
      expect(changes).toEqual([])
      expect((await subjectRow(person.viewer.acting.id)).level).toBe('registered')
    }
  })
})

describe('rejectRequest 驳回', () => {
  it('申请变成已驳回并记着原因；身份的级别和称呼都不变；留一条操作记录', async () => {
    const person = await newPerson()
    const before = await subjectRow(person.viewer.acting.id)
    const id = await submitPerson(person.viewer, '王小明')
    const operation = at(60)

    expect(await rejectRequest(database, staff, id, '姓名与证件不一致', operation)).toEqual({
      status: 'done'
    })

    const request = await requestRow(id)
    expect(request).toMatchObject({
      status: 'rejected',
      reviewed_by_account_id: staff.accountId,
      reviewed_at: operation.now.toISOString(),
      review_note: '姓名与证件不一致'
    })
    expect(await subjectRow(person.viewer.acting.id)).toEqual(before)

    const records = await listAuditRecords(database, 'verification_request', id)
    expect(records.map((record) => record.action)).toEqual([
      'verification.submitted',
      'verification.rejected'
    ])
    expect(records[1]).toMatchObject({
      accountId: staff.accountId,
      subjectId: person.viewer.acting.id,
      requestId: operation.requestId,
      detail: { kind: 'person', reviewId: request.review_id }
    })
    // 驳回的原因是写给申请人看的，不进操作记录。
    expect(JSON.stringify(records)).not.toContain('姓名与证件不一致')
    expect(await levelChanges(person.viewer.acting.id)).toEqual([])
  })

  it('被驳回之后可以改了资料再交，再交的那一份可以通过', async () => {
    const person = await newPerson()
    const first = await submitPerson(person.viewer, '王小明')
    await rejectRequest(database, staff, first, '姓名与证件不一致', at(1))
    const second = await submitPerson(person.viewer, '王晓明', sampleIdNumber(), 2)
    expect(await approveRequest(database, staff, second, null, at(3))).toEqual({ status: 'done' })
    expect((await requestRow(first)).status).toBe('rejected')
    expect(await subjectRow(person.viewer.acting.id)).toMatchObject({ level: 'verified', name: '王晓明' })
  })

  it('不是运营人员、没有这份申请、已经审过、是自己提交的：各说各的，什么都不变', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    expect(await rejectRequest(database, person.viewer, id, '随便写写', at())).toEqual({
      status: 'not_staff'
    })
    expect(await rejectRequest(database, staff, crypto.randomUUID(), '随便写写', at())).toEqual({
      status: 'not_found'
    })
    expect((await requestRow(id)).status).toBe('pending')

    await approveRequest(database, staff, id, null, at())
    expect(await rejectRequest(database, secondStaff, id, '想改主意', at())).toEqual({
      status: 'already_reviewed'
    })
    expect((await requestRow(id)).status).toBe('approved')
    expect((await subjectRow(person.viewer.acting.id)).level).toBe('verified')

    const own = await submitPerson(secondStaff, '运营乙', sampleIdNumber(), 5)
    expect(await rejectRequest(database, secondStaff, own, '自己驳回自己', at())).toEqual({
      status: 'own_request'
    })
    expect((await requestRow(own)).status).toBe('pending')
    expect(await requestActions(own)).toEqual(['verification.submitted'])
  })

  it('同时来两次驳回：只成一次，操作记录只有一条', async () => {
    const person = await newPerson()
    const id = await submitPerson(person.viewer)
    const results = await Promise.all([
      rejectRequest(database, staff, id, '甲的原因', at()),
      rejectRequest(database, secondStaff, id, '乙的原因', at())
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['already_reviewed', 'done'])
    const request = await requestRow(id)
    expect(request.review_note).toBe(results[0]?.status === 'done' ? '甲的原因' : '乙的原因')
    expect(await requestActions(id)).toEqual(['verification.submitted', 'verification.rejected'])
  })
})
