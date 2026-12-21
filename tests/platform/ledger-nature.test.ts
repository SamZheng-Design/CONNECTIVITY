/**
 * 迁移 0026 的实测：台账的旧流水补上「钱的性质」时，补得对不对；推不出来的时候是不是停下而不是猜。
 *
 * 台账只追加（R8），而这份迁移要重建这张表、把旧行抄过去。抄错一行，那一笔钱的性质就一直是错的，
 * 而且事后没有人看得出来。所以单独测：停在 0026 之前，放进各种流水，再执行 0026，逐行核对。
 *
 * 这里的数据是直接写库的：要造的是「0026 之前的旧数据」，那时候的写入入口已经不存在了。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyMigrationFile, createDatabaseMigratedBefore } from '../support/database'
import type { TestDatabase } from '../support/database'

const MIGRATION = '0026_ledger_nature.sql'
const NOW = '2027-03-01T00:00:00.000Z'

/** 0026 之前就有的那几列。迁移前后逐行比对的就是它们。 */
const OLD_COLUMNS = `id, project_id, direction, kind, amount_cents, summary,
       period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id`

async function run(database: D1Database, sql: string, ...values: (string | number | null)[]): Promise<void> {
  await database
    .prepare(sql)
    .bind(...values)
    .run()
}

/**
 * 放进一个运营中的项目：
 *   三个角色——投资人（不借款）、出借人（借款）、房东（成本段）；两项已到位的现金出资；
 *   两期已结算。第 1 期房东和投资人都只付了一部分，各记了一笔欠款；第 2 期把两笔欠款各补了一些。
 * 以及 0026 之前的十一笔流水，五个种类都有。
 */
