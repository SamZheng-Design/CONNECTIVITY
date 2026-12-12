/**
 * 账户功能的业务流程 · 主体与代表关系。
 *
 * 负责：把数据库里的主体整理成“访问者可以代表的身份”；添加企业；改称呼；
 *       企业的代表名单；授权和撤销经办人（页面和表单在认证功能里，这里只有业务流程）。
 * 不负责：登录和会话（见 service.ts）；企业认证和经办人授权（见 src/features/verification）。
 */
import { isSubjectLevel } from '../../domain/permissions/levels'
import type { SubjectLevel } from '../../domain/permissions/levels'
import { isIdentityScope, REPRESENTATION_SCOPES } from '../../domain/permissions/representation'
import type { RepresentationScope } from '../../domain/permissions/representation'
import { newId } from '../../platform/crypto'
import { runAtomically } from '../../platform/database'
import type { Operation } from '../../platform/operation'
import { auditStatement, auditStatementWhenRowExists } from '../../platform/repo'
import { toIso } from '../../platform/time'
import type { SubjectKind, Viewer, ViewerSubject } from '../../platform/viewer'
import { maskPhone } from './schema'
import {
  countOperators,
  deleteOperatorStatement,
  findAccountIdByPhone,
  findRepresentation,
  findRepresentationOf,
  insertCompanySubjectStatement,
  insertOperatorStatement,
  insertRepresentationStatement,
  listRepresentativesOfSubject,
  listSubjectsForAccount,
  renameSubjectStatement
} from './subjects.repo'
import type { SubjectRow } from './subjects.repo'

/** 一个账户最多可以添加多少家企业。防止有人用脚本灌数据。 */
export const MAX_COMPANIES_PER_ACCOUNT = 20

function isSubjectKind(value: string): value is SubjectKind {
  return value === 'person' || value === 'company'
}

/**
 * 把数据库里的一行整理成访问者的一个身份。
 * @throws Error 种类、级别或关系不是约定的值时。数据库有约束拦着，出现这种情况说明程序或数据坏了
 */
export function toViewerSubject(row: SubjectRow): ViewerSubject {
  if (!isSubjectKind(row.kind) || !isSubjectLevel(row.level) || !isIdentityScope(row.scope)) {
    throw new Error(`主体 ${row.id} 的数据不合约定：${row.kind}、${row.level}、${row.scope}`)
  }
  return { id: row.id, kind: row.kind, name: row.name, level: row.level, scope: row.scope }
}

/** 列出一个账户可以代表的全部身份：个人身份排第一，后面是所代表的企业。 */
export async function listViewerSubjects(database: D1Database, accountId: string): Promise<ViewerSubject[]> {
  return (await listSubjectsForAccount(database, accountId)).map(toViewerSubject)
}

/** 添加企业的结果。 */
export type AddCompanyResult =
  | { status: 'created'; subjectId: string }
  /** 这个账户已经添加过同名的企业。 */
  | { status: 'duplicate' }
  /** 这个账户添加的企业已经到了上限。 */
  | { status: 'limit_reached' }

/**
 * 添加一家企业：新建一个企业主体，并让当前账户成为它的管理员。
 * 新建的企业是“已注册”级别；提升级别要经过企业认证（积木 B03）。
 * 企业主体、代表关系、两条操作记录在同一批里提交。
 *
 * @param name 已经核对过的企业名称
 */
export async function addCompany(
  database: D1Database,
  viewer: Viewer,
  name: string,
  operation: Operation
): Promise<AddCompanyResult> {
  const companies = viewer.subjects.filter((subject) => subject.kind === 'company')
  if (companies.length >= MAX_COMPANIES_PER_ACCOUNT) {
    return { status: 'limit_reached' }
  }
  const subjectId = newId()
  const representationId = newId()
  const nowIso = toIso(operation.now)
  const actor = { accountId: viewer.accountId, requestId: operation.requestId, occurredAt: operation.now }
  const results = await runAtomically(database, [
    insertCompanySubjectStatement(database, {
      id: subjectId,
      name,
      createdByAccountId: viewer.accountId,
      createdAt: nowIso
    }),
    insertRepresentationStatement(database, {
      id: representationId,
      accountId: viewer.accountId,
      subjectId,
      scope: 'admin',
      createdAt: nowIso
    }),
    auditStatementWhenRowExists(
      database,
      {
        ...actor,
        subjectId: viewer.acting.id,
        action: 'subject.created',
        targetType: 'subject',
        targetId: subjectId,
        detail: { kind: 'company', name }
      },
      { table: 'subjects', id: subjectId }
    ),
    auditStatementWhenRowExists(
      database,
      {
        ...actor,
        subjectId: viewer.acting.id,
        action: 'representation.created',
        targetType: 'representation',
        targetId: representationId,
        detail: { subjectId, scope: 'admin' }
      },
      { table: 'representations', id: representationId }
    )
  ])
  return results[0]?.meta.changes === 1 ? { status: 'created', subjectId } : { status: 'duplicate' }
}

