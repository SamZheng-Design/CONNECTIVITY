/**
 * 账户功能的数据库访问 · 主体与代表关系。主体、代表关系两张表的 SQL 在这里。
 * 登录验证码、账户、会话三张表见 repo.ts。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 subjects.service.ts）。
 */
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
 */
export function insertPersonSubjectStatement(
  database: D1Database,
  subject: { id: string; phone: string; name: string; createdAt: string },
  proof: LoginProof
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT OR IGNORE INTO subjects
         (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at)
       SELECT ?, 'person', ?, 'registered', accounts.id, accounts.id, ?, ?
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
      `INSERT OR IGNORE INTO subjects
         (id, kind, name, level, owner_account_id, created_by_account_id, created_at, updated_at)
       VALUES (?, 'company', ?, 'registered', NULL, ?, ?, ?)`
    )
    .bind(subject.id, subject.name, subject.createdByAccountId, subject.createdAt, subject.createdAt)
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
