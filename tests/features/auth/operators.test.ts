/**
 * 账户功能业务流程的实测 · 企业的代表名单、授权经办人、撤销经办人。
 * 数据库是 wrangler 在本机启动的真实 D1，表结构来自迁移文件。
 *
 * 要紧的几条：只有管理员能授权和撤销；企业要先通过认证，被授权的人要先实名；
 * 经办人有上限，同时来几个请求也超不过；撤销之后对方立刻不能再代表这家企业。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  authorizeOperator,
  listRepresentatives,
  MAX_OPERATORS_PER_COMPANY,
  revokeOperator
} from '../../../src/features/auth/subjects.service'
import { sampleCreditCode, sampleIdNumber } from '../../../src/features/verification/samples'
import type { Operation } from '../../../src/platform/operation'
import { listAuditRecords } from '../../../src/platform/repo'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import {
  addCompanyAndSwitch,
  addVerifiedCompany,
  signInStaff,
  signInVerifiedPerson,
  viewerFor
} from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let database: D1Database
let staffCookie: string

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13300000001')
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

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `132${String(phoneCounter).padStart(8, '0')}`
}

function masked(phone: string): string {
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`
}

type Person = { phone: string; cookie: string }

/** 注册一个人并走完个人实名。 */
async function verifiedPerson(legalName = '张三'): Promise<Person> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
  return { phone, cookie }
}

/** 注册一个人，不实名。 */
async function plainPerson(): Promise<Person> {
  const phone = nextPhone()
  return { phone, cookie: await signIn(env, phone) }
}

type Company = { admin: Person; id: string; name: string; viewer: Viewer }

let companyCounter = 0
/** 一个已经实名的人添加一家企业并走完企业认证。返回的访问者正代表着这家企业，是它的管理员。 */
async function verifiedCompany(adminName = '管理员甲'): Promise<Company> {
  companyCounter += 1
  const admin = await verifiedPerson(adminName)
  const name = `经办人测试企业第${companyCounter}号`
  const id = await addVerifiedCompany(env, admin.phone, admin.cookie, staffCookie, {
    name,
    creditCode: sampleCreditCode()
  })
  return { admin, id, name, viewer: await viewerFor(env, admin.cookie) }
}

/** 不经过页面，直接在库里放一个已经实名的账户。用来凑满经办人的上限。 */
async function seedVerifiedAccount(): Promise<string> {
  const phone = nextPhone()
  const accountId = crypto.randomUUID()
  const stamp = new Date(BASE).toISOString()
  await database.batch([
    database
      .prepare('INSERT INTO accounts (id, phone, created_at) VALUES (?, ?, ?)')
      .bind(accountId, phone, stamp),
    database
      .prepare(
        `INSERT INTO subjects (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at)
         VALUES (?, 'person', ?, 'verified', ?, ?, ?, ?)`
      )
      .bind(crypto.randomUUID(), `凑数${phone.slice(-4)}`, accountId, accountId, stamp, stamp)
  ])
  return phone
}

type RepresentationRecord = { id: string; account_id: string; scope: string; created_at: string }

async function representationsOf(subjectId: string): Promise<RepresentationRecord[]> {
  const rows = await database
    .prepare(
      'SELECT id, account_id, scope, created_at FROM representations WHERE subject_id = ? ORDER BY created_at, id'
    )
    .bind(subjectId)
    .all<RepresentationRecord>()
  return rows.results
}

async function operatorCount(subjectId: string): Promise<number> {
  return (await representationsOf(subjectId)).filter((row) => row.scope === 'operator').length
}

/** 整个库里“授权了经办人”和“撤销了经办人”的操作记录各有几条。 */
async function auditCount(action: string): Promise<number> {
  const row = await database
    .prepare('SELECT COUNT(*) AS total FROM audit_logs WHERE action = ?')
    .bind(action)
    .first<{ total: number }>()
  return row?.total ?? -1
}

