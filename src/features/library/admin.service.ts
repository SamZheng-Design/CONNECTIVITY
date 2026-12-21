/**
 * 生意库的维护（运营后台那一侧）。
 *
 * 负责：建三层目录、建草稿、往草稿里加减规模项、参数和角色、定草稿的债权条款和收入分成条款、
 *       发布、停用、丢弃草稿；每个写入动作都留下操作记录。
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
import type { ParameterFlow } from '../../domain/model'
import type { DebtTerms } from '../../domain/terms'
import {
  countTemplateVersions,
  deleteParameterStatement,
  deleteQuantityStatement,
  deleteRoleStatement,
  discardDraftStatements,
  findSbuWithParents,
  findTemplateVersion,
  findTemplateVersionWithPath,
  insertBusinessUnitStatement,
  insertDraftStatement,
  insertParameterStatement,
  insertQuantityStatement,
  insertRoleStatement,
  insertSbuStatement,
  insertSectorStatement,
  listBusinessUnits,
  listParameters,
  listQuantities,
  listRoles,
  listSbus,
  listSectors,
  listTemplateVersionsByStatus,
  maxVersionOf,
  publishStatement,
  retireStatement,
  setDebtTermsStatement,
  setShareTermsStatement
} from './repo'
import type { TemplateVersionWithPathRow } from './repo'
import { getTemplateVersionContent } from './service'
import type { TemplateVersionView } from './service'
import { isTemplateStatus } from './labels'
import type {
  ParameterKind,
  ParameterSource,
  RoleBase,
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
  /** 这一版里已经有一个标识相同的规模项。 */
  | { status: 'duplicate_key' }
  /** 参数要跟着变的那个规模项不在这一版里。 */
  | { status: 'unknown_quantity' }
  /** 还有参数跟着这个规模项变，删不掉。 */
  | { status: 'quantity_in_use' }
  /** 债权不和收入分成、股权合在同一份投资里（DR-056）。 */
  | { status: 'rights_conflict' }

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

/**
 * 往草稿里加一个规模项：这一版模板用什么描述规模。
 *
 * 规模项叫什么、标识是什么都由填的人定。网球填「场地数 courts」，演唱会填「场次 shows」，
 * 这里两个都不认识（docs/PRE-SETTING.md 第 1.1.1 节）。
 */
export async function addQuantity(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  input: { key: string; label: string; unit: string; value: number; position: number },
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const id = newId()
  try {
    const results = await database.batch([
      insertQuantityStatement(database, { id, versionId, ...input }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: null,
        action: 'library.quantity.add',
        targetType: 'template_version',
        targetId: versionId,
        detail: { key: input.key, label: input.label, value: input.value },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
    return changed(results) ? { status: 'done', id } : { status: 'not_draft' }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: 'duplicate_key' }
    }
    throw error
  }
}

/**
 * 从草稿里删一个规模项。还有参数跟着它变时删不掉，要先把那些参数删掉或者改掉。
 */
export async function removeQuantity(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  quantityId: string,
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const [quantities, parameters] = await Promise.all([
    listQuantities(database, versionId),
    listParameters(database, versionId)
  ])
  const target = quantities.find((quantity) => quantity.id === quantityId)
  if (target === undefined) {
    return { status: 'not_found' }
  }
  if (parameters.some((parameter) => parameter.driver === target.key)) {
    return { status: 'quantity_in_use' }
  }
  const results = await database.batch([
    deleteQuantityStatement(database, versionId, quantityId),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.quantity.remove',
      targetType: 'template_version',
      targetId: versionId,
      detail: { key: target.key },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: quantityId } : { status: 'not_draft' }
}

/**
 * 往草稿里加一条建议参数。
 *
 * 要跟着某个规模项变时，那个规模项必须已经在这一版里。先查一遍是为了说得清原因；
 * 插入语句自己也带着这个条件，所以先查后写之间被人删掉了规模项，这一条照样写不进去。
 */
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
    /** 在账上算什么。数值形式不是金额时只能是备注。 */
    flow: ParameterFlow
    /** 跟着哪个规模项变：那个规模项的标识。null 表示不随规模变。 */
    driver: string | null
    /** 发生在第几期。null 表示每期都发生。 */
    period: number | null
    position: number
  },
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  if (input.driver !== null) {
    const quantities = await listQuantities(database, versionId)
    if (quantities.every((quantity) => quantity.key !== input.driver)) {
      return { status: 'unknown_quantity' }
    }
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
      flow: input.flow,
      driver: input.driver,
      period: input.period
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.parameter.add',
      targetType: 'template_version',
      targetId: versionId,
      detail: { label: input.label, source: input.source, flow: input.flow },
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
    /** 模板给的默认数。null 表示模板不给，由发起方自己定。 */
    amountCents: number | null
    perMille: number | null
    base: RoleBase | null
    weight: number | null
    position: number
    /** 这个角色的一份带着什么投资权益。三项都不带就是模板不给，由发起方定。 */
    lends: boolean
    shareUnits: number
    equityUnits: number
  },
  operation: Operation
): Promise<LibraryWriteResult> {
  // 债权不和另外两类合在同一份里。数据库的 CHECK 也拦，在这里拦住才说得清为什么不行。
  if (input.lends && (input.shareUnits > 0 || input.equityUnits > 0)) {
    return { status: 'rights_conflict' }
  }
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

/**
 * 定下草稿的债权条款；给 null 就是这一版不设债权这一类。
 * 一版只有一组：照这一版发起的项目里，所有债权人用的是同一份条款。
 */
export async function setTemplateDebtTerms(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  terms: DebtTerms | null,
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const results = await database.batch([
    setDebtTermsStatement(database, versionId, terms),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.capital.debt',
      targetType: 'template_version',
      targetId: versionId,
      detail: {
        set: terms !== null,
        annualRateBp: terms?.annualRateBp ?? null,
        periodsPerYear: terms?.periodsPerYear ?? null,
        periods: terms?.periods ?? null,
        method: terms?.method ?? null
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: versionId } : { status: 'not_draft' }
}

/** 定下草稿的收入分成条款；给 null 就是这一版不设收入分成这一类。 */
export async function setTemplateShareTerms(
  database: D1Database,
  actor: Viewer,
  versionId: string,
  terms: { perMille: number; totalUnits: number } | null,
  operation: Operation
): Promise<LibraryWriteResult> {
  const draft = await draftOrReason(database, versionId)
  if (!draft.ok) {
    return draft.result
  }
  const results = await database.batch([
    setShareTermsStatement(database, versionId, terms),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: null,
      action: 'library.capital.share',
      targetType: 'template_version',
      targetId: versionId,
      detail: {
        set: terms !== null,
        perMille: terms?.perMille ?? null,
        totalUnits: terms?.totalUnits ?? null
      },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: versionId } : { status: 'not_draft' }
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
  // 草稿本身是这一组语句里的最后一条；前面几条删参数、角色和规模项，可能本来就是 0 条。
  // 按「这一组的最后一条」取，不写死第几条：加规模项那一次多了一条语句，
  // 写死的下标就指到了别的语句上，草稿明明删掉了却回报没删（DR-049）。
  const removed = results[statements.length - 1]?.meta.changes ?? 0
  return removed > 0 ? { status: 'done', id: versionId } : { status: 'not_draft' }
}

/** 网址参数里拿到的状态，不认识时按“已发布”处理。 */
export function templateStatusOf(value: string | undefined): TemplateStatus {
  return value !== undefined && isTemplateStatus(value) ? value : 'published'
}
