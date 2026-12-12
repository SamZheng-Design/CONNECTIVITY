/**
 * 账户功能的数据库访问 · 登录与会话。登录验证码、账户、会话三张表的 SQL 在这里。
 * 主体和代表关系两张表见 subjects.repo.ts。运营人员名单（staff）在这里只读：认访问者时顺带查一下。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）。
 *
 * 名字以 Statement 结尾的函数返回的是语句，由 service 放进同一批里整体提交。
 */

/** 登录验证码的一行。 */
export type LoginCodeRow = {
  id: string
  phone: string
  simulated_code: string | null
  created_at: string
  expires_at: string
  attempts: number
  consumed_at: string | null
  revoked_at: string | null
}

/** 一个账户，以及它的个人主体。 */
export type AccountRow = {
  account_id: string
  phone: string
  person_subject_id: string
}

/** 一个有效的会话，带上账户的手机号。 */
export type SessionRow = {
  session_id: string
  account_id: string
  acting_subject_id: string
  phone: string
  created_at: string
  expires_at: string
  /** 这个账户的手机号在不在运营人员名单里：1 在，0 不在。 */
  is_staff: number
}

/**
 * 存下一个新的验证码，前提是这个手机号在限定时间内请求的次数还没到上限。
 * 数次数和写入在同一条语句里完成，所以同时来的多个请求不可能一起越过上限。
 * 执行结果的 changes 为 1 表示存下了，为 0 表示次数已到上限。
 */
export function insertLoginCodeWithinLimitStatement(
  database: D1Database,
  code: {
    id: string
    phone: string
    codeHash: string
    /** 只在短信是模拟的时候有值，供页面显示。 */
    simulatedCode: string | null
    createdAt: string
    expiresAt: string
  },
  limit: { sinceIso: string; maxRequests: number }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO login_codes (id, phone, code_hash, simulated_code, created_at, expires_at)
       SELECT ?, ?, ?, ?, ?, ?
        WHERE (SELECT COUNT(*) FROM login_codes WHERE phone = ? AND created_at > ?) < ?`
    )
    .bind(
      code.id,
      code.phone,
      code.codeHash,
      code.simulatedCode,
      code.createdAt,
      code.expiresAt,
      code.phone,
      limit.sinceIso,
      limit.maxRequests
    )
}

/**
 * 把这个手机号下其他还没用掉的验证码全部作废，保证同一时间只有一个有效。
 * 只有新的那个验证码确实存下了才作废旧的：新的没存下（次数到了上限）时，旧的继续有效。
 */
export function revokeOtherLoginCodesStatement(
  database: D1Database,
  target: { phone: string; keepId: string; nowIso: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE login_codes SET revoked_at = ?
        WHERE phone = ? AND id <> ? AND consumed_at IS NULL AND revoked_at IS NULL
          AND EXISTS (SELECT 1 FROM login_codes WHERE id = ?)`
    )
    .bind(target.nowIso, target.phone, target.keepId, target.keepId)
}

/** 作废一个验证码。已经用掉或已经作废的不会被改动。 */
export function revokeLoginCodeStatement(
  database: D1Database,
  id: string,
  nowIso: string
): D1PreparedStatement {
  return database
    .prepare(
      'UPDATE login_codes SET revoked_at = ? WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL'
    )
    .bind(nowIso, id)
}

/** 按编号取一个验证码。不存在时返回 null。 */
export async function findLoginCode(database: D1Database, id: string): Promise<LoginCodeRow | null> {
  return database
    .prepare(
      `SELECT id, phone, simulated_code, created_at, expires_at, attempts, consumed_at, revoked_at
         FROM login_codes WHERE id = ?`
    )
    .bind(id)
    .first<LoginCodeRow>()
}

/**
 * 给一个验证码记一次尝试。只有它还能用（没用过、没作废、没过期、次数没用完）时才记得上。
 * 判断和记数在同一条语句里完成，所以同时来的多个请求不可能绕过次数上限。
 * 记上之后的次数由同一条语句交回来，不另外再读，所以同时来的多个请求各自拿到的次数互不相同。
 * @returns 记上了，返回这是第几次尝试（从 1 开始）；这个验证码已经不能用了，返回 null
 */
export async function registerLoginAttempt(
  database: D1Database,
  id: string,
  nowIso: string,
  maxAttempts: number
): Promise<number | null> {
  const row = await database
    .prepare(
      `UPDATE login_codes SET attempts = attempts + 1
        WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ? AND attempts < ?
        RETURNING attempts`
    )
    .bind(id, nowIso, maxAttempts)
    .first<{ attempts: number }>()
  return row?.attempts ?? null
}