/** 授权并确认成功，返回这条代表关系的编号。 */
async function authorize(company: Company, phone: string, seconds = 0): Promise<string> {
  const result = await authorizeOperator(database, company.viewer, phone, at(seconds))
  if (result.status !== 'authorized') {
    throw new Error(`授权没有成功：${result.status}`)
  }
  return result.representationId
}

/** 一位经办人正代表着这家企业时的访问者。 */
async function asOperator(person: Person, companyId: string): Promise<Viewer> {
  const switched = await postForm(env, '/identity', { subject: companyId }, person.cookie)
  expect(switched.status).toBe(303)
  const viewer = await viewerFor(env, person.cookie)
  expect(viewer.acting).toMatchObject({ id: companyId, scope: 'operator' })
  return viewer
}

describe('listRepresentatives 一家企业的代表名单', () => {
  it('当前身份是个人：空列表', async () => {
    const person = await verifiedPerson()
    expect(await listRepresentatives(database, await viewerFor(env, person.cookie))).toEqual([])
  })

  it('刚添加的企业：只有管理员自己', async () => {
    const admin = await plainPerson()
    const companyId = await addCompanyAndSwitch(env, admin.phone, admin.cookie, '还没认证的企业')
    const viewer = await viewerFor(env, admin.cookie)
    const list = await listRepresentatives(database, viewer)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      phoneMasked: masked(admin.phone),
      name: `用户${admin.phone.slice(-4)}`,
      scope: 'admin',
      level: 'registered',
      self: true
    })
    expect(list[0]?.representationId).toBe((await representationsOf(companyId))[0]?.id)
  })

  it('管理员排前面，后面是经办人，按授权的先后；每一位写着打了码的手机号、认证的姓名和级别', async () => {
    const company = await verifiedCompany('管理员甲')
    const first = await verifiedPerson('经办人乙')
    const second = await verifiedPerson('经办人丙')
    // 后授权的那一位，时间写得更早也不行：这里故意让第二位的授权时刻晚 60 秒。
    const firstId = await authorize(company, first.phone, 10)
    const secondId = await authorize(company, second.phone, 70)

    const list = await listRepresentatives(database, company.viewer)
    expect(list.map((person) => [person.name, person.scope, person.self])).toEqual([
      ['管理员甲', 'admin', true],
      ['经办人乙', 'operator', false],
      ['经办人丙', 'operator', false]
    ])
    expect(list.map((person) => person.representationId).slice(1)).toEqual([firstId, secondId])
    expect(list[1]).toMatchObject({
      phoneMasked: masked(first.phone),
      level: 'verified',
      since: new Date(BASE + 10_000).toISOString()
    })
    // 完整的手机号不出现在名单里。
    expect(JSON.stringify(list)).not.toContain(first.phone)

    // 经办人自己看这份名单：标着“你”的是他自己。
    const seenByOperator = await listRepresentatives(database, await asOperator(first, company.id))
    expect(seenByOperator.map((person) => person.self)).toEqual([false, true, false])
  })

  it('数据库里出现约定之外的权限范围：报错，不带着坏数据往下走', async () => {
    const broken = await createMigratedDatabase()
    const brokenEnv: TestEnv = { DB: broken.database }
    try {
      const phone = '13200009001'
      const cookie = await signIn(brokenEnv, phone)
      const companyId = await addCompanyAndSwitch(brokenEnv, phone, cookie, '数据坏掉的企业')
      const viewer = await viewerFor(brokenEnv, cookie)
      // 正常情况下数据库的约束不让这样的值写进去。这里临时放开约束，模拟数据坏了。
      await broken.database.batch([
        broken.database.prepare('PRAGMA ignore_check_constraints = ON'),
        broken.database
          .prepare("UPDATE representations SET scope = 'root' WHERE subject_id = ?")
          .bind(companyId)
      ])
      await expect(listRepresentatives(broken.database, viewer)).rejects.toThrow(
        /代表关系 .+ 的数据不合约定：root、registered/
      )
    } finally {
      await broken.dispose()
    }
  })
})

