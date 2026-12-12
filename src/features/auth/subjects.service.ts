/**
 * 账户功能的业务流程 · 主体与代表关系。
 *
 * 负责：把数据库里的主体整理成“访问者可以代表的身份”；添加企业；改称呼。
 * 不负责：登录和会话（见 service.ts）；企业认证和经办人授权（见 src/features/verification）。
 */
import { isSubjectLevel } from '../../domain/permissions/levels'
import { isIdentityScope } from '../../domain/permissions/representation'
import { newId } from '../../platform/crypto'
import { runAtomically } from '../../platform/database'
import type { Operation } from '../../platform/operation'
import { auditStatement, auditStatementWhenRowExists } from '../../platform/repo'
import { toIso } from '../../platform/time'
import type { SubjectKind, Viewer, ViewerSubject } from '../../platform/viewer'
import {
  insertCompanySubjectStatement,
  insertRepresentationStatement,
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
