/**
 * 认证功能的业务流程 · 申请人这一侧。
 *
 * 负责：当前身份的认证状态；现在能不能提交、不能的原因；提交个人实名、提交企业认证。
 * 不负责：审核（见 review.service.ts）；经办人授权（业务流程在账户功能里，本功能只做页面）。
 *
 * 认证是按身份办的，不是按账户：一个人自己办实名，他代表的每家企业各办各的企业认证。
 * 证件号码的原文不进数据库：个人的只存打了码的写法和摘要，摘要用来发现同一个证件被用了两次。
 */
import { ACTION_LABELS, actionsUnlockedAt } from '../../domain/permissions/actions'
import { ACCESS_LEVEL_LABELS, meetsLevel, SUBJECT_LEVELS } from '../../domain/permissions/levels'
import type { SubjectLevel } from '../../domain/permissions/levels'
import { newId, sha256Hex } from '../../platform/crypto'
import { runAtomically } from '../../platform/database'
import type { Operation } from '../../platform/operation'
import { auditStatementWhenRowExists } from '../../platform/repo'
import { addSeconds, toIso } from '../../platform/time'
import type { Viewer, ViewerSubject } from '../../platform/viewer'
import type { IdentityCheckOutcome, IdentityProvider } from '../../providers/identity'
import { isProviderOutcome, isRequestKind, isRequestStatus } from './labels'
import type { ProviderOutcome, RequestKind, RequestStatus } from './labels'
import { findLatestRequestForSubject, insertRequestStatement, isDocumentApproved } from './repo'
import type { RequestRow } from './repo'
import { sampleCreditCode, sampleIdNumber } from './samples'
import { maskIdNumber, VERIFICATION_WINDOW_LIMIT, VERIFICATION_WINDOW_SECONDS } from './schema'

/** 一份认证申请，整理成页面用的样子。 */
export type RequestSummary = {
  id: string
  subjectId: string
  kind: RequestKind
  status: RequestStatus
  /** 认证的名称：个人是证件上的姓名，企业是企业名称。 */
  legalName: string
  /** 证件号码显示出来的样子：个人的打了码，企业的是完整的统一社会信用代码。 */
  documentDisplay: string
  /** 法定代表人。只有企业认证有。 */
  legalRepresentative: string | null
  providerName: string
  providerOutcome: ProviderOutcome
  submittedByAccountId: string
  submittedAt: string
  reviewedAt: string | null
  /** 审核的人写的话。驳回时一定有。 */
  reviewNote: string | null
  /** 提交认证之前这个人原本在哪一页。使用之前要再核对一次。 */
  returnTo: string | null
}

/**
 * 把数据库里的一行整理成一份申请。
 * @throws Error 种类、状态或核验结论不是约定的值时。数据库有约束拦着，出现说明程序或数据坏了
 */
export function toRequestSummary(row: RequestRow): RequestSummary {
  if (!isRequestKind(row.kind) || !isRequestStatus(row.status) || !isProviderOutcome(row.provider_outcome)) {
    throw new Error(`认证申请 ${row.id} 的数据不合约定：${row.kind}、${row.status}、${row.provider_outcome}`)
  }
  return {
    id: row.id,
    subjectId: row.subject_id,
    kind: row.kind,
    status: row.status,
    legalName: row.legal_name,
    documentDisplay: row.document_display,
    legalRepresentative: row.legal_representative,
    providerName: row.provider_name,
    providerOutcome: row.provider_outcome,
    submittedByAccountId: row.submitted_by_account_id,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
    returnTo: row.return_to
  }
}

/** 一个认证级别：达到它的条件，以及从这一级起多出来能做的事。 */
export type LevelStep = {
  level: SubjectLevel
  label: string
  /** 怎样达到这一级。 */
  condition: string
  /** 从这一级起可以做的事。 */
  actions: string[]
  /** 当前身份是不是已经达到这一级。 */
  reached: boolean
  /** 当前身份是不是正好在这一级。 */
  current: boolean
}

/** 达到每一级的条件。与 docs/PRE-SETTING.md 第 3.3 节的级别表一致。 */
const LEVEL_CONDITIONS: Record<SubjectLevel, string> = {
  registered: '手机号验证',
  verified: '个人实名或企业认证通过',
  onboarded: '电子签和支付机构开户完成'
}

/**
 * 三个级别各自的条件和能做的事，并标出当前身份走到了哪一级。
 * 能做的事取自动作清单（src/domain/permissions/actions.ts），不在这里另写一份。
 */