describe('authorizeOperator 授权经办人', () => {
  it('授权成功：多一条经办人的代表关系；对方下一次请求起就能代表这家企业；留一条操作记录', async () => {
    const company = await verifiedCompany()
    const grantee = await verifiedPerson('经办人乙')
    const granteeBefore = await viewerFor(env, grantee.cookie)
    expect(granteeBefore.subjects.map((subject) => subject.id)).not.toContain(company.id)
    const operation = at(30)

    const result = await authorizeOperator(database, company.viewer, grantee.phone, operation)
    expect(result.status).toBe('authorized')
    const representationId = result.status === 'authorized' ? result.representationId : ''

    const rows = await representationsOf(company.id)
    expect(rows.map((row) => row.scope).sort()).toEqual(['admin', 'operator'])
    expect(rows.find((row) => row.scope === 'operator')).toEqual({
      id: representationId,
      account_id: granteeBefore.accountId,
      scope: 'operator',
      created_at: operation.now.toISOString()
    })

    const granteeAfter = await viewerFor(env, grantee.cookie)
    expect(granteeAfter.subjects.find((subject) => subject.id === company.id)).toMatchObject({
      kind: 'company',
      name: company.name,
      level: 'verified',
      scope: 'operator'
    })
    // 授权不替对方切换身份：他现在仍然是个人身份。
    expect(granteeAfter.acting.id).toBe(granteeBefore.acting.id)

    const records = await listAuditRecords(database, 'representation', representationId)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      action: 'representation.created',
      accountId: company.viewer.accountId,
      subjectId: company.id,
      requestId: operation.requestId,
      detail: { subjectId: company.id, scope: 'operator', accountId: granteeBefore.accountId }
    })
    // 操作记录里没有手机号。
    expect(JSON.stringify(records)).not.toContain(grantee.phone)
  })

  it('当前身份不是企业：不能授权', async () => {
    const person = await verifiedPerson()
    const grantee = await verifiedPerson()
    const before = await auditCount('representation.created')
    expect(
      await authorizeOperator(database, await viewerFor(env, person.cookie), grantee.phone, at())
    ).toEqual({ status: 'not_company' })
    expect(await auditCount('representation.created')).toBe(before)
  })

  it('经办人不能再授权别人', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson('经办人乙')
    const another = await verifiedPerson('路人丙')
    await authorize(company, operator.phone)

    const viewer = await asOperator(operator, company.id)
    expect(await authorizeOperator(database, viewer, another.phone, at())).toEqual({ status: 'not_admin' })
    expect(await operatorCount(company.id)).toBe(1)
  })

  it('企业还没通过认证：不能授权', async () => {
    const admin = await verifiedPerson()
    const companyId = await addCompanyAndSwitch(env, admin.phone, admin.cookie, '没认证就想授权的企业')
    const grantee = await verifiedPerson()
    const viewer = await viewerFor(env, admin.cookie)
    expect(viewer.acting).toMatchObject({ id: companyId, level: 'registered', scope: 'admin' })
    expect(await authorizeOperator(database, viewer, grantee.phone, at())).toEqual({
      status: 'company_unverified'
    })
    expect(await operatorCount(companyId)).toBe(0)
  })

  it('手机号没注册、或者对方还没实名：都不授权，而且两种情况给的是同一个说法', async () => {
    const company = await verifiedCompany()
    const unverified = await plainPerson()
    const before = await auditCount('representation.created')

    const unknown = await authorizeOperator(database, company.viewer, '13299999999', at())
    const notVerified = await authorizeOperator(database, company.viewer, unverified.phone, at())
    expect(unknown).toEqual({ status: 'not_eligible' })
    expect(notVerified).toEqual(unknown)

    expect(await operatorCount(company.id)).toBe(0)
    expect(await auditCount('representation.created')).toBe(before)
    // 对方实名之后就可以授权了。
    expect((await viewerFor(env, unverified.cookie)).subjects).toHaveLength(1)
  })

  it('已经是这家企业的代表：不重复授权。管理员授权自己也算', async () => {
    const company = await verifiedCompany()
    const grantee = await verifiedPerson()
    await authorize(company, grantee.phone)
    const before = await auditCount('representation.created')

    expect(await authorizeOperator(database, company.viewer, grantee.phone, at())).toEqual({
      status: 'already_representative'
    })
    expect(await authorizeOperator(database, company.viewer, company.admin.phone, at())).toEqual({
      status: 'already_representative'
    })
    expect((await representationsOf(company.id)).map((row) => row.scope).sort()).toEqual([
      'admin',
      'operator'
    ])
    expect(await auditCount('representation.created')).toBe(before)
  })

  it('同一个人可以是几家企业的经办人，互不影响', async () => {
    const first = await verifiedCompany()
    const second = await verifiedCompany()
    const grantee = await verifiedPerson()
    await authorize(first, grantee.phone)
    await authorize(second, grantee.phone)
    const viewer = await viewerFor(env, grantee.cookie)
    expect(viewer.subjects.map((subject) => subject.scope)).toEqual(['owner', 'operator', 'operator'])
  })

  it(`一家企业最多 ${MAX_OPERATORS_PER_COMPANY} 位经办人：满了就不收；撤掉一位之后又可以`, async () => {
    const company = await verifiedCompany()
    const ids: string[] = []
    for (let index = 0; index < MAX_OPERATORS_PER_COMPANY; index += 1) {
      ids.push(await authorize(company, await seedVerifiedAccount(), index))
    }
    expect(await operatorCount(company.id)).toBe(MAX_OPERATORS_PER_COMPANY)
    const before = await auditCount('representation.created')

    const extra = await seedVerifiedAccount()
    expect(await authorizeOperator(database, company.viewer, extra, at(100))).toEqual({
      status: 'limit_reached'
    })
    expect(await operatorCount(company.id)).toBe(MAX_OPERATORS_PER_COMPANY)
    expect(await auditCount('representation.created')).toBe(before)

    expect(await revokeOperator(database, company.viewer, ids[0] ?? '', at(101))).toEqual({
      status: 'revoked'
    })
    expect((await authorizeOperator(database, company.viewer, extra, at(102))).status).toBe('authorized')
    expect(await operatorCount(company.id)).toBe(MAX_OPERATORS_PER_COMPANY)
  })

  it('只剩一个名额时同时来 4 个授权：只成 1 个，其余的被告知满了；操作记录也只多 1 条', async () => {
    const company = await verifiedCompany()
    for (let index = 0; index < MAX_OPERATORS_PER_COMPANY - 1; index += 1) {
      await authorize(company, await seedVerifiedAccount(), index)
    }
    const before = await auditCount('representation.created')
    const phones = await Promise.all([
      seedVerifiedAccount(),
      seedVerifiedAccount(),
      seedVerifiedAccount(),
      seedVerifiedAccount()
    ])

    const results = await Promise.all(
      phones.map((phone) => authorizeOperator(database, company.viewer, phone, at(200)))
    )
    expect(results.map((result) => result.status).sort()).toEqual([
      'authorized',
      'limit_reached',
      'limit_reached',
      'limit_reached'
    ])
    expect(await operatorCount(company.id)).toBe(MAX_OPERATORS_PER_COMPANY)
    expect(await auditCount('representation.created')).toBe(before + 1)
  })

  it('同时来两次授权同一个人：只成一次，另一次被告知已经是代表', async () => {
    const company = await verifiedCompany()
    const grantee = await verifiedPerson()
    const before = await auditCount('representation.created')
    const results = await Promise.all([
      authorizeOperator(database, company.viewer, grantee.phone, at()),
      authorizeOperator(database, company.viewer, grantee.phone, at())
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['already_representative', 'authorized'])
    expect(await operatorCount(company.id)).toBe(1)
    expect(await auditCount('representation.created')).toBe(before + 1)
  })

  it('拿着旧的访问者来授权、而他此刻已经不是管理员：什么都不写', async () => {
    const company = await verifiedCompany()
    const grantee = await verifiedPerson()
    const before = await auditCount('representation.created')
    // 站点上没有“撤掉管理员”的功能。这里直接改库，模拟访问者手里的身份信息已经过时。
    await database
      .prepare("DELETE FROM representations WHERE subject_id = ? AND scope = 'admin'")
      .bind(company.id)
      .run()

    expect(await authorizeOperator(database, company.viewer, grantee.phone, at())).toEqual({
      status: 'not_admin'
    })
    expect(await representationsOf(company.id)).toEqual([])
    expect(await auditCount('representation.created')).toBe(before)
  })
})

