/**
 * 账户功能业务流程的实测 · 主体与代表关系。
 *
 * 用的是 wrangler 在本机启动的真实 D1，表结构来自迁移文件。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { requestLoginCode, resolveViewer, verifyLoginCode } from '../../../src/features/auth/service'
import {
  addCompany,
  listViewerSubjects,
  MAX_COMPANIES_PER_ACCOUNT,
  renamePerson,
  toViewerSubject
} from '../../../src/features/auth/subjects.service'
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

const BASE = new Date('2026-12-12T13:30:00.000Z')
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function moment(seconds = 0): Date {
  return new Date(BASE.getTime() + seconds * 1000)
}

let requestCounter = 0
function at(seconds = 0): Operation {
  requestCounter += 1
  return { requestId: `request-${requestCounter}`, now: moment(seconds) }
}

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `139${String(phoneCounter).padStart(8, '0')}`
}

/** 走完登录，返回登录凭证和认出来的访问者。 */
async function signInDirect(phone: string): Promise<{ token: string; viewer: Viewer }> {
  let code = ''
  const provider: SmsProvider = {
    name: 'capture',
    simulated: true,
    sendLoginCode(_phone, sent) {
      code = sent
      return Promise.resolve()
    }
  }
  const requested = await requestLoginCode(database, provider, phone, at())
  if (requested.status !== 'sent') {
    throw new Error(`验证码没有发出：${requested.status}`)
  }
  const verified = await verifyLoginCode(database, { loginCodeId: requested.loginCodeId, code }, at())
  if (verified.status !== 'signed_in') {
    throw new Error(`登录没有成功：${verified.status}`)
  }
  const viewer = await resolveViewer(database, verified.token, moment())
  if (viewer === null) {
    throw new Error('登录之后认不出访问者')
  }
  return { token: verified.token, viewer }
}

/** 重新认一次访问者，拿到最新的身份列表。 */
async function refresh(token: string, seconds = 0): Promise<Viewer> {
  const viewer = await resolveViewer(database, token, moment(seconds))
  if (viewer === null) {
    throw new Error('认不出访问者')
  }
  return viewer
}

async function count(sql: string, ...values: (string | number)[]): Promise<number> {
  const row = await database
    .prepare(sql)
    .bind(...values)
    .first<{ total: number }>()
  return row?.total ?? -1
}

describe('toViewerSubject', () => {
  it('把数据库里的一行整理成访问者的一个身份', () => {
    expect(
      toViewerSubject({ id: 's-1', kind: 'company', name: '企业甲', level: 'verified', scope: 'operator' })
    ).toEqual({ id: 's-1', kind: 'company', name: '企业甲', level: 'verified', scope: 'operator' })
  })

  it('种类、级别、关系三项里任何一项不是约定的值：报错，并说出是哪个主体、哪些值', () => {
    const valid = { id: 's-2', kind: 'person', name: '甲', level: 'registered', scope: 'owner' }
    expect(() => toViewerSubject({ ...valid, kind: 'robot' })).toThrow(
      '主体 s-2 的数据不合约定：robot、registered、owner'
    )
    expect(() => toViewerSubject({ ...valid, level: 'visitor' })).toThrow(
      '主体 s-2 的数据不合约定：person、visitor、owner'
    )
    expect(() => toViewerSubject({ ...valid, scope: 'root' })).toThrow(
      '主体 s-2 的数据不合约定：person、registered、root'
    )
  })
})

describe('列出可以代表的身份', () => {
  it('刚注册：只有一个个人身份，关系是本人', async () => {
    const { viewer } = await signInDirect(nextPhone())
    const subjects = await listViewerSubjects(database, viewer.accountId)
    expect(subjects).toHaveLength(1)
    expect(subjects[0]).toMatchObject({ kind: 'person', level: 'registered', scope: 'owner' })
  })

  it('个人身份排第一，后面是所代表的企业，按添加的先后', async () => {
    const { viewer } = await signInDirect(nextPhone())
    await addCompany(database, viewer, '第一家', at(10))
    await addCompany(database, viewer, '第二家', at(20))
    await addCompany(database, viewer, '第三家', at(30))
    const subjects = await listViewerSubjects(database, viewer.accountId)
    expect(subjects.map((subject) => subject.name)).toEqual([
      viewer.acting.name,
      '第一家',
      '第二家',
      '第三家'
    ])
    expect(subjects.map((subject) => subject.scope)).toEqual(['owner', 'admin', 'admin', 'admin'])
    expect(subjects.map((subject) => subject.kind)).toEqual(['person', 'company', 'company', 'company'])
  })

  it('只列自己的：别人的个人身份和别人添加的企业都不在里面', async () => {
    const mine = await signInDirect(nextPhone())
    const theirs = await signInDirect(nextPhone())
    await addCompany(database, theirs.viewer, '别人的企业', at(1))
    const subjects = await listViewerSubjects(database, mine.viewer.accountId)
    expect(subjects.map((subject) => subject.id)).toEqual([mine.viewer.acting.id])
  })

  it('经办人的关系也列得出来', async () => {
    const admin = await signInDirect(nextPhone())
    const operator = await signInDirect(nextPhone())
    const added = await addCompany(database, admin.viewer, '有经办人的企业', at(1))
    if (added.status !== 'created') {
      throw new Error('企业没有添加成功')
    }
    await database
      .prepare(
        "INSERT INTO representations (id, account_id, subject_id, scope, created_at) VALUES (?, ?, ?, 'operator', ?)"
      )
      .bind(crypto.randomUUID(), operator.viewer.accountId, added.subjectId, moment(2).toISOString())
      .run()
    const subjects = await listViewerSubjects(database, operator.viewer.accountId)
    expect(subjects.map((subject) => subject.scope)).toEqual(['owner', 'operator'])
    expect(subjects[1]?.id).toBe(added.subjectId)
  })

  it('账户不存在：一个身份都没有', async () => {
    expect(await listViewerSubjects(database, crypto.randomUUID())).toEqual([])
  })
})