async function seedOldLedger(database: D1Database): Promise<void> {
  const people = ['init', 'inv', 'lend', 'land']
  for (const [index, key] of people.entries()) {
    await run(
      database,
      `INSERT INTO accounts (id, phone, created_at) VALUES (?, ?, ?)`,
      `acc-${key}`,
      `1390000010${index}`,
      NOW
    )
    await run(
      database,
      `INSERT INTO subjects (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at)
       VALUES (?, 'person', ?, 'registered', ?, ?, ?, ?)`,
      `sub-${key}`,
      `主体${key}`,
      `acc-${key}`,
      `acc-${key}`,
      NOW,
      NOW
    )
  }
  await run(
    database,
    `INSERT INTO projects
       (id, code, name, summary, background, initiator_subject_id, stage, visibility,
        created_by_account_id, created_at, published_at, updated_at)
     VALUES ('proj', 'P-0001', '旧项目', '一句话', '', 'sub-init', 'operating', 'public', 'acc-init', ?, ?, ?)`,
    NOW,
    NOW,
    NOW
  )
  await run(
    database,
    `INSERT INTO project_roles (id, project_id, name, category, stage, reward, weight, lends)
     VALUES ('role-inv', 'proj', '投资人', 'capital', 'distribution', 'residual', 1, 0)`
  )
  await run(
    database,
    `INSERT INTO project_roles (id, project_id, name, category, stage, reward, amount_cents, lends)
     VALUES ('role-lend', 'proj', '出借人', 'capital', 'distribution', 'fixed', 0, 1)`
  )
  await run(
    database,
    `INSERT INTO project_roles (id, project_id, name, category, stage, reward, amount_cents, lends)
     VALUES ('role-land', 'proj', '房东', 'resource', 'cost', 'fixed', 8000000, 0)`
  )
  for (const key of ['inv', 'lend', 'land']) {
    await run(
      database,
      `INSERT INTO project_participations (id, project_id, role_id, subject_id, created_at, created_by_account_id)
       VALUES (?, 'proj', ?, ?, ?, 'acc-init')`,
      `part-${key}`,
      `role-${key}`,
      `sub-${key}`,
      NOW
    )
  }
  await run(
    database,
    `INSERT INTO project_accounts (id, project_id, provider, external_id, opened_at, opened_by_account_id)
     VALUES ('pa', 'proj', 'simulated', 'simulated:acct:proj', ?, 'acc-init')`,
    NOW
  )
  for (const [key, roleName, cents] of [
    ['inv', '投资人', 60_000_000],
    ['lend', '出借人', 40_000_000]
  ] as const) {
    await run(
      database,
      `INSERT INTO contributions
         (id, project_id, participation_id, subject_id, role_name, kind, amount_cents, status,
          delivered_at, verified_at, created_at, created_by_account_id)
       VALUES (?, 'proj', ?, ?, ?, 'cash', ?, 'verified', ?, ?, ?, 'acc-init')`,
      `c-${key}`,
      `part-${key}`,
      `sub-${key}`,
      roleName,
      cents,
      NOW,
      NOW,
      NOW
    )
  }
  for (const sequence of [1, 2]) {
    await run(
      database,
      `INSERT INTO settlement_periods
         (id, project_id, sequence, label, status, computed_at, settled_at, created_at, created_by_account_id)
       VALUES (?, 'proj', ?, ?, 'settled', ?, ?, ?, 'acc-init')`,
      `per-${sequence}`,
      sequence,
      `第 ${sequence} 期`,
      NOW,
      NOW,
      NOW
    )
  }
  // 分账行：[编号, 哪一期, 哪一行参与, 谁, 角色名, 在哪一段, 应得, 实付, 没付的怎么办, 支付流水号]
  const lines = [
    [
      'line-land-1',
      'per-1',
      'part-land',
      'sub-land',
      '房东',
      'cost',
      8_000_000,
      5_000_000,
      'deferred',
      'pay-land-1'
    ],
    [
      'line-inv-1',
      'per-1',
      'part-inv',
      'sub-inv',
      '投资人',
      'distribution',
      10_000_000,
      6_000_000,
      'deferred',
      'pay-inv-1'
    ],
    ['line-land-2', 'per-2', 'part-land', 'sub-land', '房东', 'cost', 8_000_000, null, null, 'pay-land-2']
  ] as const
  for (const [id, period, part, subject, roleName, stage, amount, pay, rest, external] of lines) {
    await run(
      database,
      `INSERT INTO payout_lines
         (id, period_id, project_id, participation_id, subject_id, role_name, stage, amount_cents,
          status, paid_at, external_id, position, pay_cents, rest)
       VALUES (?, ?, 'proj', ?, ?, ?, ?, ?, 'paid', ?, ?, 1, ?, ?)`,
      id,
      period,
      part,
      subject,
      roleName,
      stage,
      amount,
      NOW,
      external,
      pay,
      rest
    )
  }
  // 两笔欠款：房东那一笔出自成本段，补完了；投资人那一笔出自分配段，还欠着。
  await run(
    database,
    `INSERT INTO payout_debts
       (id, project_id, period_id, payout_id, subject_id, role_name, amount_cents, paid_cents, status, created_at, closed_at)
     VALUES ('debt-land', 'proj', 'per-1', 'line-land-1', 'sub-land', '房东', 3000000, 3000000, 'paid', ?, ?)`,
    NOW,
    NOW
  )
  await run(
    database,
    `INSERT INTO payout_debts
       (id, project_id, period_id, payout_id, subject_id, role_name, amount_cents, paid_cents, status, created_at)
     VALUES ('debt-inv', 'proj', 'per-1', 'line-inv-1', 'sub-inv', '投资人', 4000000, 1000000, 'open', ?)`,
    NOW
  )
  // 旧流水：[编号, 方向, 种类, 金额, 哪一期, 对方, 对应哪项出资, 支付流水号]
  const entries = [
    ['e-inv', 'in', 'contribution', 60_000_000, null, 'sub-inv', 'c-inv', 'x-inv'],
    ['e-lend', 'in', 'contribution', 40_000_000, null, 'sub-lend', 'c-lend', 'x-lend'],
    ['e-rev-1', 'in', 'revenue', 12_000_000, 'per-1', null, null, ''],
    ['e-land-1', 'out', 'payout', 5_000_000, 'per-1', 'sub-land', null, 'pay-land-1'],
    ['e-inv-1', 'out', 'payout', 6_000_000, 'per-1', 'sub-inv', null, 'pay-inv-1'],
    ['e-exp-1', 'out', 'expense', 1_000_000, 'per-1', null, null, ''],
    ['e-rev-2', 'in', 'revenue', 20_000_000, 'per-2', null, null, ''],
    ['e-land-2', 'out', 'payout', 8_000_000, 'per-2', 'sub-land', null, 'pay-land-2'],
    // 补付欠款的两笔：流水号对不上任何一行分账，里面带着欠款的编号。
    ['e-repay-land', 'out', 'payout', 3_000_000, 'per-2', 'sub-land', null, 'simulated:pay:debt-land:aaaa'],
    ['e-repay-inv', 'out', 'payout', 1_000_000, 'per-2', 'sub-inv', null, 'simulated:pay:debt-inv:bbbb'],
    ['e-fix', 'in', 'correction', 100, null, null, null, '']
  ] as const
  for (const [id, direction, kind, cents, period, subject, contribution, external] of entries) {
    await run(
      database,
      `INSERT INTO ledger_entries
         (id, project_id, direction, kind, amount_cents, summary,
          period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id)
       VALUES (?, 'proj', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'acc-init')`,
      id,
      direction,
      kind,
      cents,
      `旧流水 ${id}`,
      period,
      subject,
      contribution,
      external,
      NOW
    )
  }
}