export function levelGuide(current: SubjectLevel): LevelStep[] {
  return SUBJECT_LEVELS.map((level) => ({
    level,
    label: ACCESS_LEVEL_LABELS[level],
    condition: LEVEL_CONDITIONS[level],
    actions: actionsUnlockedAt(level).map((action) => ACTION_LABELS[action]),
    reached: meetsLevel(current, level),
    current: current === level
  }))
}

/**
 * 现在不能提交认证的原因。
 * verified 已经通过了；pending 有一份申请正在审核；
 * operator 当前身份是企业，而访问者只是它的经办人；person_first 要办企业认证，但访问者本人还没有实名。
 */
export type SubmitBlock = 'verified' | 'pending' | 'operator' | 'person_first'

/** 认证页需要知道的事。 */
export type VerificationState = {
  /** 当前身份。认证是给它办的。 */
  subject: ViewerSubject
  /** 这个身份最近的一份申请。从没提交过时为 null。 */
  latest: RequestSummary | null
  /** 现在不能提交的原因；可以提交时为 null。 */
  block: SubmitBlock | null
  /** 访问者自己的个人身份的编号。要先去办个人实名时，页面用它切换身份。 */
  personSubjectId: string | null
  levels: LevelStep[]
  /** 实名核验是不是模拟的。模拟时页面上用“示意”标出。 */
  simulated: boolean
  /** 示例号码。只在核验是模拟的、而且现在可以提交时给出。 */
  samples: { idNumber: string; creditCode: string } | null
}

function blockOf(viewer: Viewer, latest: RequestSummary | null): SubmitBlock | null {
  const subject = viewer.acting
  if (subject.level !== 'registered') {
    return 'verified'
  }
  if (latest?.status === 'pending') {
    return 'pending'
  }
  if (subject.kind === 'company') {
    if (subject.scope !== 'admin') {
      return 'operator'
    }
    const person = viewer.subjects.find((candidate) => candidate.scope === 'owner')
    if (person === undefined || person.level === 'registered') {
      return 'person_first'
    }
  }
  return null
}

/**
 * 取当前身份的认证状态。
 * @param provider 实名核验服务。这里只看它是不是模拟的
 */
export async function getVerificationState(
  database: D1Database,
  viewer: Viewer,
  provider: Pick<IdentityProvider, 'simulated'>
): Promise<VerificationState> {
  const row = await findLatestRequestForSubject(database, viewer.acting.id)
  const latest = row === null ? null : toRequestSummary(row)
  const block = blockOf(viewer, latest)
  return {
    subject: viewer.acting,
    latest,
    block,
    personSubjectId: viewer.subjects.find((candidate) => candidate.scope === 'owner')?.id ?? null,
    levels: levelGuide(viewer.acting.level),
    simulated: provider.simulated,
    samples:
      provider.simulated && block === null
        ? { idNumber: sampleIdNumber(), creditCode: sampleCreditCode() }
        : null
  }
}

/** 提交认证的结果。 */
export type SubmitResult =
  | { status: 'submitted'; requestId: string }
  /** 当前身份的种类与要办的认证不符：以企业身份办个人实名，或者反过来。 */
  | { status: 'wrong_identity' }
  /** 现在不能提交，原因见 block。 */
  | { status: 'blocked'; block: SubmitBlock }
  /** 这个证件已经认证过另一个身份。 */
  | { status: 'document_taken' }
  /** 这个身份提交得太频繁。 */
  | { status: 'rate_limited' }

/** 证件号码的摘要。把种类一起算进去，身份证号码和信用代码即使碰巧相同也不会撞。 */
async function hashDocument(kind: RequestKind, documentNumber: string): Promise<string> {
  return sha256Hex(`verification:${kind}:${documentNumber}`)
}

/** 一份待提交的申请。 */
type Draft = {
  kind: RequestKind
  legalName: string
  /** 证件号码的原文。只用来算摘要、交给核验服务，不进数据库。 */
  documentNumber: string
  documentDisplay: string
  legalRepresentative: string | null
  returnTo: string | null
  /** 向核验服务问一次。 */
  consult: () => Promise<IdentityCheckOutcome>
}