/** 改称呼的结果。 */
export type RenameResult =
  | { status: 'renamed' }
  | { status: 'unchanged' }
  /** 个人身份已经实名：称呼以认证的姓名为准，不能自己改。 */
  | { status: 'locked' }

/**
 * 改自己个人身份的称呼。已经实名的不能改：称呼以认证的姓名为准。
 * @param name 已经核对过的称呼
 * @throws Error 访问者没有个人身份时。每个账户注册时都会建一个，没有说明数据坏了
 */
export async function renamePerson(
  database: D1Database,
  viewer: Viewer,
  name: string,
  operation: Operation
): Promise<RenameResult> {
  const person = viewer.subjects.find((subject) => subject.scope === 'owner')
  if (person === undefined) {
    throw new Error(`账户 ${viewer.accountId} 没有个人主体`)
  }
  if (person.level !== 'registered') {
    return { status: 'locked' }
  }
  if (person.name === name) {
    return { status: 'unchanged' }
  }
  await runAtomically(database, [
    renameSubjectStatement(database, person.id, name, toIso(operation.now)),
    auditStatement(database, {
      accountId: viewer.accountId,
      subjectId: person.id,
      action: 'subject.renamed',
      targetType: 'subject',
      targetId: person.id,
      detail: { from: person.name, to: name },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return { status: 'renamed' }
}

/** 一家企业最多可以有多少位经办人。 */
export const MAX_OPERATORS_PER_COMPANY = 20

/** 一家企业的一位代表。 */
export type Representative = {
  /** 这条代表关系的编号。撤销经办人时用它。 */
  representationId: string
  /** 打了码的手机号。 */
  phoneMasked: string
  /** 他个人身份的称呼；实名之后是认证的姓名。 */
  name: string
  scope: RepresentationScope
  /** 他个人身份的认证级别。 */
  level: SubjectLevel
  /** 从什么时候起可以代表这家企业，存储格式的时间。 */
  since: string
  /** 是不是访问者自己。 */
  self: boolean
}

function isRepresentationScope(value: string): value is RepresentationScope {
  return (REPRESENTATION_SCOPES as readonly string[]).includes(value)
}

/**
 * 列出访问者当前代表的这家企业的全部代表：管理员排前面，后面是经办人。
 * 当前身份不是企业时返回空列表。
 * @throws Error 数据库里的权限范围或级别不是约定的值时。数据库有约束拦着，出现说明程序或数据坏了
 */
export async function listRepresentatives(database: D1Database, viewer: Viewer): Promise<Representative[]> {
  if (viewer.acting.kind !== 'company') {
    return []
  }
  const rows = await listRepresentativesOfSubject(database, viewer.acting.id)
  return rows.map((row) => {
    if (!isRepresentationScope(row.scope) || !isSubjectLevel(row.person_level)) {
      throw new Error(`代表关系 ${row.representation_id} 的数据不合约定：${row.scope}、${row.person_level}`)
    }
    return {
      representationId: row.representation_id,
      phoneMasked: maskPhone(row.phone),
      name: row.person_name,
      scope: row.scope,
      level: row.person_level,
      since: row.created_at,
      self: row.account_id === viewer.accountId
    }
  })
}

/** 授权经办人的结果。 */
export type AuthorizeOperatorResult =
  | { status: 'authorized'; representationId: string }
  /** 当前身份不是企业。 */
  | { status: 'not_company' }
  /** 访问者不是这家企业的管理员。 */
  | { status: 'not_admin' }
  /** 这家企业还没有通过认证。 */
  | { status: 'company_unverified' }
  /** 这个手机号还没有注册，或者那个人还没有完成个人实名。两种情况不分开说，免得被用来打探谁注册了。 */
  | { status: 'not_eligible' }
  /** 这个人已经是这家企业的代表（包括管理员自己）。 */
  | { status: 'already_representative' }
  /** 经办人已经到了上限。 */
  | { status: 'limit_reached' }

/**
 * 授权一位经办人：让另一个账户可以用这家企业的名义办事。
 * 只有管理员可以授权；企业要先通过认证；被授权的人要先完成个人实名。
 * 经办人不能再授权别人，也不能替企业提交认证。
 *
 * @param phone 已经核对过的 11 位手机号：被授权的人登录用的号码
 */
export async function authorizeOperator(
  database: D1Database,
  viewer: Viewer,
  phone: string,
  operation: Operation
): Promise<AuthorizeOperatorResult> {
  const company = viewer.acting
  if (company.kind !== 'company') {
    return { status: 'not_company' }
  }
  if (company.scope !== 'admin') {
    return { status: 'not_admin' }
  }
  if (company.level === 'registered') {
    return { status: 'company_unverified' }
  }
  const accountId = await findAccountIdByPhone(database, phone)
  if (accountId === null) {
    return { status: 'not_eligible' }
  }
  const representationId = newId()
  const results = await runAtomically(database, [
    insertOperatorStatement(
      database,
      {
        id: representationId,
        accountId,
        subjectId: company.id,
        grantedByAccountId: viewer.accountId,
        createdAt: toIso(operation.now)
      },
      MAX_OPERATORS_PER_COMPANY
    ),
    auditStatementWhenRowExists(
      database,
      {
        accountId: viewer.accountId,
        subjectId: company.id,
        action: 'representation.created',
        targetType: 'representation',
        targetId: representationId,
        detail: { subjectId: company.id, scope: 'operator', accountId },
        requestId: operation.requestId,
        occurredAt: operation.now
      },
      { table: 'representations', id: representationId }
    )
  ])
  if (results[0]?.meta.changes === 1) {
    return { status: 'authorized', representationId }
  }
  // 没写进去。原因要现查：已经是代表了，授权的人此刻已经不是管理员，到了上限，或者那个人还没有实名。
  if ((await findRepresentationOf(database, accountId, company.id)) !== null) {
    return { status: 'already_representative' }
  }
  if ((await findRepresentationOf(database, viewer.accountId, company.id))?.scope !== 'admin') {
    return { status: 'not_admin' }
  }
  if ((await countOperators(database, company.id)) >= MAX_OPERATORS_PER_COMPANY) {
    return { status: 'limit_reached' }
  }
  return { status: 'not_eligible' }
}

/** 撤销经办人的结果。 */
export type RevokeOperatorResult =
  | { status: 'revoked' }
  | { status: 'not_company' }
  | { status: 'not_admin' }
  /** 没有这条代表关系，或者它不是这家企业的经办人（例如是管理员）。 */
  | { status: 'not_found' }

/**
 * 撤销一位经办人。只有管理员可以撤销；管理员自己撤不掉。
 * 被撤销的人如果正以这家企业的身份登录着，他的下一个请求起退回到个人身份。
 *
 * @param representationId 要撤销的那条代表关系的编号
 */
export async function revokeOperator(
  database: D1Database,
  viewer: Viewer,
  representationId: string,
  operation: Operation
): Promise<RevokeOperatorResult> {
  const company = viewer.acting
  if (company.kind !== 'company') {
    return { status: 'not_company' }
  }
  if (company.scope !== 'admin') {
    return { status: 'not_admin' }
  }
  // 访问者手里的身份信息可能已经过时，所以他此刻是不是管理员要现查。
  const mine = await findRepresentationOf(database, viewer.accountId, company.id)
  if (mine === null || mine.scope !== 'admin') {
    return { status: 'not_admin' }
  }
  const representation = await findRepresentation(database, representationId)
  if (
    representation === null ||
    representation.subject_id !== company.id ||
    representation.scope !== 'operator'
  ) {
    return { status: 'not_found' }
  }
  // 操作记录排在删除前面：删掉之后这条关系就不在了，没法再拿它当凭据。
  // 所以删除语句核对的三件事，这里各带一份凭据：这条关系属于这家企业、它是经办人、撤销的人此刻仍是管理员。
  // 三份都成立才记，紧接着删掉；同时来的第二个请求到这里时关系已经不在了，既不记，也删不到。
  const results = await runAtomically(database, [
    auditStatementWhenRowExists(
      database,
      {
        accountId: viewer.accountId,
        subjectId: company.id,
        action: 'representation.revoked',
        targetType: 'representation',
        targetId: representationId,
        detail: { subjectId: company.id, scope: 'operator', accountId: representation.account_id },
        requestId: operation.requestId,
        occurredAt: operation.now
      },
      { table: 'representations', id: representationId, where: { column: 'subject_id', equals: company.id } },
      { table: 'representations', id: representationId, where: { column: 'scope', equals: 'operator' } },
      { table: 'representations', id: mine.id, where: { column: 'scope', equals: 'admin' } }
    ),
    deleteOperatorStatement(database, {
      representationId,
      subjectId: company.id,
      revokedByAccountId: viewer.accountId
    })
  ])
  return results[1]?.meta.changes === 1 ? { status: 'revoked' } : { status: 'not_found' }
}