describe('添加企业', () => {
  it('新建一个“已注册”级别的企业主体，添加的人是它的管理员', async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    const result = await addCompany(database, viewer, '某某科技有限公司', at(5))
    expect(result.status).toBe('created')
    if (result.status !== 'created') {
      return
    }
    expect(result.subjectId).toMatch(UUID_PATTERN)

    const subject = await database
      .prepare('SELECT * FROM subjects WHERE id = ?')
      .bind(result.subjectId)
      .first<Record<string, unknown>>()
    expect(subject).toMatchObject({
      kind: 'company',
      name: '某某科技有限公司',
      level: 'registered',
      owner_account_id: null,
      created_by_account_id: viewer.accountId,
      created_at: '2026-12-12T13:30:05.000Z',
      updated_at: '2026-12-12T13:30:05.000Z'
    })

    const representation = await database
      .prepare('SELECT * FROM representations WHERE subject_id = ?')
      .bind(result.subjectId)
      .first<Record<string, unknown>>()
    expect(representation).toMatchObject({
      account_id: viewer.accountId,
      scope: 'admin',
      created_at: '2026-12-12T13:30:05.000Z'
    })

    const after = await refresh(token, 6)
    expect(after.subjects.at(-1)).toEqual({
      id: result.subjectId,
      kind: 'company',
      name: '某某科技有限公司',
      level: 'registered',
      scope: 'admin'
    })
  })

  it('添加之后当前身份不变：要自己切换过去', async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    await addCompany(database, viewer, '不会自动切换的企业', at(1))
    expect((await refresh(token, 2)).acting.id).toBe(viewer.acting.id)
  })

  it('记两条操作记录：建主体、建代表关系，都带着做这件事的账户和当时的身份', async () => {
    const { viewer } = await signInDirect(nextPhone())
    const operation = at(5)
    const result = await addCompany(database, viewer, '有记录的企业', operation)
    if (result.status !== 'created') {
      throw new Error('企业没有添加成功')
    }
    const actor = { accountId: viewer.accountId, subjectId: viewer.acting.id, requestId: operation.requestId }
    expect(await listAuditRecords(database, 'subject', result.subjectId)).toMatchObject([
      { ...actor, action: 'subject.created', detail: { kind: 'company', name: '有记录的企业' } }
    ])
    const representation = await database
      .prepare('SELECT id FROM representations WHERE subject_id = ?')
      .bind(result.subjectId)
      .first<{ id: string }>()
    expect(await listAuditRecords(database, 'representation', representation?.id ?? '')).toMatchObject([
      { ...actor, action: 'representation.created', detail: { subjectId: result.subjectId, scope: 'admin' } }
    ])
  })

  it('同一个账户不能把同一个名称添加两次：第二次什么都不建，也不记', async () => {
    const { viewer } = await signInDirect(nextPhone())
    expect((await addCompany(database, viewer, '重名的企业', at(1))).status).toBe('created')
    const before = await count('SELECT COUNT(*) AS total FROM audit_logs')
    expect(await addCompany(database, viewer, '重名的企业', at(2))).toEqual({ status: 'duplicate' })

    expect(
      await count(
        "SELECT COUNT(*) AS total FROM subjects WHERE created_by_account_id = ? AND kind = 'company'",
        viewer.accountId
      )
    ).toBe(1)
    expect(
      await count('SELECT COUNT(*) AS total FROM representations WHERE account_id = ?', viewer.accountId)
    ).toBe(1)
    expect(await count('SELECT COUNT(*) AS total FROM audit_logs')).toBe(before)
  })

  it('不同的账户可以各自添加同名的企业：它们是两个不同的主体', async () => {
    const one = await signInDirect(nextPhone())
    const two = await signInDirect(nextPhone())
    const first = await addCompany(database, one.viewer, '各自添加的同名企业', at(1))
    const second = await addCompany(database, two.viewer, '各自添加的同名企业', at(1))
    expect(first.status).toBe('created')
    expect(second.status).toBe('created')
    if (first.status === 'created' && second.status === 'created') {
      expect(first.subjectId).not.toBe(second.subjectId)
    }
  })

  it('同时把同一个名称提交两次：只建一家', async () => {
    const { viewer } = await signInDirect(nextPhone())
    const results = await Promise.all([
      addCompany(database, viewer, '同时提交的企业', at(1)),
      addCompany(database, viewer, '同时提交的企业', at(1))
    ])
    expect(results.map((result) => result.status).sort()).toEqual(['created', 'duplicate'])
    expect(
      await count(
        "SELECT COUNT(*) AS total FROM subjects WHERE created_by_account_id = ? AND kind = 'company'",
        viewer.accountId
      )
    ).toBe(1)
    expect(
      await count('SELECT COUNT(*) AS total FROM representations WHERE account_id = ?', viewer.accountId)
    ).toBe(1)
  })

  it(`一个账户最多添加 ${MAX_COMPANIES_PER_ACCOUNT} 家：到了上限再添加，什么都不建`, async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    let current = viewer
    for (let index = 0; index < MAX_COMPANIES_PER_ACCOUNT; index += 1) {
      const result = await addCompany(database, current, `上限测试企业 ${index + 1}`, at(index))
      expect(result.status, String(index)).toBe('created')
      current = await refresh(token, index)
    }
    expect(current.subjects).toHaveLength(MAX_COMPANIES_PER_ACCOUNT + 1)
    expect(await addCompany(database, current, '超出上限的企业', at(100))).toEqual({
      status: 'limit_reached'
    })
    expect(
      await count(
        "SELECT COUNT(*) AS total FROM subjects WHERE created_by_account_id = ? AND kind = 'company'",
        viewer.accountId
      )
    ).toBe(MAX_COMPANIES_PER_ACCOUNT)
  })

  it('上限只数企业：个人身份不占名额', async () => {
    const { viewer } = await signInDirect(nextPhone())
    expect(viewer.subjects).toHaveLength(1)
    expect((await addCompany(database, viewer, '第一家不受个人身份影响', at(1))).status).toBe('created')
  })
})

