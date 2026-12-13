/**
 * 生意库的维护（运营后台那一侧）。
 *
 * 负责：建三层目录、建草稿、往草稿里加减参数和角色、发布、停用、丢弃草稿；每个写入动作都留下操作记录。
 * 不负责：页面和网址（在运营后台功能里，见 src/features/admin），以及数据库语句本身（见 repo.ts）。
 *
 * 这里的每个函数都遵循同一条路子：
 *   先按条件生成写入语句 → 和操作记录放在同一批里提交 → 看写入有没有生效 → 据此返回结果。
 * 条件写在 SQL 里而不是先查后写，所以同时来的两个请求不会都成功（与认证功能的做法一致）。
 */
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import { toIso } from '../../platform/time'
import type { Viewer } from '../../platform/viewer'
import {
  countTemplateVersions,
  deleteParameterStatement,
  deleteRoleStatement,
  discardDraftStatements,
  findSbuWithParents,
  findTemplateVersion,
  findTemplateVersionWithPath,
  insertBusinessUnitStatement,
  insertDraftStatement,
  insertParameterStatement,
  insertRoleStatement,
  insertSbuStatement,
  insertSectorStatement,
  listBusinessUnits,
  listRoles,
  listSbus,
  listSectors,
  listTemplateVersionsByStatus,
  maxVersionOf,
  publishStatement,
  retireStatement
} from './repo'
import type { TemplateVersionWithPathRow } from './repo'
import { getTemplateVersionContent } from './service'
import type { TemplateVersionView } from './service'
import { isTemplateStatus } from './labels'
import type {
  ParameterDriver,
  ParameterKind,
  ParameterSource,
  RoleCategory,
  RoleReward,
  RoleStage,
  SettlementMode,
  TemplateStatus
} from './labels'

/** 后台列表一次最多列出多少个版本。 */
export const TEMPLATE_LIST_LIMIT = 100

/** 一次维护动作的结果。done 办成了；其余是没办成的几种原因，各自对应一句写给用户的话。 */
export type LibraryWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'duplicate' }
  | { status: 'draft_exists' }
  | { status: 'not_draft' }
  | { status: 'no_roles' }
  | { status: 'not_published' }

/** 后台“模板管理”首页需要的内容。 */
export type TemplateAdminView = {
  status: TemplateStatus
  counts: Record<string, number>
  versions: TemplateVersionWithPathRow[]
  /** 三层目录的全貌，建草稿时要从里面选店型。 */
  tree: SectorNode[]
}

/** 目录树上的一个 Sector。 */
export type SectorNode = {
  id: string
  name: string
  slug: string
  units: {
    id: string
    name: string
    slug: string
    sbus: { id: string; name: string; slug: string }[]
  }[]
}

/** 取三层目录的全貌。层级不深、条目不多，一次全取出来。 */
export async function getTree(database: D1Database): Promise<SectorNode[]> {
  const sectors = await listSectors(database)
  const nodes: SectorNode[] = []
  for (const sector of sectors) {
    const units = await listBusinessUnits(database, sector.id)
    const unitNodes = []
    for (const unit of units) {
      const sbus = await listSbus(database, unit.id)
      unitNodes.push({
        id: unit.id,
        name: unit.name,
        slug: unit.slug,
        sbus: sbus.map((sbu) => ({ id: sbu.id, name: sbu.name, slug: sbu.slug }))
      })
    }
    nodes.push({ id: sector.id, name: sector.name, slug: sector.slug, units: unitNodes })
  }
  return nodes
}

/** 模板管理首页。 */
export async function getTemplateAdmin(
  database: D1Database,
  status: TemplateStatus
): Promise<TemplateAdminView> {
  const [counts, versions, tree] = await Promise.all([
    countTemplateVersions(database),
    listTemplateVersionsByStatus(database, status, TEMPLATE_LIST_LIMIT),
    getTree(database)
  ])
  return { status, counts, versions, tree }
}

/** 一个模板版本的详情，后台用。连带它所属的店型和上两层。 */
export type TemplateDetail = {
  path: { sector: string; unit: string; sbu: string; sbuId: string }
  content: TemplateVersionView
}