describe('迁移 0026：旧流水补上钱的性质', () => {
  let testDatabase: TestDatabase
  let database: D1Database
  let before: Record<string, unknown>[]

  beforeAll(async () => {
    testDatabase = await createDatabaseMigratedBefore(26)
    database = testDatabase.database
    await seedOldLedger(database)
    before = (await database.prepare(`SELECT ${OLD_COLUMNS} FROM ledger_entries ORDER BY id`).all()).results
    await applyMigrationFile(database, MIGRATION)
  })

  afterAll(async () => {
    await testDatabase.dispose()
  })

  it('旧行一条不少，原有的各列一个字不改', async () => {
    const after = await database.prepare(`SELECT ${OLD_COLUMNS} FROM ledger_entries ORDER BY id`).all()
    expect(before).toHaveLength(11)
    expect(after.results).toEqual(before)
  })

  it('每一笔的性质都对：出资看角色是不是借款，分给各方的看分账行在哪一段，补付的看欠款出自哪一行', async () => {
    const rows = await database
      .prepare(`SELECT id, nature FROM ledger_entries ORDER BY id`)
      .all<{ id: string; nature: string }>()
    expect(Object.fromEntries(rows.results.map((row) => [row.id, row.nature]))).toEqual({
      'e-inv': 'investment',
      'e-lend': 'loan',
      'e-rev-1': 'revenue',
      'e-land-1': 'cost',
      'e-inv-1': 'distribution',
      'e-exp-1': 'expense',
      'e-rev-2': 'revenue',
      'e-land-2': 'cost',
      'e-repay-land': 'cost',
      'e-repay-inv': 'distribution',
      'e-fix': 'correction'
    })
  })

  it('重建之后台账照样只追加：改不了、删不掉；索引也都建回来了', async () => {
    await expect(
      run(database, `UPDATE ledger_entries SET amount_cents = 1 WHERE id = 'e-inv'`)
    ).rejects.toThrow(/append-only/)
    await expect(
      run(database, `UPDATE ledger_entries SET nature = 'loan' WHERE id = 'e-inv'`)
    ).rejects.toThrow(/append-only/)
    await expect(run(database, `DELETE FROM ledger_entries WHERE id = 'e-inv'`)).rejects.toThrow(
      /cannot be deleted/
    )
    const indexes = await database
      .prepare(
        `SELECT name FROM sqlite_master
          WHERE type = 'index' AND tbl_name = 'ledger_entries' AND name NOT LIKE 'sqlite_%' ORDER BY name`
      )
      .all<{ name: string }>()
    expect(indexes.results.map((row) => row.name)).toEqual([
      'ledger_entries_by_project',
      'ledger_entries_one_expense_per_period',
      'ledger_entries_one_per_contribution',
      'ledger_entries_one_revenue_per_period'
    ])
    const leftover = await database
      .prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'ledger_entries_next'`)
      .first<{ n: number }>()
    expect(leftover?.n).toBe(0)
  })

  /** 往新表里记一笔。只给种类和性质，其余用固定的值。 */
  function insertEntry(
    id: string,
    kind: string,
    nature: string | null,
    period: string | null
  ): Promise<void> {
    return run(
      database,
      `INSERT INTO ledger_entries
         (id, project_id, direction, kind, nature, amount_cents, summary, period_id, occurred_at, created_by_account_id)
       VALUES (?, 'proj', 'out', ?, ?, 100, '一笔', ?, ?, 'acc-init')`,
      id,
      kind,
      nature,
      period,
      NOW
    )
  }

  it('性质必须给，而且只能是那十一种之一', async () => {
    await expect(insertEntry('n-null', 'payout', null, 'per-2')).rejects.toThrow(/NOT NULL/)
    await expect(insertEntry('n-odd', 'payout', 'bonus', 'per-2')).rejects.toThrow(/CHECK/)
  })

  it('种类和性质要对得上：出资到位不能是成本，分给各方的钱不能是投资款，经营收款只能是经营收款', async () => {
    await expect(insertEntry('m-1', 'contribution', 'cost', null)).rejects.toThrow(/CHECK/)
    await expect(insertEntry('m-2', 'payout', 'investment', 'per-2')).rejects.toThrow(/CHECK/)
    await expect(insertEntry('m-3', 'payout', 'revenue', 'per-2')).rejects.toThrow(/CHECK/)
    await expect(insertEntry('m-4', 'correction', 'cost', null)).rejects.toThrow(/CHECK/)
    // 一期只记一次经营收款，所以换一种对不上的写法：经营收款这一种，性质写成别的。
    await expect(insertEntry('m-5', 'revenue', 'share', 'per-2')).rejects.toThrow(/CHECK/)
  })

  it('以后才会用到的四种性质现在就记得进去：债务利息、归还本金、收入分成、分红', async () => {
    for (const nature of ['interest', 'principal', 'share', 'dividend']) {
      await insertEntry(`later-${nature}`, 'payout', nature, 'per-2')
    }
    const rows = await database
      .prepare(`SELECT nature FROM ledger_entries WHERE id LIKE 'later-%' ORDER BY nature`)
      .all<{ nature: string }>()
    expect(rows.results.map((row) => row.nature)).toEqual(['dividend', 'interest', 'principal', 'share'])
  })
})

describe('迁移 0026：推不出性质的时候停下，不猜', () => {
  let testDatabase: TestDatabase
  let database: D1Database

  beforeAll(async () => {
    testDatabase = await createDatabaseMigratedBefore(26)
    database = testDatabase.database
    await seedOldLedger(database)
  })

  afterAll(async () => {
    await testDatabase.dispose()
  })

  it('有一笔分给各方的钱对不上任何分账行、也对不上任何欠款：迁移报错，旧台账原样留着', async () => {
    await run(
      database,
      `INSERT INTO ledger_entries
         (id, project_id, direction, kind, amount_cents, summary, period_id, subject_id, external_id,
          occurred_at, created_by_account_id)
       VALUES ('orphan', 'proj', 'out', 'payout', 100, '对不上的一笔', 'per-2', 'sub-land', 'pay-nobody', ?, 'acc-init')`,
      NOW
    )
    const before = await database.prepare(`SELECT ${OLD_COLUMNS} FROM ledger_entries ORDER BY id`).all()

    await expect(applyMigrationFile(database, MIGRATION)).rejects.toThrow(/NOT NULL constraint failed/)

    const after = await database.prepare(`SELECT ${OLD_COLUMNS} FROM ledger_entries ORDER BY id`).all()
    expect(after.results).toHaveLength(12)
    expect(after.results).toEqual(before.results)
    // 旧表还是旧表：没有 nature 这一列。
    const columns = await database.prepare(`PRAGMA table_info(ledger_entries)`).all<{ name: string }>()
    expect(columns.results.map((column) => column.name)).not.toContain('nature')
  })
})
