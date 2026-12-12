/**
 * 账户功能的业务流程 · 登录与会话。
 *
 * 负责：发验证码、核对验证码并登录（新号码自动注册）、从登录凭证认出访问者、切换身份、退出。
 * 不负责：主体和代表关系的维护（见 subjects.service.ts）；登录凭证怎样放进浏览器（见 session.ts）。
 *
 * 秘密只以摘要的形式进数据库：验证码和登录凭证都是。模拟短信时另存一份验证码原文供页面显示，
 * 接入真实短信后那一列恒为空。
 */
import { canActAs } from '../../domain/permissions/representation'
import { isStaffPhone } from '../../domain/permissions/staff'
import { newId, randomDigits, randomToken, sha256Hex } from '../../platform/crypto'
import { runAtomically } from '../../platform/database'
import type { Operation } from '../../platform/operation'
import { auditStatement, auditStatementWhenRowExists } from '../../platform/repo'
import { addSeconds, toIso } from '../../platform/time'
import type { Viewer } from '../../platform/viewer'
import type { SmsProvider } from '../../providers/sms'
import {
  consumeLoginCodeStatement,
  findAccountByPhone,
  findActiveSession,
  findLoginCode,
  insertAccountStatement,
  insertLoginCodeWithinLimitStatement,
  insertSessionStatement,
  registerLoginAttempt,
  revokeLoginCodeStatement,
  revokeOtherLoginCodesStatement,
  revokeSessionStatement,
  updateActingSubjectStatement
} from './repo'
import type { LoginCodeRow } from './repo'
import {
  LOGIN_CODE_LENGTH,
  LOGIN_CODE_MAX_ATTEMPTS,
  LOGIN_CODE_TTL_SECONDS,
  LOGIN_CODE_WINDOW_LIMIT,
  LOGIN_CODE_WINDOW_SECONDS,
  maskPhone,
  SESSION_TTL_SECONDS
} from './schema'
import { insertPersonSubjectStatement } from './subjects.repo'
import { listViewerSubjects } from './subjects.service'

/** 验证码的摘要。把验证码的编号一起算进去，这样同一个六位数在不同的验证码上摘要不同。 */
async function hashLoginCode(loginCodeId: string, code: string): Promise<string> {
  return sha256Hex(`${loginCodeId}:${code}`)
}

/** 新注册的账户，个人身份的默认称呼：用户加手机号后四位。用户之后可以自己改。 */
export function defaultPersonName(phone: string): string {
  return `用户${phone.slice(-4)}`
}

/** 请求验证码的结果。 */
export type RequestCodeResult =
  | { status: 'sent'; loginCodeId: string }
  /** 这个手机号请求得太频繁。 */
  | { status: 'rate_limited' }
  /** 短信没有发出去。 */
  | { status: 'send_failed' }

/**
 * 给一个手机号发登录验证码。同一个手机号同一时间只有最新的一个验证码有效。
 * @param phone 已经核对过的 11 位手机号
 */
export async function requestLoginCode(
  database: D1Database,
  sms: SmsProvider,
  phone: string,
  operation: Operation
): Promise<RequestCodeResult> {
  const id = newId()
  const code = randomDigits(LOGIN_CODE_LENGTH)
  const nowIso = toIso(operation.now)
  const record = {
    accountId: null,
    subjectId: null,
    targetType: 'login_code',
    targetId: id,
    requestId: operation.requestId,
    occurredAt: operation.now
  }
  const results = await runAtomically(database, [
    insertLoginCodeWithinLimitStatement(
      database,
      {
        id,
        phone,
        codeHash: await hashLoginCode(id, code),
        simulatedCode: sms.simulated ? code : null,
        createdAt: nowIso,
        expiresAt: toIso(addSeconds(operation.now, LOGIN_CODE_TTL_SECONDS))
      },
      {
        sinceIso: toIso(addSeconds(operation.now, -LOGIN_CODE_WINDOW_SECONDS)),
        maxRequests: LOGIN_CODE_WINDOW_LIMIT
      }
    ),
    revokeOtherLoginCodesStatement(database, { phone, keepId: id, nowIso }),
    auditStatementWhenRowExists(
      database,
      {
        ...record,
        action: 'login_code.requested',
        detail: { phone: maskPhone(phone), provider: sms.name, simulated: sms.simulated }
      },
      { table: 'login_codes', id }
    )
  ])
  if (results[0]?.meta.changes !== 1) {
    return { status: 'rate_limited' }
  }
  try {
    await sms.sendLoginCode(phone, code)
  } catch (error) {
    console.error(`[${operation.requestId}] 验证码没有发出去`, error)
    await runAtomically(database, [
      revokeLoginCodeStatement(database, id, nowIso),
      auditStatement(database, {
        ...record,
        action: 'login_code.send_failed',
        detail: { provider: sms.name }
      })
    ])
    return { status: 'send_failed' }
  }
  return { status: 'sent', loginCodeId: id }
}

