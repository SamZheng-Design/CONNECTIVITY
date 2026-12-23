/**
 * 迁移文件的实测：按编号执行全部迁移之后，数据库是不是我们以为的样子。
 *
 * 表结构里的约束是最后一道防线：程序写错了，数据库也不让错的数据进去。
 * 这里逐条去撞这些约束，确认它们真的在。
 */
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { REQUIRED_TABLES } from '../../src/platform/tables'
import { createMigratedDatabase, listMigrationFiles, MIGRATIONS_DIRECTORY } from '../support/database'
import type { TestDatabase } from '../support/database'

let testDatabase: TestDatabase
let database: D1Database

const NOW = '2026-12-12T13:30:00.000Z'

/** 直接执行一条写入。 */
function run(sql: string, ...values: (string | number | null)[]): Promise<D1Result> {
  return database
    .prepare(sql)
    .bind(...values)
    .run()
}

function insertAccount(id: string, phone: string): Promise<D1Result> {
  return run('INSERT INTO accounts (id, phone, created_at) VALUES (?, ?, ?)', id, phone, NOW)
}

function insertSubject(subject: {
  id: string
  kind: string
  name: string
  level?: string
  owner: string | null
  creator: string
}): Promise<D1Result> {
  return run(
    `INSERT INTO subjects (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    subject.id,
    subject.kind,
    subject.name,
    subject.level ?? 'registered',
    subject.owner,
    subject.creator,
    NOW,
    NOW
  )
}

function insertLoginCode(id: string, extra: { consumedAt?: string | null; sessionId?: string | null } = {}) {
  return run(
    `INSERT INTO login_codes (id, phone, code_hash, created_at, expires_at, consumed_at, consumed_session_id)
     VALUES (?, '13800000000', 'hash', ?, ?, ?, ?)`,
    id,
    NOW,
    NOW,
    extra.consumedAt ?? null,
    extra.sessionId ?? null
  )
}

function insertSession(session: {
  id: string
  token: string
  code: string
  account: string
  subject: string
}) {
  return run(
    `INSERT INTO sessions (id, token_hash, login_code_id, account_id, acting_subject_id, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    session.id,
    session.token,
    session.code,
    session.account,
    session.subject,
    NOW,
    NOW
  )
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  // 两个账户、各自的个人主体、一家企业，供下面的约束测试使用。
  await insertAccount('account-a', '13800000001')
  await insertAccount('account-b', '13800000002')
  await insertSubject({
    id: 'person-a',
    kind: 'person',
    name: '甲',
    owner: 'account-a',
    creator: 'account-a'
  })
  await insertSubject({
    id: 'person-b',
    kind: 'person',
    name: '乙',
    owner: 'account-b',
    creator: 'account-b'
  })
  await insertSubject({ id: 'company-a', kind: 'company', name: '企业甲', owner: null, creator: 'account-a' })
  await insertLoginCode('code-a')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('迁移文件', () => {
  const files = listMigrationFiles()

  it('文件名是四位编号加说明，编号从 0001 起连续，不重复', () => {
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      expect(file).toMatch(/^\d{4}_[a-z][a-z_]*\.sql$/)
    }
    expect(files.map((file) => Number(file.slice(0, 4)))).toEqual(files.map((_, index) => index + 1))
  })

  it('已经写好的迁移不用“有就跳过”的写法：重复执行应当报错，而不是悄悄略过', () => {
    for (const file of files) {
      const sql = readFileSync(`${MIGRATIONS_DIRECTORY}/${file}`, 'utf8')
      expect(sql, file).not.toMatch(/IF NOT EXISTS/i)
    }
  })

  it('每个文件开头都有说明：这些表是什么、由谁读写', () => {
    for (const file of files) {
      const sql = readFileSync(`${MIGRATIONS_DIRECTORY}/${file}`, 'utf8')
      expect(sql.startsWith('-- '), file).toBe(true)
    }
  })
})

describe('迁移建出来的表', () => {
  it('与“应当有的表”清单完全一致：不多也不少', async () => {
    const rows = await database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all<{ name: string }>()
    const created = rows.results
      .map((row) => row.name)
      .filter((name) => !name.startsWith('sqlite_') && !name.startsWith('_cf_') && name !== 'd1_migrations')
    expect(created).toEqual([...REQUIRED_TABLES].sort())
  })

  it('清单里没有重复的表名', () => {
    expect(new Set(REQUIRED_TABLES).size).toBe(REQUIRED_TABLES.length)
  })

  it('操作记录、生意库、项目、参与、演示标记的触发器都在', async () => {
    const rows = await database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
      .all<{ name: string }>()
    expect(rows.results.map((row) => row.name)).toEqual([
      'audit_logs_no_delete',
      'audit_logs_no_update',
      'capital_terms_no_delete',
      'confirmation_version_must_be_current',
      'confirmation_version_must_match_project',
      'confirmations_no_delete',
      'confirmations_no_update',
      'contracts_content_frozen',
      'contracts_no_delete',
      'contracts_signed_is_final',
      'contribution_participation_must_match_project',
      'contribution_requires_account',
      'contributions_amount_frozen',
      'contributions_no_delete',
      'contributions_verified_is_final',
      'debt_must_match_payout',
      'debts_closed_is_final',
      'debts_no_delete',
      'demo_phones_no_delete',
      'demo_phones_phone_is_final',
      'invite_role_must_match_project',
      'ledger_contribution_must_match_project',
      'ledger_contribution_nature_must_match_role',
      'ledger_entries_no_delete',
      'ledger_entries_no_update',
      'listing_project_frozen',
      'notification_target_frozen',
      'notifications_no_delete',
      'offer_project_must_be_live',
      'offer_role_must_be_capital',
      'offer_role_must_match_project',
      'offer_terms_frozen_once_subscribed',
      'offers_no_delete',
      'participation_project_must_be_live',
      'participation_role_must_match_project',
      'payout_amount_frozen',
      'payout_claim_frozen',
      'payout_lines_no_delete',
      'payout_paid_is_final',
      'payout_period_must_match_project',
      'payout_plan_must_fit',
      'peer_ratings_no_delete',
      'period_project_must_be_live',
      'periods_figures_frozen_after_compute',
      'periods_no_delete',
      'periods_settled_is_final',
      'plaza_posts_no_delete',
      'post_identity_frozen',
      'post_project_must_be_public',
      'post_role_must_match_project',
      'project_accounts_no_delete',
      'project_accounts_no_update',
      'project_events_no_delete',
      'project_events_no_update',
      'project_listings_no_delete',
      'projects_demo_is_final',
      'projects_demo_must_match_initiator',
      'projects_no_delete',
      'projects_template_must_be_published',
      'projects_template_must_be_published_on_update',
      'projects_terminated_is_final',
      'proposal_versions_frozen',
      'proposal_versions_no_delete',
      'rating_rated_must_participate',
      'rating_rater_must_be_member',
      'rating_subjects_frozen',
      'resolution_line_is_final',
      'resolution_line_must_match_project',
      'resolution_lines_no_delete',
      'resolutions_closed_is_final',
      'resolutions_no_delete',
      'signature_contract_must_be_pending',
      'signatures_no_delete',
      'signatures_no_update',
      'subjects_demo_is_final',
      'subjects_demo_must_match_account',
      'subscription_must_not_exceed_total',
      'subscription_offer_must_be_open',
      'subscriptions_no_update',
      'template_capital_terms_draft_only_delete',
      'template_capital_terms_draft_only_insert',
      'template_capital_terms_draft_only_update',
      'template_parameters_draft_only_delete',
      'template_parameters_draft_only_insert',
      'template_parameters_draft_only_update',
      'template_parameters_driver_must_exist',
      'template_quantities_draft_only_delete',
      'template_quantities_draft_only_insert',
      'template_quantities_draft_only_update',
      'template_quantities_in_use_no_delete',
      'template_roles_draft_only_delete',
      'template_roles_draft_only_insert',
      'template_roles_draft_only_update',
      'template_versions_frozen_after_publish',
      'template_versions_no_delete_after_publish',
      'template_versions_status_forward_only'
    ])
  })

  it('外键约束是生效的', async () => {
    const row = await database.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>()
    expect(row?.foreign_keys).toBe(1)
  })
})

describe('账户', () => {
  it('一个手机号只能有一个账户', async () => {
    await expect(insertAccount('account-dup', '13800000001')).rejects.toThrow(/UNIQUE/)
  })
})

describe('主体', () => {
  it('种类只能是个人或企业', async () => {
    await expect(
      insertSubject({ id: 's-kind', kind: 'robot', name: '丙', owner: null, creator: 'account-a' })
    ).rejects.toThrow(/CHECK/)
  })

  it('级别只能是已注册、已实名、已开户', async () => {
    await expect(
      insertSubject({
        id: 's-level',
        kind: 'company',
        name: '级别不对',
        level: 'visitor',
        owner: null,
        creator: 'account-a'
      })
    ).rejects.toThrow(/CHECK/)
    for (const level of ['verified', 'onboarded']) {
      await insertSubject({
        id: `s-level-${level}`,
        kind: 'company',
        name: `级别 ${level}`,
        level,
        owner: null,
        creator: 'account-a'
      })
    }
  })

  it('个人主体必须属于一个账户；企业主体不属于任何账户', async () => {
    await expect(
      insertSubject({ id: 's-orphan', kind: 'person', name: '没有主人', owner: null, creator: 'account-a' })
    ).rejects.toThrow(/CHECK/)
    await expect(
      insertSubject({
        id: 's-owned',
        kind: 'company',
        name: '有主人的企业',
        owner: 'account-a',
        creator: 'account-a'
      })
    ).rejects.toThrow(/CHECK/)
  })

  it('一个账户只有一个个人主体', async () => {
    await expect(
      insertSubject({
        id: 'person-a-2',
        kind: 'person',
        name: '甲二',
        owner: 'account-a',
        creator: 'account-a'
      })
    ).rejects.toThrow(/UNIQUE/)
  })

  it('同一个账户不能把同一个企业名称添加两次；不同的账户可以', async () => {
    await expect(
      insertSubject({ id: 'company-a-2', kind: 'company', name: '企业甲', owner: null, creator: 'account-a' })
    ).rejects.toThrow(/UNIQUE/)
    await insertSubject({
      id: 'company-b',
      kind: 'company',
      name: '企业甲',
      owner: null,
      creator: 'account-b'
    })
  })

  it('企业名称不重复的规定只管企业：个人的称呼可以和自己添加的企业同名', async () => {
    await insertAccount('account-c', '13800000003')
    await insertSubject({
      id: 'person-c',
      kind: 'person',
      name: '同名',
      owner: 'account-c',
      creator: 'account-c'
    })
    await insertSubject({ id: 'company-c', kind: 'company', name: '同名', owner: null, creator: 'account-c' })
  })

  it('主体提到的账户必须存在', async () => {
    await expect(
      insertSubject({
        id: 's-ghost',
        kind: 'company',
        name: '没有创建人',
        owner: null,
        creator: 'no-such-account'
      })
    ).rejects.toThrow(/FOREIGN KEY/)
    await expect(
      insertSubject({
        id: 's-ghost-2',
        kind: 'person',
        name: '没有主人',
        owner: 'no-such-account',
        creator: 'account-a'
      })
    ).rejects.toThrow(/FOREIGN KEY/)
  })
})

describe('代表关系', () => {
  const insertRepresentation = (id: string, account: string, subject: string, scope: string) =>
    run(
      'INSERT INTO representations (id, account_id, subject_id, scope, created_at) VALUES (?, ?, ?, ?, ?)',
      id,
      account,
      subject,
      scope,
      NOW
    )

  it('权限范围只能是管理员或经办人', async () => {
    await expect(insertRepresentation('r-scope', 'account-a', 'company-a', 'owner')).rejects.toThrow(/CHECK/)
  })

  it('一个账户对一个主体只有一条代表关系；不同的账户可以代表同一个主体', async () => {
    await insertRepresentation('r-1', 'account-a', 'company-a', 'admin')
    await expect(insertRepresentation('r-2', 'account-a', 'company-a', 'operator')).rejects.toThrow(/UNIQUE/)
    await insertRepresentation('r-3', 'account-b', 'company-a', 'operator')
  })

  it('提到的账户和主体必须存在', async () => {
    await expect(insertRepresentation('r-4', 'no-such-account', 'company-a', 'admin')).rejects.toThrow(
      /FOREIGN KEY/
    )
    await expect(insertRepresentation('r-5', 'account-a', 'no-such-subject', 'admin')).rejects.toThrow(
      /FOREIGN KEY/
    )
  })
})

describe('登录验证码', () => {
  it('新建时试错次数是 0，没用过、没作废，也没有明文', async () => {
    const row = await database
      .prepare(
        `SELECT attempts, consumed_at, consumed_session_id, revoked_at, simulated_code
           FROM login_codes WHERE id = 'code-a'`
      )
      .first()
    expect(row).toEqual({
      attempts: 0,
      consumed_at: null,
      consumed_session_id: null,
      revoked_at: null,
      simulated_code: null
    })
  })

  it('“用掉的时间”和“换成了哪个会话”必须同时有或同时没有', async () => {
    await expect(insertLoginCode('code-half-1', { consumedAt: NOW })).rejects.toThrow(/CHECK/)
    await expect(insertLoginCode('code-half-2', { sessionId: 'session-x' })).rejects.toThrow(/CHECK/)
    await insertLoginCode('code-whole', { consumedAt: NOW, sessionId: 'session-x' })
    await expect(run("UPDATE login_codes SET consumed_at = ? WHERE id = 'code-a'", NOW)).rejects.toThrow(
      /CHECK/
    )
  })
})

describe('会话', () => {
  it('一个验证码只能换一次登录', async () => {
    await insertSession({
      id: 'session-1',
      token: 'token-1',
      code: 'code-a',
      account: 'account-a',
      subject: 'person-a'
    })
    await expect(
      insertSession({
        id: 'session-2',
        token: 'token-2',
        code: 'code-a',
        account: 'account-a',
        subject: 'person-a'
      })
    ).rejects.toThrow(/UNIQUE/)
  })

  it('两个会话的凭证摘要不能相同', async () => {
    await insertLoginCode('code-b')
    await expect(
      insertSession({
        id: 'session-3',
        token: 'token-1',
        code: 'code-b',
        account: 'account-a',
        subject: 'person-a'
      })
    ).rejects.toThrow(/UNIQUE/)
  })

  it('提到的验证码、账户、主体必须存在', async () => {
    await insertLoginCode('code-c')
    await expect(
      insertSession({
        id: 'session-4',
        token: 'token-4',
        code: 'no-such-code',
        account: 'account-a',
        subject: 'person-a'
      })
    ).rejects.toThrow(/FOREIGN KEY/)
    await expect(
      insertSession({
        id: 'session-5',
        token: 'token-5',
        code: 'code-c',
        account: 'no-such-account',
        subject: 'person-a'
      })
    ).rejects.toThrow(/FOREIGN KEY/)
    await expect(
      insertSession({
        id: 'session-6',
        token: 'token-6',
        code: 'code-c',
        account: 'account-a',
        subject: 'no-such-subject'
      })
    ).rejects.toThrow(/FOREIGN KEY/)
  })

  it('新建的会话没有结束时间', async () => {
    const row = await database
      .prepare("SELECT revoked_at FROM sessions WHERE id = 'session-1'")
      .first<{ revoked_at: string | null }>()
    expect(row?.revoked_at).toBeNull()
  })
})
