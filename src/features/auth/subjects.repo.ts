/**
 * 账户功能的数据库访问 · 主体与代表关系。主体、代表关系两张表的 SQL 在这里。
 * 登录验证码、账户、会话三张表见 repo.ts。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 subjects.service.ts）。
 */
import { rowExistsClause } from '../../platform/database'
import type { RowProof } from '../../platform/database'
import type { LoginProof } from './repo'

/** 账户可以代表的一个主体。scope 是账户与它的关系：owner、admin 或 operator。 */
export type SubjectRow = {
  id: string
  kind: string
  name: string
  level: string
  scope: string
}

/**
 * 给一个手机号的账户建个人主体。这个账户已经有个人主体时什么也不做。
 * 账户按手机号现查，所以不管账户是这一批里刚建的还是早就有的，都能接上。
 * 只在登录那一批里使用：验证码不是被这一次请求用掉的，就什么都不做。
 *
 * 是不是演示主体在这里当场算出来：手机号在演示名单上就是（migrations/0020_demo.sql）。
 * 数据库的触发器会核对这个标记，算错或者漏算，整条插入被拒绝。
 */
export function insertPersonSubjectStatement(
  database: D1Database,
  subject: { id: string; phone: string; name: string; createdAt: string },
  proof: LoginProof
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT OR IGNORE INTO subjects
         (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at, is_demo)
       SELECT ?, 'person', ?, 'registered', accounts.id, accounts.id, ?, ?,
              EXISTS (SELECT 1 FROM demo_phones WHERE demo_phones.phone = accounts.phone)
         FROM accounts
        WHERE accounts.phone = ?
          AND EXISTS (SELECT 1 FROM login_codes WHERE id = ? AND consumed_session_id = ?)`
    )
    .bind(
      subject.id,
      subject.name,
      subject.createdAt,
      subject.createdAt,
      subject.phone,
      proof.loginCodeId,
      proof.sessionId
    )
}

/** 列出一个账户可以代表的全部主体：自己的个人主体排第一，后面是所代表的企业，按建立的先后。 */
export async function listSubjectsForAccount(database: D1Database, accountId: string): Promise<SubjectRow[]> {
  const rows = await database
    .prepare(
      `SELECT id, kind, name, level, 'owner' AS scope, 0 AS position, created_at AS linked_at
         FROM subjects
        WHERE kind = 'person' AND owner_account_id = ?
       UNION ALL
       SELECT subjects.id, subjects.kind, subjects.name, subjects.level, representations.scope AS scope,
              1 AS position, representations.created_at AS linked_at
         FROM representations
         JOIN subjects ON subjects.id = representations.subject_id
        WHERE representations.account_id = ?
        ORDER BY position, linked_at, id`
    )
    .bind(accountId, accountId)
    .all<SubjectRow>()
  return rows.results
}

/**
 * 新建一个企业主体。这个账户已经添加过同名企业时什么也不做。
 * 执行结果的 changes 为 1 表示建了，为 0 表示重名。
 */
export function insertCompanySubjectStatement(
  database: D1Database,
  subject: { id: string; name: string; createdByAccountId: string; createdAt: string }
): D1PreparedStatement {
  return database
    .prepare(
      // 最后一项是演示标记：建它的账户在演示名单上，它就是演示主体（migrations/0020_demo.sql）。
      `INSERT OR IGNORE INTO subjects
         (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at, is_demo)
       VALUES (?, 'company', ?, 'registered', NULL, ?, ?, ?,
               EXISTS (SELECT 1 FROM demo_phones AS d
                         JOIN accounts AS a ON a.phone = d.phone
                        WHERE a.id = ?))`
    )
    .bind(
      subject.id,
      subject.name,
      subject.createdByAccountId,
      subject.createdAt,
      subject.createdAt,
      subject.createdByAccountId
    )
}

/** 建立代表关系。只有当那个主体确实存在时才建立，所以可以紧跟在“新建企业主体”后面放进同一批。 */
export function insertRepresentationStatement(
  database: D1Database,
  representation: { id: string; accountId: string; subjectId: string; scope: string; createdAt: string }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO representations (id, account_id, subject_id, scope, created_at)
       SELECT ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM subjects WHERE id = ?)`
    )
    .bind(
      representation.id,
      representation.accountId,
      representation.subjectId,
      representation.scope,
      representation.createdAt,
      representation.subjectId
    )
}

/** 改一个主体的名称。 */
export function renameSubjectStatement(
  database: D1Database,
  subjectId: string,
  name: string,
  nowIso: string
): D1PreparedStatement {
  return database
    .prepare('UPDATE subjects SET name = ?, updated_at = ? WHERE id = ?')
    .bind(name, nowIso, subjectId)
}

/**
 * 把一个主体的认证级别从“已注册”升为“已实名”，可以同时把名称换成认证的名称。
 * 只在认证审核那一批里使用：凭据确认不了“申请正是被这一次审核通过的”，就什么都不做。
 * @param subject.name 认证的名称；为 null 时名称不变
 */
export function markSubjectVerifiedStatement(
  database: D1Database,
  subject: { id: string; name: string | null; nowIso: string },
  proof: RowProof
): D1PreparedStatement {
  const exists = rowExistsClause(proof)
  return database
    .prepare(
      `UPDATE subjects SET level = 'verified', name = COALESCE(?, name), updated_at = ?
        WHERE id = ? AND level = 'registered' AND ${exists.sql}`
    )
    .bind(subject.name, subject.nowIso, subject.id, ...exists.values)
}

