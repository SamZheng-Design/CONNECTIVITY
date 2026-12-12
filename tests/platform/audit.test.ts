/**
 * 操作记录的实测。用的是 wrangler 在本机启动的真实 D1，表结构来自迁移文件。
 *
 * 操作记录只追加。这里把“改不了、删不掉”做成硬性检查：拦它的是数据库里的触发器，不是程序自觉。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runAtomically } from '../../src/platform/database'
import { auditStatement, auditStatementWhenRowExists, listAuditRecords } from '../../src/platform/repo'
import type { AuditEntry } from '../../src/platform/repo'
import { createMigratedDatabase } from '../support/database'
import type { TestDatabase } from '../support/database'

let testDatabase: TestDatabase
let database: D1Database

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
})

afterAll(async () => {
  await testDatabase.dispose()
})

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** 一条操作记录的入参。每个测试用自己的对象编号，互不干扰。 */
function entry(targetId: string, overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    accountId: 'account-1',
    subjectId: 'subject-1',
    action: 'sample.created',
    targetType: 'sample',
    targetId,
    detail: { note: '样品' },
    requestId: 'request-1',
    occurredAt: new Date('2026-12-12T13:30:00.000Z'),
    ...overrides
  }
}

async function countAll(): Promise<number> {
  const row = await database.prepare('SELECT COUNT(*) AS total FROM audit_logs').first<{ total: number }>()
  return row?.total ?? -1
}

describe('auditStatement 与 listAuditRecords', () => {
  it('写进去的每一项，读出来都一样', async () => {
    await runAtomically(database, [
      auditStatement(
        database,
        entry('roundtrip', {
          detail: { name: '甲 "引号" \\ 反斜杠', count: 3, ratio: 0.5, done: true, missing: null }
        })
      )
    ])
    const records = await listAuditRecords(database, 'sample', 'roundtrip')
    expect(records).toHaveLength(1)
    const [record] = records
    expect(record?.id).toMatch(UUID_PATTERN)
    expect(record).toEqual({
      id: record?.id,
      occurredAt: '2026-12-12T13:30:00.000Z',
      accountId: 'account-1',
      subjectId: 'subject-1',
      action: 'sample.created',
      targetType: 'sample',
      targetId: 'roundtrip',
      detail: { name: '甲 "引号" \\ 反斜杠', count: 3, ratio: 0.5, done: true, missing: null },
      requestId: 'request-1'
    })
  })

  it('还没登录时做的事：账户和主体可以为空', async () => {
    await runAtomically(database, [
      auditStatement(database, entry('anonymous', { accountId: null, subjectId: null, detail: {} }))
    ])
    const [record] = await listAuditRecords(database, 'sample', 'anonymous')
    expect(record?.accountId).toBeNull()
    expect(record?.subjectId).toBeNull()
    expect(record?.detail).toEqual({})
  })

  it('每条记录的编号都不同', async () => {
    await runAtomically(database, [
      auditStatement(database, entry('ids')),
      auditStatement(database, entry('ids')),
      auditStatement(database, entry('ids'))
    ])
    const ids = (await listAuditRecords(database, 'sample', 'ids')).map((record) => record.id)
    expect(new Set(ids).size).toBe(3)
  })

  it('按时间先后排列；同一时刻的按写入的先后', async () => {
    const at = (iso: string, action: string): D1PreparedStatement =>
      auditStatement(database, entry('ordering', { occurredAt: new Date(iso), action }))
    await runAtomically(database, [
      at('2026-12-12T13:30:02.000Z', 'third'),
      at('2026-12-12T13:30:00.000Z', 'first-a'),
      at('2026-12-12T13:30:01.000Z', 'second'),
      at('2026-12-12T13:30:00.000Z', 'first-b'),
      at('2026-12-12T13:30:02.000Z', 'fourth')
    ])
    expect((await listAuditRecords(database, 'sample', 'ordering')).map((record) => record.action)).toEqual([
      'first-a',
      'first-b',
      'second',
      'third',
      'fourth'
    ])
  })

  it('只列出指定对象的记录：种类和编号都要对上', async () => {
    await runAtomically(database, [
      auditStatement(database, entry('scoped', { action: 'mine' })),
      auditStatement(database, entry('scoped', { targetType: 'other', action: 'other-type' })),
      auditStatement(database, entry('scoped-2', { action: 'other-id' }))
    ])
    expect((await listAuditRecords(database, 'sample', 'scoped')).map((record) => record.action)).toEqual([
      'mine'
    ])
    expect(await listAuditRecords(database, 'sample', 'no-such-target')).toEqual([])
  })

  it('返回的是语句，不执行就不会写入：可以和业务写入放进同一批', async () => {
    const before = await countAll()
    auditStatement(database, entry('not-run'))
    expect(await countAll()).toBe(before)
    expect(await listAuditRecords(database, 'sample', 'not-run')).toEqual([])
  })

  it('同一批里业务写入失败时，操作记录也不留下', async () => {
    const before = await countAll()
    await expect(
      runAtomically(database, [
        auditStatement(database, entry('rolled-back')),
        // 手机号重复，这一条会失败。
        database.prepare("INSERT INTO accounts (id, phone, created_at) VALUES ('dup-1', '13900000001', 'x')"),
        database.prepare("INSERT INTO accounts (id, phone, created_at) VALUES ('dup-2', '13900000001', 'x')")
      ])
    ).rejects.toThrow(/UNIQUE/)
    expect(await countAll()).toBe(before)
    expect(await listAuditRecords(database, 'sample', 'rolled-back')).toEqual([])
  })
})