describe('改个人身份的称呼', () => {
  it('改了：之后认出来的名字是新的，并记一条，写明从什么改成什么', async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    const operation = at(8)
    expect(await renamePerson(database, viewer, '张三', operation)).toEqual({ status: 'renamed' })

    const after = await refresh(token, 9)
    expect(after.acting.name).toBe('张三')
    expect(after.subjects[0]?.name).toBe('张三')

    const row = await database
      .prepare('SELECT name, created_at, updated_at FROM subjects WHERE id = ?')
      .bind(viewer.acting.id)
      .first<{ name: string; created_at: string; updated_at: string }>()
    expect(row).toEqual({
      name: '张三',
      created_at: '2026-12-12T13:30:00.000Z',
      updated_at: '2026-12-12T13:30:08.000Z'
    })

    const records = await listAuditRecords(database, 'subject', viewer.acting.id)
    expect(records.map((record) => record.action)).toEqual(['subject.created', 'subject.renamed'])
    expect(records[1]).toMatchObject({
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      requestId: operation.requestId,
      detail: { from: viewer.acting.name, to: '张三' }
    })
  })

  it('和现在的一样：什么都不改，也不记', async () => {
    const { viewer } = await signInDirect(nextPhone())
    expect(await renamePerson(database, viewer, viewer.acting.name, at(8))).toEqual({ status: 'unchanged' })
    expect(await listAuditRecords(database, 'subject', viewer.acting.id)).toHaveLength(1)
    const row = await database
      .prepare('SELECT updated_at FROM subjects WHERE id = ?')
      .bind(viewer.acting.id)
      .first<{ updated_at: string }>()
    expect(row?.updated_at).toBe('2026-12-12T13:30:00.000Z')
  })

  it('当前代表的是企业时改称呼：改的是个人身份，企业的名称不动', async () => {
    const { token, viewer } = await signInDirect(nextPhone())
    const added = await addCompany(database, viewer, '名称不该被改的企业', at(1))
    if (added.status !== 'created') {
      throw new Error('企业没有添加成功')
    }
    const withCompany = await refresh(token, 2)
    const asCompany: Viewer = {
      ...withCompany,
      acting: withCompany.subjects.find((subject) => subject.id === added.subjectId) ?? withCompany.acting
    }
    expect(asCompany.acting.kind).toBe('company')
    expect(await renamePerson(database, asCompany, '李四', at(3))).toEqual({ status: 'renamed' })

    const after = await refresh(token, 4)
    expect(after.subjects.map((subject) => subject.name)).toEqual(['李四', '名称不该被改的企业'])
  })

  it('只改自己的：别人的称呼不变', async () => {
    const mine = await signInDirect(nextPhone())
    const theirs = await signInDirect(nextPhone())
    await renamePerson(database, mine.viewer, '只改我自己', at(1))
    expect((await refresh(theirs.token, 2)).acting.name).toBe(theirs.viewer.acting.name)
  })

  it('访问者没有个人身份：说明数据坏了，报错', async () => {
    const { viewer } = await signInDirect(nextPhone())
    const broken: Viewer = { ...viewer, subjects: [] }
    await expect(renamePerson(database, broken, '王五', at(1))).rejects.toThrow(
      `账户 ${viewer.accountId} 没有个人主体`
    )
  })
})