/**
 * 把一个主体的认证级别从“已实名”升为“已开户”。
 * 只升已实名的：已注册的不能跳级，已经开户的不重复办。所以它改到 0 行就是没办成。
 */
export function markSubjectOnboardedStatement(
  database: D1Database,
  subject: { id: string; nowIso: string }
): D1PreparedStatement {
  return database
    .prepare(`UPDATE subjects SET level = 'onboarded', updated_at = ? WHERE id = ? AND level = 'verified'`)
    .bind(subject.nowIso, subject.id)
}

/** 一家企业的一位代表：管理员或经办人，以及他本人的称呼和认证级别。 */
export type RepresentativeRow = {
  representation_id: string
  account_id: string
  phone: string
  scope: string
  created_at: string
  person_name: string
  person_level: string
}

/** 列出一家企业的全部代表：管理员排前面，后面是经办人，按授权的先后。 */
export async function listRepresentativesOfSubject(
  database: D1Database,
  subjectId: string
): Promise<RepresentativeRow[]> {
  const rows = await database
    .prepare(
      `SELECT representations.id AS representation_id, representations.account_id AS account_id,
              accounts.phone AS phone, representations.scope AS scope, representations.created_at AS created_at,
              subjects.name AS person_name, subjects.level AS person_level
         FROM representations
         JOIN accounts ON accounts.id = representations.account_id
         JOIN subjects ON subjects.owner_account_id = accounts.id AND subjects.kind = 'person'
        WHERE representations.subject_id = ?
        ORDER BY CASE representations.scope WHEN 'admin' THEN 0 ELSE 1 END,
                 representations.created_at, representations.id`
    )
    .bind(subjectId)
    .all<RepresentativeRow>()
  return rows.results
}

/** 按手机号取账户的编号。还没注册时返回 null。 */
export async function findAccountIdByPhone(database: D1Database, phone: string): Promise<string | null> {
  const row = await database
    .prepare('SELECT id FROM accounts WHERE phone = ?')
    .bind(phone)
    .first<{ id: string }>()
  return row?.id ?? null
}

/** 一条代表关系：属于哪个主体、哪个账户、权限范围。 */
export type RepresentationRow = {
  id: string
  account_id: string
  subject_id: string
  scope: string
}

/** 按编号取一条代表关系。不存在时返回 null。 */
export async function findRepresentation(
  database: D1Database,
  id: string
): Promise<RepresentationRow | null> {
  return database
    .prepare('SELECT id, account_id, subject_id, scope FROM representations WHERE id = ?')
    .bind(id)
    .first<RepresentationRow>()
}

/** 取这个账户对这个主体的代表关系。这个账户不能代表这个主体时返回 null。 */
export async function findRepresentationOf(
  database: D1Database,
  accountId: string,
  subjectId: string
): Promise<RepresentationRow | null> {
  return database
    .prepare(
      'SELECT id, account_id, subject_id, scope FROM representations WHERE account_id = ? AND subject_id = ?'
    )
    .bind(accountId, subjectId)
    .first<RepresentationRow>()
}

/** 一家企业现在有几位经办人。 */
export async function countOperators(database: D1Database, subjectId: string): Promise<number> {
  const row = await database
    .prepare("SELECT COUNT(*) AS total FROM representations WHERE subject_id = ? AND scope = 'operator'")
    .bind(subjectId)
    .first<{ total: number }>()
  return row?.total ?? 0
}

/**
 * 授权一位经办人：给一个账户建立对这家企业的代表关系，权限范围是经办人。
 * 四个条件在同一条语句里核对，全部满足才写入，所以同时来的请求不可能绕过：
 *   经办人数还没到上限；企业已经通过认证；被授权的人本人已经实名；授权的人此刻仍是这家企业的管理员。
 * 这个账户已经是这家企业的代表时什么也不做。执行结果的 changes 为 1 表示授权了。
 */
export function insertOperatorStatement(
  database: D1Database,
  operator: {
    id: string
    accountId: string
    subjectId: string
    grantedByAccountId: string
    createdAt: string
  },
  maxOperators: number
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT OR IGNORE INTO representations (id, account_id, subject_id, scope, created_at)
       SELECT ?, ?, ?, 'operator', ?
        WHERE (SELECT COUNT(*) FROM representations WHERE subject_id = ? AND scope = 'operator') < ?
          AND EXISTS (SELECT 1 FROM subjects WHERE id = ? AND kind = 'company' AND level <> 'registered')
          AND EXISTS (SELECT 1 FROM subjects
                       WHERE owner_account_id = ? AND kind = 'person' AND level <> 'registered')
          AND EXISTS (SELECT 1 FROM representations
                       WHERE account_id = ? AND subject_id = ? AND scope = 'admin')`
    )
    .bind(
      operator.id,
      operator.accountId,
      operator.subjectId,
      operator.createdAt,
      operator.subjectId,
      maxOperators,
      operator.subjectId,
      operator.accountId,
      operator.grantedByAccountId,
      operator.subjectId
    )
}

/**
 * 撤销一位经办人。只删经办人，删不掉管理员；撤销的人此刻必须仍是这家企业的管理员。
 * 执行结果的 changes 为 1 表示撤销了。
 */
export function deleteOperatorStatement(
  database: D1Database,
  target: { representationId: string; subjectId: string; revokedByAccountId: string }
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM representations
        WHERE id = ? AND subject_id = ? AND scope = 'operator'
          AND EXISTS (SELECT 1 FROM representations AS mine
                       WHERE mine.account_id = ? AND mine.subject_id = ? AND mine.scope = 'admin')`
    )
    .bind(target.representationId, target.subjectId, target.revokedByAccountId, target.subjectId)
}