describe('auditStatementWhenRowExists', () => {
  it('那一行存在时才记', async () => {
    await runAtomically(database, [
      database.prepare(
        "INSERT INTO accounts (id, phone, created_at) VALUES ('exists-1', '13900000002', 'x')"
      ),
      auditStatementWhenRowExists(database, entry('exists-1'), { table: 'accounts', id: 'exists-1' })
    ])
    expect(await listAuditRecords(database, 'sample', 'exists-1')).toHaveLength(1)
  })

  it('那一行不存在时不记，也不报错', async () => {
    const results = await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('absent'), { table: 'accounts', id: 'no-such-account' })
    ])
    expect(results[0]?.meta.changes).toBe(0)
    expect(await listAuditRecords(database, 'sample', 'absent')).toEqual([])
  })

  it('紧跟在“有就不动、没有才新建”的写入后面：这次新建了才记，早就有了就不记', async () => {
    const insert = (id: string): D1PreparedStatement =>
      database
        .prepare(
          `INSERT INTO accounts (id, phone, created_at) VALUES (?, '13900000003', 'x')
             ON CONFLICT (phone) DO NOTHING`
        )
        .bind(id)
    await runAtomically(database, [
      insert('first-try'),
      auditStatementWhenRowExists(database, entry('first-try'), { table: 'accounts', id: 'first-try' })
    ])
    await runAtomically(database, [
      insert('second-try'),
      auditStatementWhenRowExists(database, entry('second-try'), { table: 'accounts', id: 'second-try' })
    ])
    expect(await listAuditRecords(database, 'sample', 'first-try')).toHaveLength(1)
    expect(await listAuditRecords(database, 'sample', 'second-try')).toEqual([])
  })

  it('表名不合规时报错，不把它拼进 SQL', () => {
    for (const table of ['accounts; DROP TABLE accounts', 'Accounts', 'accounts2', '', '_accounts', 'a b']) {
      expect(
        () => auditStatementWhenRowExists(database, entry('bad-table'), { table, id: 'x' }),
        table
      ).toThrow(RangeError)
    }
    expect(() =>
      auditStatementWhenRowExists(database, entry('bad-table'), { table: 'a-b', id: 'x' })
    ).toThrow('表名不合规：a-b')
  })

  it('编号是作为参数传进去的：编号里写 SQL 也只是一个找不到的编号', async () => {
    const before = await countAll()
    await runAtomically(database, [
      auditStatementWhenRowExists(database, entry('injection'), {
        table: 'accounts',
        id: "x' OR '1'='1"
      })
    ])
    expect(await countAll()).toBe(before)
  })
})

describe('操作记录只追加', () => {
  it('改不了：数据库拒绝，原来的内容不变', async () => {
    await runAtomically(database, [auditStatement(database, entry('immutable'))])
    await expect(
      database.prepare("UPDATE audit_logs SET action = 'tampered' WHERE target_id = 'immutable'").run()
    ).rejects.toThrow(/append-only/)
    await expect(
      database.prepare("UPDATE audit_logs SET detail = '{}' WHERE target_id = 'immutable'").run()
    ).rejects.toThrow(/append-only/)
    const [record] = await listAuditRecords(database, 'sample', 'immutable')
    expect(record?.action).toBe('sample.created')
    expect(record?.detail).toEqual({ note: '样品' })
  })

  it('删不掉：按条件删、整表删，数据库都拒绝', async () => {
    await runAtomically(database, [auditStatement(database, entry('undeletable'))])
    const before = await countAll()
    await expect(
      database.prepare("DELETE FROM audit_logs WHERE target_id = 'undeletable'").run()
    ).rejects.toThrow(/append-only/)
    await expect(database.prepare('DELETE FROM audit_logs').run()).rejects.toThrow(/append-only/)
    expect(await countAll()).toBe(before)
    expect(await listAuditRecords(database, 'sample', 'undeletable')).toHaveLength(1)
  })

  it('放在一批里改也不行，而且同一批的其他写入一起作废', async () => {
    await runAtomically(database, [auditStatement(database, entry('batch-immutable'))])
    await expect(
      runAtomically(database, [
        auditStatement(database, entry('batch-companion')),
        database.prepare("UPDATE audit_logs SET action = 'tampered' WHERE target_id = 'batch-immutable'")
      ])
    ).rejects.toThrow(/append-only/)
    expect(await listAuditRecords(database, 'sample', 'batch-companion')).toEqual([])
    expect((await listAuditRecords(database, 'sample', 'batch-immutable'))[0]?.action).toBe('sample.created')
  })

  it('拒绝之后照样可以继续追加', async () => {
    await expect(database.prepare('DELETE FROM audit_logs').run()).rejects.toThrow()
    await runAtomically(database, [auditStatement(database, entry('after-rejection'))])
    expect(await listAuditRecords(database, 'sample', 'after-rejection')).toHaveLength(1)
  })

  it('操作记录不设外键：它提到的账户和主体不存在，也照样记得下', async () => {
    await runAtomically(database, [
      auditStatement(
        database,
        entry('no-foreign-key', { accountId: 'gone-account', subjectId: 'gone-subject' })
      )
    ])
    expect(await listAuditRecords(database, 'sample', 'no-foreign-key')).toHaveLength(1)
  })
})