async function submit(
  database: D1Database,
  provider: IdentityProvider,
  viewer: Viewer,
  draft: Draft,
  operation: Operation
): Promise<SubmitResult> {
  const subject = viewer.acting
  if (subject.kind !== draft.kind) {
    return { status: 'wrong_identity' }
  }
  const current = await findLatestRequestForSubject(database, subject.id)
  const block = blockOf(viewer, current === null ? null : toRequestSummary(current))
  if (block !== null) {
    return { status: 'blocked', block }
  }
  const documentHash = await hashDocument(draft.kind, draft.documentNumber)
  if (await isDocumentApproved(database, draft.kind, documentHash)) {
    return { status: 'document_taken' }
  }

  // 核验服务联系不上时照样收下申请，记成“联系不上”，由人工审核。结论只是给审核的人看的参考。
  let outcome: ProviderOutcome
  try {
    outcome = await draft.consult()
  } catch (error) {
    console.error(`[${operation.requestId}] 实名核验服务联系不上`, error)
    outcome = 'unavailable'
  }

  const requestId = newId()
  const results = await runAtomically(database, [
    insertRequestStatement(
      database,
      {
        id: requestId,
        subjectId: subject.id,
        kind: draft.kind,
        legalName: draft.legalName,
        documentDisplay: draft.documentDisplay,
        documentHash,
        legalRepresentative: draft.legalRepresentative,
        providerName: provider.name,
        providerOutcome: outcome,
        submittedByAccountId: viewer.accountId,
        submittedAt: toIso(operation.now),
        returnTo: draft.returnTo
      },
      {
        sinceIso: toIso(addSeconds(operation.now, -VERIFICATION_WINDOW_SECONDS)),
        maxRequests: VERIFICATION_WINDOW_LIMIT
      }
    ),
    auditStatementWhenRowExists(
      database,
      {
        accountId: viewer.accountId,
        subjectId: subject.id,
        action: 'verification.submitted',
        targetType: 'verification_request',
        targetId: requestId,
        // 操作记录里不放姓名和证件号码。
        detail: { kind: draft.kind, provider: provider.name, simulated: provider.simulated, outcome },
        requestId: operation.requestId,
        occurredAt: operation.now
      },
      { table: 'verification_requests', id: requestId }
    )
  ])
  if (results[0]?.meta.changes === 1) {
    return { status: 'submitted', requestId }
  }
  // 没存下。原因要现查：从上面读到现在，可能刚被同时来的另一个请求抢先提交了，或者证件刚被别的身份认证掉。
  const latest = await findLatestRequestForSubject(database, subject.id)
  if (latest !== null && latest.status !== 'rejected') {
    return { status: 'blocked', block: latest.status === 'pending' ? 'pending' : 'verified' }
  }
  if (await isDocumentApproved(database, draft.kind, documentHash)) {
    return { status: 'document_taken' }
  }
  return { status: 'rate_limited' }
}

/**
 * 提交个人实名。当前身份必须是访问者自己的个人身份。
 * @param input.legalName 已经核对过的姓名
 * @param input.idNumber 已经核对过的 18 位居民身份证号码
 * @param input.returnTo 提交之前原本在哪一页；已经核对过是站内路径，没有时为 null
 */
export async function submitPersonVerification(
  database: D1Database,
  provider: IdentityProvider,
  viewer: Viewer,
  input: { legalName: string; idNumber: string; returnTo: string | null },
  operation: Operation
): Promise<SubmitResult> {
  return submit(
    database,
    provider,
    viewer,
    {
      kind: 'person',
      legalName: input.legalName,
      documentNumber: input.idNumber,
      documentDisplay: maskIdNumber(input.idNumber),
      legalRepresentative: null,
      returnTo: input.returnTo,
      consult: () => provider.checkPerson({ legalName: input.legalName, idNumber: input.idNumber })
    },
    operation
  )
}

/**
 * 提交企业认证。当前身份必须是企业，访问者必须是它的管理员，而且本人已经实名。
 * 认证的企业名称就是添加企业时填的名称，不能在这里改：名称不对的话，重新添加一家名称正确的企业。
 *
 * @param input.creditCode 已经核对过的 18 位统一社会信用代码
 * @param input.legalRepresentative 已经核对过的法定代表人姓名
 * @param input.returnTo 提交之前原本在哪一页；已经核对过是站内路径，没有时为 null
 */
export async function submitCompanyVerification(
  database: D1Database,
  provider: IdentityProvider,
  viewer: Viewer,
  input: { creditCode: string; legalRepresentative: string; returnTo: string | null },
  operation: Operation
): Promise<SubmitResult> {
  const legalName = viewer.acting.name
  return submit(
    database,
    provider,
    viewer,
    {
      kind: 'company',
      legalName,
      documentNumber: input.creditCode,
      // 统一社会信用代码是公开信息，完整地存。
      documentDisplay: input.creditCode,
      legalRepresentative: input.legalRepresentative,
      returnTo: input.returnTo,
      consult: () =>
        provider.checkCompany({
          legalName,
          creditCode: input.creditCode,
          legalRepresentative: input.legalRepresentative
        })
    },
    operation
  )
}
