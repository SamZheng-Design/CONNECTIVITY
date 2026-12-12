/**
 * “某一行确实存在”这份凭据的实测，以及带着它写操作记录。数据库是 wrangler 在本机启动的真实 D1。
 *
 * 表名和列名会拼进 SQL，所以不合规的名字必须在拼之前就被拒绝；编号和要相等的值走参数，不拼进去。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rowExistsClause, runAtomically } from '../../src/platform/database'
import { auditStatementWhenRowExists, listAuditRecords } from '../../src/platform/repo'
import type { AuditEntry } from '../../src/platform/repo'
import { createMigratedDatabase } from '../support/database'
import type { TestDatabase } from '../support/database'

let testDatabase: TestDatabase
let database: D1Database

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  await database
    .prepare("INSERT INTO accounts (id, phone, created_at) VALUES ('account-proof', '13900000001', ?)")
    .bind('2026-12-12T13:30:00.000Z')
    .run()
})

afterAll(async () => {
  await testDatabase.dispose()
})

function entry(targetId: string): AuditEntry {
  return {
    accountId: 'account-proof',
    subjectId: null,
    action: 'sample.checked',
    targetType: 'sample',
    targetId,
    detail: {},
    requestId: 'request-1',
    occurredAt: new Date('2026-12-12T13:30:00.000Z')
  }
}

async function recorded(targetId: string): Promise<number> {
  return (await listAuditRecords(database, 'sample', targetId)).length
}

describe('rowExistsClause', () => {
  it('只核对编号', () => {
    expect(rowExistsClause({ table: 'accounts', id: 'a-1' })).toEqual({
      sql: 'EXISTS (SELECT 1 FROM accounts WHERE id = ?)',
      values: ['a-1']
    })
  })

  it('再多核对一列：值按“编号、那一列的值”的顺序绑定', () => {
    expect(
      rowExistsClause({
        table: 'verification_requests',
        id: 'r-1',
        where: { column: 'review_id', equals: 'v-1' }
      })
    ).toEqual({
      sql: 'EXISTS (SELECT 1 FROM verification_requests WHERE id = ? AND review_id = ?)',
      values: ['r-1', 'v-1']
    })
  })

  it('表名不合规：报错，不把它拼进 SQL', () => {
    for (const table of [
      '',
      'Accounts',
      'accounts; DROP TABLE accounts',
      'a-b',
      '1abc',
      'accounts WHERE 1=1'
    ]) {
      expect(() => rowExistsClause({ table, id: 'x' }), table).toThrow(RangeError)
      expect(() => rowExistsClause({ table, id: 'x' }), table).toThrow('表名不合规')
    }
  })

  it('列名不合规：报错，不把它拼进 SQL', () => {
    for (const column of ['', 'Phone', 'phone = phone OR 1', 'phone--', '1']) {
      const proof = { table: 'accounts', id: 'x', where: { column, equals: 'y' } }
      expect(() => rowExistsClause(proof), column).toThrow(RangeError)
      expect(() => rowExistsClause(proof), column).toThrow('列名不合规')
    }
  })
})

describe('带着凭据写操作记录', () => {
  it('那一行在，而且那一列的值对得上：记', async () => {
    await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('match'), {
        table: 'accounts',
        id: 'account-proof',
        where: { column: 'phone', equals: '13900000001' }
      })
    ])
    expect(await recorded('match')).toBe(1)
  })

  it('那一行在，但那一列的值对不上：不记，也不报错', async () => {
    await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('mismatch'), {
        table: 'accounts',
        id: 'account-proof',
        where: { column: 'phone', equals: '13900000002' }
      })
    ])
    expect(await recorded('mismatch')).toBe(0)
  })

  it('那一行不在：不记', async () => {
    await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('absent'), {
        table: 'accounts',
        id: 'no-such-account',
        where: { column: 'phone', equals: '13900000001' }
      })
    ])
    expect(await recorded('absent')).toBe(0)
  })

  it('要相等的值是作为参数传进去的：值里写 SQL 也只是一个对不上的值', async () => {
    await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('injected'), {
        table: 'accounts',
        id: 'account-proof',
        where: { column: 'phone', equals: "x' OR '1'='1" }
      })
    ])
    expect(await recorded('injected')).toBe(0)
  })

  it('带几份凭据：全部成立才记；有一份不成立就不记', async () => {
    const phone = {
      table: 'accounts',
      id: 'account-proof',
      where: { column: 'phone', equals: '13900000001' }
    }
    const present = { table: 'accounts', id: 'account-proof' }
    const absent = { table: 'accounts', id: 'no-such-account' }
    const wrongPhone = { ...phone, where: { column: 'phone', equals: '13900000002' } }
    await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('all-hold'), present, phone),
      auditStatementWhenRowExists(database, entry('first-fails'), absent, phone),
      auditStatementWhenRowExists(database, entry('last-fails'), present, phone, wrongPhone)
    ])
    expect(await recorded('all-hold')).toBe(1)
    expect(await recorded('first-fails')).toBe(0)
    expect(await recorded('last-fails')).toBe(0)
  })

  it('几份凭据里有一份的名字不合规：在生成语句这一步就报错', () => {
    expect(() =>
      auditStatementWhenRowExists(
        database,
        entry('bad-second'),
        { table: 'accounts', id: 'account-proof' },
        { table: 'accounts; --', id: 'x' }
      )
    ).toThrow('表名不合规')
  })

  it('列名不合规时在生成语句这一步就报错', () => {
    expect(() =>
      auditStatementWhenRowExists(database, entry('bad'), {
        table: 'accounts',
        id: 'account-proof',
        where: { column: 'phone; --', equals: 'x' }
      })
    ).toThrow('列名不合规')
  })
})