/** 一个验证码不能再用的原因：已经用过、被新的验证码取代、过期、试错次数用完。 */
export type ClosedState = 'used' | 'revoked' | 'expired' | 'exhausted'

function isOpen(row: LoginCodeRow, nowIso: string): boolean {
  return (
    row.consumed_at === null &&
    row.revoked_at === null &&
    row.expires_at > nowIso &&
    row.attempts < LOGIN_CODE_MAX_ATTEMPTS
  )
}

function closedStateOf(row: LoginCodeRow, nowIso: string): ClosedState {
  if (row.consumed_at !== null) {
    return 'used'
  }
  if (row.revoked_at !== null) {
    return 'revoked'
  }
  return row.expires_at <= nowIso ? 'expired' : 'exhausted'
}

/** 输入验证码那一页需要知道的事。 */
export type LoginChallenge = {
  id: string
  /** 打了码的手机号。 */
  phoneMasked: string
  state: 'open' | ClosedState
  /** 还可以试几次。 */
  attemptsLeft: number
  /** 模拟短信时，要显示在页面上的验证码。真实短信、或者验证码已经不能用时为 null。 */
  simulatedCode: string | null
}

/** 取一个验证码现在的状态。编号不存在时返回 null。 */
export async function getLoginChallenge(
  database: D1Database,
  loginCodeId: string,
  now: Date
): Promise<LoginChallenge | null> {
  const row = await findLoginCode(database, loginCodeId)
  if (row === null) {
    return null
  }
  const nowIso = toIso(now)
  const open = isOpen(row, nowIso)
  return {
    id: row.id,
    phoneMasked: maskPhone(row.phone),
    state: open ? 'open' : closedStateOf(row, nowIso),
    attemptsLeft: Math.max(0, LOGIN_CODE_MAX_ATTEMPTS - row.attempts),
    simulatedCode: open ? row.simulated_code : null
  }
}

/** 核对验证码的结果。 */
export type VerifyResult =
  /** 登录成功。token 是交给浏览器的登录凭证；created 表示这个手机号是第一次登录，刚刚注册。 */
  | { status: 'signed_in'; token: string; expiresAt: Date; created: boolean }
  | { status: 'wrong_code'; attemptsLeft: number }
  | { status: 'closed'; state: ClosedState }
  | { status: 'not_found' }

/**
 * 核对验证码并登录。手机号第一次登录时自动注册：新建账户和它的个人身份。
 *
 * 分两步。第一步单独记一次尝试，所以不管对错，试错次数都不可能被绕过。
 * 第二步把“核对并用掉验证码、建账户、建个人身份、建会话、写操作记录”放进同一批：
 * 验证码不对，后面几条都不会写入；任何一条失败，整批都不生效。
 *
 * @param input.loginCodeId 请求验证码时得到的编号
 * @param input.code 已经核对过格式的验证码
 */