/**
 * 取一个模板版本的详情。
 * @returns 没有这个版本时返回 null
 */
export async function getTemplateDetail(
  database: D1Database,
  versionId: string
): Promise<TemplateDetail | null> {
  const row = await findTemplateVersionWithPath(database, versionId)
  if (row === null) {
    return null
  }
  return {
    path: { sector: row.sector_name, unit: row.bu_name, sbu: row.sbu_name, sbuId: row.sbu_id },
    content: await getTemplateVersionContent(database, row)
  }
}

/** 写入是不是生效了。D1 在没有匹配行时 changes 为 0。 */
function changed(results: D1Result[]): boolean {
  return (results[0]?.meta.changes ?? 0) > 0
}

/** 名称或网址片段重复时，数据库的唯一约束会报错。把这种错认出来，换成一句能看懂的话。 */
function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message)
}

/** 新建一个 Sector。 */
export async function createSector(
  database: D1Database,
  actor: Viewer,
  input: { slug: string; name: string; summary: string; position: number },
  operation: Operation
): Promise<LibraryWriteResult> {
  const id = newId()
  const at = toIso(operation.now)
  try {
    const results = await database.batch([
      insertSectorStatement(database, { id, ...input, at }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: null,
        action: 'library.sector.create',
        targetType: 'sector',
        targetId: id,
        detail: { name: input.name, slug: input.slug },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
    return changed(results) ? { status: 'done', id } : { status: 'not_found' }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: 'duplicate' }
    }
    throw error
  }
}

/** 新建一个 BU。 */
export async function createBusinessUnit(
  database: D1Database,
  actor: Viewer,
  input: { sectorId: string; slug: string; name: string; summary: string; position: number },
  operation: Operation
): Promise<LibraryWriteResult> {
  const id = newId()
  const at = toIso(operation.now)
  try {
    const results = await database.batch([
      insertBusinessUnitStatement(database, { id, ...input, at }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: null,
        action: 'library.bu.create',
        targetType: 'business_unit',
        targetId: id,
        detail: { name: input.name, slug: input.slug, sectorId: input.sectorId },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
    return changed(results) ? { status: 'done', id } : { status: 'not_found' }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: 'duplicate' }
    }
    throw error
  }
}

/** 新建一个 SBU。 */
export async function createSbu(
  database: D1Database,
  actor: Viewer,
  input: { buId: string; slug: string; name: string; summary: string; position: number },
  operation: Operation
): Promise<LibraryWriteResult> {
  const id = newId()
  const at = toIso(operation.now)
  try {
    const results = await database.batch([
      insertSbuStatement(database, { id, ...input, at }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: null,
        action: 'library.sbu.create',
        targetType: 'sbu',
        targetId: id,
        detail: { name: input.name, slug: input.slug, buId: input.buId },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
    return changed(results) ? { status: 'done', id } : { status: 'not_found' }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: 'duplicate' }
    }
    throw error
  }
}

/**
 * 给一个店型新开一份草稿。版本号取现有最大值加一。
 * 同一个店型同一时间只能有一份草稿：这个条件写在 SQL 里，同时来的两个请求只有一个能建成。
 */
export async function createDraft(
  database: D1Database,
  actor: Viewer,
  input: { sbuId: string; summary: string; note: string; settlementMode: SettlementMode },
  operation: Operation
): Promise<LibraryWriteResult> {
  const sbu = await findSbuWithParents(database, input.sbuId)
  if (sbu === null) {
    return { status: 'not_found' }
  }
  const id = newId()
  const at = toIso(operation.now)
  const version = (await maxVersionOf(database, input.sbuId)) + 1
  const results = await database.batch([
    insertDraftStatement(database, {
      id,
      sbuId: input.sbuId,
      version,
      settlementMode: input.settlementMode,
      summary: input.summary,
      note: input.note,
      createdByAccountId: actor.accountId,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.template.draft',
      targetType: 'template_version',
      targetId: id,
      detail: { sbu: sbu.name, version },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id } : { status: 'draft_exists' }
}

/** 这个版本还是草稿吗。 */
async function draftOrReason(
  database: D1Database,
  versionId: string
): Promise<{ ok: true; version: number } | { ok: false; result: LibraryWriteResult }> {
  const version = await findTemplateVersion(database, versionId)
  if (version === null) {
    return { ok: false, result: { status: 'not_found' } }
  }
  if (version.status !== 'draft') {
    return { ok: false, result: { status: 'not_draft' } }
  }
  return { ok: true, version: version.version }
}

/** 往草稿里加一条建议参数。 */
export async function addParameter(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  input: {
    label: string
    kind: ParameterKind
    amountCents: number | null
    valueText: string | null
    unit: string
    source: ParameterSource
    driver: ParameterDriver
    position: number
  },
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const id = newId()
  const results = await database.batch([
    insertParameterStatement(database, {
      id,
      versionId,
      position: input.position,
      label: input.label,
      valueKind: input.kind,
      amountCents: input.amountCents,
      valueText: input.valueText,
      unit: input.unit,
      source: input.source,
      driver: input.driver
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.parameter.add',
      targetType: 'template_version',
      targetId: versionId,
      detail: { label: input.label, source: input.source },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id } : { status: 'not_draft' }
}

/** 从草稿里删一条参数。 */
export async function removeParameter(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  parameterId: string,
  operation: Operation
): Promise<LibraryWriteResult> {
  const results = await database.batch([
    deleteParameterStatement(database, versionId, parameterId),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.parameter.remove',
      targetType: 'template_version',
      targetId: versionId,
      detail: { parameterId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: parameterId } : { status: 'not_draft' }
}

/** 往草稿里加一个默认角色。 */
export async function addRole(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  input: {
    name: string
    category: RoleCategory
    reward: RoleReward
    stage: RoleStage
    priority: number
    basis: string
    contribution: string
    benefit: string
    position: number
  },
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const id = newId()
  const results = await database.batch([
    insertRoleStatement(database, { id, versionId, ...input }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.role.add',
      targetType: 'template_version',
      targetId: versionId,
      detail: { name: input.name, category: input.category },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id } : { status: 'not_draft' }
}

/** 从草稿里删一个角色。 */
export async function removeRole(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  roleId: string,
  operation: Operation
): Promise<LibraryWriteResult> {
  const results = await database.batch([
    deleteRoleStatement(database, versionId, roleId),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.role.remove',
      targetType: 'template_version',
      targetId: versionId,
      detail: { roleId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: roleId } : { status: 'not_draft' }
}

/**
 * 发布一份草稿。发布之后内容就固定了，要改只能另起一版。
 * 一个角色都没有的草稿不让发布：模板的用处就是给项目一套默认角色。
 */
export async function publishDraft(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const roles = await listRoles(database, versionId)
  if (roles.length === 0) {
    return { status: 'no_roles' }
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    publishStatement(database, versionId, at),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.template.publish',
      targetType: 'template_version',
      targetId: versionId,
      detail: { version: draft.version },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: versionId } : { status: 'not_draft' }
}

/** 停用一个已发布的版本。不再给新项目用，老项目照旧。 */
export async function retireVersion(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  operation: Operation
): Promise<LibraryWriteResult> {
  const version = await findTemplateVersion(database, versionId)
  if (version === null) {
    return { status: 'not_found' }
  }
  if (version.status !== 'published') {
    return { status: 'not_published' }
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    retireStatement(database, versionId, at),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.template.retire',
      targetType: 'template_version',
      targetId: versionId,
      detail: { version: version.version },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: versionId } : { status: 'not_published' }
}

/** 丢弃一份草稿，连同它的参数和角色。已发布的版本丢不掉。 */
export async function discardDraft(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const statements = discardDraftStatements(database, versionId)
  const results = await database.batch([
    ...statements,
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.template.discard',
      targetType: 'template_version',
      targetId: versionId,
      detail: { version: draft.version },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  // 草稿本身是第三条语句；前两条删参数和角色，可能本来就是 0 条。
  return (results[2]?.meta.changes ?? 0) > 0 ? { status: 'done', id: versionId } : { status: 'not_draft' }
}

/** 网址参数里拿到的状态，不认识时按“已发布”处理。 */
export function templateStatusOf(value: string | undefined): TemplateStatus {
  return value !== undefined && isTemplateStatus(value) ? value : 'published'
}