/**
 * 一次登录的凭据：哪个验证码、换成哪个会话。
 * 登录那一批里靠后的语句用它确认“验证码正是被这一次请求用掉的”，确认不了就什么也不写。
 */
export type LoginProof = {
  loginCodeId: string
  sessionId: string
}

const PROVEN = 'EXISTS (SELECT 1 FROM login_codes WHERE id = ? AND consumed_session_id = ?)'

/**
 * 核对验证码并把它用掉。摘要相符、且它还没被用掉时才成功。
 * 核对和用掉在同一条语句里完成，所以一个验证码只可能成功一次。
 * 执行结果的 changes 为 1 表示验证码正确并已用掉，为 0 表示不正确或已经不能用。
 */
export function consumeLoginCodeStatement(
  database: D1Database,
  attempt: { codeHash: string; nowIso: string },
  proof: LoginProof
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE login_codes SET consumed_at = ?, consumed_session_id = ?
        WHERE id = ? AND code_hash = ? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?`
    )
    .bind(attempt.nowIso, proof.sessionId, proof.loginCodeId, attempt.codeHash, attempt.nowIso)
}

/** 按手机号取账户和它的个人主体。还没注册时返回 null。 */
export async function findAccountByPhone(database: D1Database, phone: string): Promise<AccountRow | null> {
  return database
    .prepare(
      `SELECT accounts.id AS account_id, accounts.phone AS phone, subjects.id AS person_subject_id
         FROM accounts
         JOIN subjects ON subjects.owner_account_id = accounts.id AND subjects.kind = 'person'
        WHERE accounts.phone = ?`
    )
    .bind(phone)
    .first<AccountRow>()
}

/** 新建一个账户。这个手机号已经有账户时什么也不做；验证码不是被这一次请求用掉的，也什么都不做。 */
export function insertAccountStatement(
  database: D1Database,
  account: { id: string; phone: string; createdAt: string },
  proof: LoginProof
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO accounts (id, phone, created_at)
       SELECT ?, ?, ? WHERE ${PROVEN}
           ON CONFLICT (phone) DO NOTHING`
    )
    .bind(account.id, account.phone, account.createdAt, proof.loginCodeId, proof.sessionId)
}

/**
 * 新建一个会话，一开始代表账户自己的个人主体。
 * 账户和个人主体按手机号现查，所以不管它们是这一批里刚建的还是早就有的，都能接上。
 * 验证码不是被这一次请求用掉的，就什么都不做。
 */
export function insertSessionStatement(
  database: D1Database,
  session: { tokenHash: string; phone: string; createdAt: string; expiresAt: string },
  proof: LoginProof
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO sessions
         (id, token_hash, login_code_id, account_id, acting_subject_id, created_at, expires_at)
       SELECT ?, ?, ?, accounts.id, subjects.id, ?, ?
         FROM accounts
         JOIN subjects ON subjects.owner_account_id = accounts.id AND subjects.kind = 'person'
        WHERE accounts.phone = ? AND ${PROVEN}`
    )
    .bind(
      proof.sessionId,
      session.tokenHash,
      proof.loginCodeId,
      session.createdAt,
      session.expiresAt,
      session.phone,
      proof.loginCodeId,
      proof.sessionId
    )
}

/** 按凭证的摘要取一个仍然有效的会话。没有、已退出或已过期时返回 null。 */
export async function findActiveSession(
  database: D1Database,
  tokenHash: string,
  nowIso: string
): Promise<SessionRow | null> {
  return database
    .prepare(
      `SELECT sessions.id AS session_id, sessions.account_id AS account_id,
              sessions.acting_subject_id AS acting_subject_id, accounts.phone AS phone,
              sessions.created_at AS created_at, sessions.expires_at AS expires_at,
              EXISTS (SELECT 1 FROM staff WHERE staff.phone = accounts.phone) AS is_staff
         FROM sessions
         JOIN accounts ON accounts.id = sessions.account_id
        WHERE sessions.token_hash = ? AND sessions.revoked_at IS NULL AND sessions.expires_at > ?`
    )
    .bind(tokenHash, nowIso)
    .first<SessionRow>()
}

/** 把一个会话“现在代表的主体”换成另一个。 */
export function updateActingSubjectStatement(
  database: D1Database,
  sessionId: string,
  subjectId: string
): D1PreparedStatement {
  return database.prepare('UPDATE sessions SET acting_subject_id = ? WHERE id = ?').bind(subjectId, sessionId)
}

/** 结束一个会话。已经结束的不会被改动。 */
export function revokeSessionStatement(
  database: D1Database,
  sessionId: string,
  nowIso: string
): D1PreparedStatement {
  return database
    .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(nowIso, sessionId)
}