export async function verifyLoginCode(
  database: D1Database,
  input: { loginCodeId: string; code: string },
  operation: Operation
): Promise<VerifyResult> {
  const nowIso = toIso(operation.now)
  const row = await findLoginCode(database, input.loginCodeId)
  if (row === null) {
    return { status: 'not_found' }
  }
  const attempt = await registerLoginAttempt(database, row.id, nowIso, LOGIN_CODE_MAX_ATTEMPTS)
  if (attempt === null) {
    // 记不上说明它已经不能用了。原因要重新读一次再说：
    // 从上面读到它到现在，它可能刚被同时来的另一个请求用掉，或者刚被试完了次数。
    const latest = (await findLoginCode(database, row.id)) ?? row
    return { status: 'closed', state: closedStateOf(latest, nowIso) }
  }

  const existing = await findAccountByPhone(database, row.phone)
  const accountId = existing?.account_id ?? newId()
  const subjectId = existing?.person_subject_id ?? newId()
  const proof = { loginCodeId: row.id, sessionId: newId() }
  const token = randomToken()
  const expiresAt = addSeconds(operation.now, SESSION_TTL_SECONDS)
  const record = { accountId, subjectId, requestId: operation.requestId, occurredAt: operation.now }
  const name = defaultPersonName(row.phone)

  const registration =
    existing === null
      ? [
          auditStatementWhenRowExists(
            database,
            {
              ...record,
              action: 'account.created',
              targetType: 'account',
              targetId: accountId,
              detail: { phone: maskPhone(row.phone) }
            },
            { table: 'accounts', id: accountId }
          ),
          auditStatementWhenRowExists(
            database,
            {
              ...record,
              action: 'subject.created',
              targetType: 'subject',
              targetId: subjectId,
              detail: { kind: 'person', name }
            },
            { table: 'subjects', id: subjectId }
          )
        ]
      : []

  const results = await runAtomically(database, [
    consumeLoginCodeStatement(database, { codeHash: await hashLoginCode(row.id, input.code), nowIso }, proof),
    insertAccountStatement(database, { id: accountId, phone: row.phone, createdAt: nowIso }, proof),
    insertPersonSubjectStatement(
      database,
      { id: subjectId, phone: row.phone, name, createdAt: nowIso },
      proof
    ),
    insertSessionStatement(
      database,
      { tokenHash: await sha256Hex(token), phone: row.phone, createdAt: nowIso, expiresAt: toIso(expiresAt) },
      proof
    ),
    ...registration,
    auditStatementWhenRowExists(
      database,
      {
        ...record,
        action: 'session.started',
        targetType: 'session',
        targetId: proof.sessionId,
        detail: { loginCodeId: row.id }
      },
      { table: 'sessions', id: proof.sessionId }
    )
  ])

  if (results[0]?.meta.changes !== 1) {
    // 没用掉有两种可能：验证码不对；或者同时来的另一个请求抢先把它用掉了。后一种要照实说。
    const latest = await findLoginCode(database, row.id)
    if (latest !== null && latest.consumed_at !== null) {
      return { status: 'closed', state: 'used' }
    }
    await runAtomically(database, [
      auditStatement(database, {
        accountId: null,
        subjectId: null,
        action: 'login_code.rejected',
        targetType: 'login_code',
        targetId: row.id,
        detail: { attempt },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
    return { status: 'wrong_code', attemptsLeft: LOGIN_CODE_MAX_ATTEMPTS - attempt }
  }
  return { status: 'signed_in', token, expiresAt, created: existing === null }
}

/**
 * 从登录凭证认出访问者。
 * @param token 浏览器带来的登录凭证
 * @param staffPhones 运营人员的手机号名单（配置的原文）。不传时谁都不是运营人员
 * @returns 凭证无效、已退出或已过期时返回 null
 * @throws Error 账户下一个身份都没有时。每个账户注册时都会建个人身份，没有说明数据坏了
 */
export async function resolveViewer(
  database: D1Database,
  token: string,
  now: Date,
  staffPhones?: string
): Promise<Viewer | null> {
  const session = await findActiveSession(database, await sha256Hex(token), toIso(now))
  if (session === null) {
    return null
  }
  const subjects = await listViewerSubjects(database, session.account_id)
  // 会话里记着的身份如果已经不能代表了（代表关系被撤销），退回到个人身份。个人身份总是排第一。
  const acting = subjects.find((subject) => subject.id === session.acting_subject_id) ?? subjects[0]
  if (acting === undefined) {
    throw new Error(`账户 ${session.account_id} 没有任何主体`)
  }
  return {
    accountId: session.account_id,
    sessionId: session.session_id,
    phoneMasked: maskPhone(session.phone),
    sessionExpiresAt: session.expires_at,
    staff: isStaffPhone(session.phone, staffPhones),
    acting,
    subjects
  }
}

/** 切换身份的结果。 */
export type SwitchResult =
  | { status: 'switched' }
  /** 要切换到的就是现在的身份。 */
  | { status: 'unchanged' }
  /** 这个账户不能代表那个主体。 */
  | { status: 'not_allowed' }

/**
 * 切换“我现在代表谁”。只能切换到自己的个人身份，或者自己有代表关系的企业。
 * @param subjectId 要切换到的主体
 */
export async function switchIdentity(
  database: D1Database,
  viewer: Viewer,
  subjectId: string,
  operation: Operation
): Promise<SwitchResult> {
  if (!canActAs(viewer.subjects, subjectId)) {
    return { status: 'not_allowed' }
  }
  if (viewer.acting.id === subjectId) {
    return { status: 'unchanged' }
  }
  await runAtomically(database, [
    updateActingSubjectStatement(database, viewer.sessionId, subjectId),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId,
      action: 'session.identity_switched',
      targetType: 'session',
      targetId: viewer.sessionId,
      detail: { from: viewer.acting.id, to: subjectId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return { status: 'switched' }
}

/** 退出登录：结束这次会话。之后这个登录凭证不再有效。 */
export async function signOut(database: D1Database, viewer: Viewer, operation: Operation): Promise<void> {
  await runAtomically(database, [
    revokeSessionStatement(database, viewer.sessionId, toIso(operation.now)),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: viewer.acting.id,
      action: 'session.ended',
      targetType: 'session',
      targetId: viewer.sessionId,
      detail: {},
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
}