describe('revokeOperator 撤销经办人', () => {
  it('撤销成功：代表关系没了；对方正以这家企业的身份登录着，下一次请求起退回个人身份；留一条操作记录', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson('经办人乙')
    const representationId = await authorize(company, operator.phone)
    const operatorViewer = await asOperator(operator, company.id)
    const operation = at(50)

    expect(await revokeOperator(database, company.viewer, representationId, operation)).toEqual({
      status: 'revoked'
    })

    expect((await representationsOf(company.id)).map((row) => row.scope)).toEqual(['admin'])
    const after = await viewerFor(env, operator.cookie)
    expect(after.subjects.map((subject) => subject.id)).not.toContain(company.id)
    expect(after.acting).toMatchObject({ kind: 'person', scope: 'owner', name: '经办人乙' })
    // 再想切换回去也不行。
    const switched = await postForm(env, '/identity', { subject: company.id }, operator.cookie)
    expect(switched.status).not.toBe(303)
    expect((await viewerFor(env, operator.cookie)).acting.kind).toBe('person')

    const records = await listAuditRecords(database, 'representation', representationId)
    expect(records.map((record) => record.action)).toEqual([
      'representation.created',
      'representation.revoked'
    ])
    expect(records[1]).toMatchObject({
      accountId: company.viewer.accountId,
      subjectId: company.id,
      requestId: operation.requestId,
      detail: { subjectId: company.id, scope: 'operator', accountId: operatorViewer.accountId }
    })
  })

  it('撤销之后可以重新授权同一个人，是一条新的代表关系', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson()
    const first = await authorize(company, operator.phone)
    await revokeOperator(database, company.viewer, first, at(1))
    const second = await authorize(company, operator.phone, 2)
    expect(second).not.toBe(first)
    expect(await operatorCount(company.id)).toBe(1)
  })

  it('当前身份不是企业：不能撤销', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson()
    const representationId = await authorize(company, operator.phone)
    const asPerson = await viewerFor(env, operator.cookie)
    expect(asPerson.acting.kind).toBe('person')
    expect(await revokeOperator(database, asPerson, representationId, at())).toEqual({
      status: 'not_company'
    })
    expect(await operatorCount(company.id)).toBe(1)
  })

  it('经办人不能撤销别的经办人，也不能撤销自己', async () => {
    const company = await verifiedCompany()
    const first = await verifiedPerson('经办人乙')
    const second = await verifiedPerson('经办人丙')
    const firstId = await authorize(company, first.phone)
    const secondId = await authorize(company, second.phone, 1)
    const viewer = await asOperator(first, company.id)
    const before = await auditCount('representation.revoked')

    expect(await revokeOperator(database, viewer, secondId, at())).toEqual({ status: 'not_admin' })
    expect(await revokeOperator(database, viewer, firstId, at())).toEqual({ status: 'not_admin' })
    expect(await operatorCount(company.id)).toBe(2)
    expect(await auditCount('representation.revoked')).toBe(before)
  })

  it('没有这条代表关系、它是管理员的、或者它属于别的企业：一律按“没有”处理，什么都不变', async () => {
    const company = await verifiedCompany()
    const other = await verifiedCompany()
    const operator = await verifiedPerson()
    const elsewhere = await authorize(other, operator.phone)
    const adminRepresentation = (await representationsOf(company.id))[0]?.id ?? ''
    const before = await auditCount('representation.revoked')

    expect(await revokeOperator(database, company.viewer, crypto.randomUUID(), at())).toEqual({
      status: 'not_found'
    })
    // 管理员撤不掉自己。
    expect(await revokeOperator(database, company.viewer, adminRepresentation, at())).toEqual({
      status: 'not_found'
    })
    // 别家企业的经办人，这家企业的管理员动不了。
    expect(await revokeOperator(database, company.viewer, elsewhere, at())).toEqual({ status: 'not_found' })

    expect((await representationsOf(company.id)).map((row) => row.scope)).toEqual(['admin'])
    expect(await operatorCount(other.id)).toBe(1)
    expect(await auditCount('representation.revoked')).toBe(before)
  })

  it('同时来两次撤销：只成一次，操作记录只有一条', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson()
    const representationId = await authorize(company, operator.phone)
    const results = await Promise.all([
      revokeOperator(database, company.viewer, representationId, at()),
      revokeOperator(database, company.viewer, representationId, at())
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['not_found', 'revoked'])
    expect(await operatorCount(company.id)).toBe(0)
    const records = await listAuditRecords(database, 'representation', representationId)
    expect(records.map((record) => record.action)).toEqual([
      'representation.created',
      'representation.revoked'
    ])
  })

  it('拿着旧的访问者来撤销、而他此刻已经不是管理员：撤不掉，也不留操作记录', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson()
    const representationId = await authorize(company, operator.phone)
    const before = await auditCount('representation.revoked')
    await database
      .prepare("DELETE FROM representations WHERE subject_id = ? AND scope = 'admin'")
      .bind(company.id)
      .run()

    expect(await revokeOperator(database, company.viewer, representationId, at())).toEqual({
      status: 'not_admin'
    })
    expect(await operatorCount(company.id)).toBe(1)
    expect(await auditCount('representation.revoked')).toBe(before)
  })

  it('读的时候还是管理员、提交的那一刻已经不是了：删不掉，也不留操作记录', async () => {
    const company = await verifiedCompany()
    const operator = await verifiedPerson()
    const representationId = await authorize(company, operator.phone)
    const before = await auditCount('representation.revoked')
    const adminRow = (await representationsOf(company.id)).find((row) => row.scope === 'admin')
    // 用一个只在“读过管理员那一行之后”才动手的数据库外壳，模拟两步之间管理员被撤掉。
    let reads = 0
    const racing = new Proxy(database, {
      get(target, property) {
        if (property === 'batch') {
          return async (statements: D1PreparedStatement[]) => {
            await target
              .prepare("DELETE FROM representations WHERE id = ? AND scope = 'admin'")
              .bind(adminRow?.id ?? '')
              .run()
            return target.batch(statements)
          }
        }
        if (property === 'prepare') {
          reads += 1
        }
        const value: unknown = Reflect.get(target, property)
        return typeof value === 'function' ? value.bind(target) : value
      }
    })

    expect(await revokeOperator(racing, company.viewer, representationId, at())).toEqual({
      status: 'not_found'
    })
    expect(reads).toBeGreaterThan(0)
    expect(await operatorCount(company.id)).toBe(1)
    // 这一条是要紧的：操作记录排在删除前面，删除没成时它也不该留下。
    expect(await auditCount('representation.revoked')).toBe(before)
  })
})
