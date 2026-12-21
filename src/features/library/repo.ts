/**
 * 生意库的数据库访问。八张表的 SQL 都在这里：
 * sectors、business_units、sbus、template_versions、template_quantities、template_parameters、template_roles、
 * template_capital_terms。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts、admin.service.ts）。
 *
 * 模板版本“只增不改”这条规矩由数据库的触发器兜底（见 migrations/0006_library.sql），
 * 这里的写入语句同样带上条件，让不该发生的写入在数据库一层就不生效。
 */

/** 一个 Sector。 */
export type SectorRow = {
  id: string
  slug: string
  name: string
  summary: string
  position: number
}

/** 一个 BU，连带它所属 Sector 的 slug 和名称。 */
export type BusinessUnitRow = {
  id: string
  sector_id: string
  slug: string
  name: string
  summary: string
  position: number
}

/** 一个 SBU。 */
export type SbuRow = {
  id: string
  bu_id: string
  slug: string
  name: string
  summary: string
  position: number
}

/** 一个 SBU 连带它的上两层：这样面包屑和网址一次就能拼出来。 */
export type SbuWithParentsRow = SbuRow & {
  bu_slug: string
  bu_name: string
  sector_id: string
  sector_slug: string
  sector_name: string
}

/** 一个模板版本。 */
export type TemplateVersionRow = {
  id: string
  sbu_id: string
  version: number
  status: string
  settlement_mode: string
  summary: string
  note: string
  created_at: string
  published_at: string | null
  retired_at: string | null
}

/** 一个模板版本，连带它所属的店型和上两层。后台列表用它。 */
export type TemplateVersionWithPathRow = TemplateVersionRow & {
  sbu_name: string
  bu_name: string
  sector_name: string
}

/** 一条建议经营账参数。 */
export type TemplateParameterRow = {
  id: string
  template_version_id: string
  position: number
  label: string
  value_kind: string
  amount_cents: number | null
  value_text: string | null
  unit: string
  source: string
  /** 在账上算什么。数据库的 CHECK 保证只有这四种。 */
  flow: 'revenue' | 'cost' | 'investment' | 'info'
  /** 跟着哪个规模项变：规模项的 key。为空表示不随规模变。 */
  driver: string | null
  /** 那个规模项叫什么。不随规模变时为空。 */
  driver_label: string | null
  /** 发生在第几期。为空表示每期都发生。 */
  period: number | null
}

/** 一个规模项：这一版模板用什么描述规模。 */
export type TemplateQuantityRow = {
  id: string
  template_version_id: string
  position: number
  key: string
  label: string
  unit: string
  value: number
}

/** 一个默认角色。 */
export type TemplateRoleRow = {
  id: string
  template_version_id: string
  position: number
  name: string
  category: string
  reward: string
  stage: string
  priority: number
  basis: string
  contribution: string
  benefit: string
  /** 下面四项是模板给的默认数，都可以为空：为空表示模板不给，由发起方自己定。 */
  amount_cents: number | null
  per_mille: number | null
  base: 'revenue' | 'profit' | 'distributable' | null
  weight: number | null
  /**
   * 这个角色的一份带着什么投资权益（迁移 0025）。和项目那一侧是同一个意思，套用时原样抄过去。
   * lends 是 0 或 1；另外两项是每一份带几份收入分成、带几股，0 就是不带。
   */
  lends: number
  share_units: number
  equity_units: number
}

/**
 * 模板一级的两组条款：债权、收入分成。一个版本一行。
 * 债权的四项同有同无，收入分成的两项同有同无（建表的 CHECK 钉着）。
 */
export type TemplateCapitalTermsRow = {
  template_version_id: string
  debt_rate_bp: number | null
  debt_periods_per_year: number | null
  debt_periods: number | null
  debt_method: 'bullet' | 'equal_principal' | null
  share_per_mille: number | null
  share_total_units: number | null
}

/** 一层目录下有多少个下级、多少个已发布的模板。列表页用它显示“3 个店型 · 5 个模板”。 */
export type CountsRow = {
  id: string
  children: number
  templates: number
}

// ---------------------------------------------------------------- 读

/** 全部 Sector，按登记的顺序。 */
export async function listSectors(database: D1Database): Promise<SectorRow[]> {
  const result = await database
    .prepare(`SELECT id, slug, name, summary, position FROM sectors ORDER BY position, name`)
    .all<SectorRow>()
  return result.results
}

/** 按网址片段找一个 Sector。 */
export async function findSectorBySlug(database: D1Database, slug: string): Promise<SectorRow | null> {
  return await database
    .prepare(`SELECT id, slug, name, summary, position FROM sectors WHERE slug = ?`)
    .bind(slug)
    .first<SectorRow>()
}

/** 一个 Sector 下的 BU，按登记的顺序。 */
export async function listBusinessUnits(database: D1Database, sectorId: string): Promise<BusinessUnitRow[]> {
  const result = await database
    .prepare(
      `SELECT id, sector_id, slug, name, summary, position
         FROM business_units WHERE sector_id = ? ORDER BY position, name`
    )
    .bind(sectorId)
    .all<BusinessUnitRow>()
  return result.results
}

/** 按 Sector 和网址片段找一个 BU。 */
export async function findBusinessUnitBySlug(
  database: D1Database,
  sectorId: string,
  slug: string
): Promise<BusinessUnitRow | null> {
  return await database
    .prepare(
      `SELECT id, sector_id, slug, name, summary, position
         FROM business_units WHERE sector_id = ? AND slug = ?`
    )
    .bind(sectorId, slug)
    .first<BusinessUnitRow>()
}

/** 一个 BU 下的 SBU，按登记的顺序。 */
export async function listSbus(database: D1Database, buId: string): Promise<SbuRow[]> {
  const result = await database
    .prepare(
      `SELECT id, bu_id, slug, name, summary, position FROM sbus WHERE bu_id = ? ORDER BY position, name`
    )
    .bind(buId)
    .all<SbuRow>()
  return result.results
}

/** 按编号找一个 SBU，连带它的上两层。 */
export async function findSbuWithParents(
  database: D1Database,
  sbuId: string
): Promise<SbuWithParentsRow | null> {
  return await database
    .prepare(
      `SELECT s.id AS id, s.bu_id AS bu_id, s.slug AS slug, s.name AS name,
              s.summary AS summary, s.position AS position,
              b.slug AS bu_slug, b.name AS bu_name,
              c.id AS sector_id, c.slug AS sector_slug, c.name AS sector_name
         FROM sbus AS s
         JOIN business_units AS b ON b.id = s.bu_id
         JOIN sectors AS c ON c.id = b.sector_id
        WHERE s.id = ?`
    )
    .bind(sbuId)
    .first<SbuWithParentsRow>()
}

/** 每个 Sector 下有多少个 BU、多少个已发布的模板版本。 */
export async function countBySector(database: D1Database): Promise<CountsRow[]> {
  const result = await database
    .prepare(
      `SELECT c.id AS id,
              (SELECT COUNT(*) FROM business_units WHERE sector_id = c.id) AS children,
              (SELECT COUNT(*) FROM template_versions AS t
                 JOIN sbus AS s ON s.id = t.sbu_id
                 JOIN business_units AS b ON b.id = s.bu_id
                WHERE b.sector_id = c.id AND t.status = 'published') AS templates
         FROM sectors AS c`
    )
    .all<CountsRow>()
  return result.results
}

/** 一个 Sector 里，每个 BU 下有多少个 SBU、多少个已发布的模板版本。 */
export async function countByBusinessUnit(database: D1Database, sectorId: string): Promise<CountsRow[]> {
  const result = await database
    .prepare(
      `SELECT b.id AS id,
              (SELECT COUNT(*) FROM sbus WHERE bu_id = b.id) AS children,
              (SELECT COUNT(*) FROM template_versions AS t
                 JOIN sbus AS s ON s.id = t.sbu_id
                WHERE s.bu_id = b.id AND t.status = 'published') AS templates
         FROM business_units AS b
        WHERE b.sector_id = ?`
    )
    .bind(sectorId)
    .all<CountsRow>()
  return result.results
}

/** 一个 BU 里，每个 SBU 下有多少个已发布的模板版本。children 恒为 0：SBU 没有下级。 */
export async function countBySbu(database: D1Database, buId: string): Promise<CountsRow[]> {
  const result = await database
    .prepare(
      `SELECT s.id AS id, 0 AS children,
              (SELECT COUNT(*) FROM template_versions
                WHERE sbu_id = s.id AND status = 'published') AS templates
         FROM sbus AS s
        WHERE s.bu_id = ?`
    )
    .bind(buId)
    .all<CountsRow>()
  return result.results
}

const VERSION_COLUMNS = `id, sbu_id, version, status, settlement_mode, summary, note, created_at, published_at, retired_at`

/** 一个 SBU 下的模板版本，新的在前。 */
export async function listTemplateVersions(
  database: D1Database,
  sbuId: string
): Promise<TemplateVersionRow[]> {
  const result = await database
    .prepare(`SELECT ${VERSION_COLUMNS} FROM template_versions WHERE sbu_id = ? ORDER BY version DESC`)
    .bind(sbuId)
    .all<TemplateVersionRow>()
  return result.results
}

/** 按编号找一个模板版本。 */
export async function findTemplateVersion(
  database: D1Database,
  id: string
): Promise<TemplateVersionRow | null> {
  return await database
    .prepare(`SELECT ${VERSION_COLUMNS} FROM template_versions WHERE id = ?`)
    .bind(id)
    .first<TemplateVersionRow>()
}

/** 按编号找一个模板版本，连带它所属的店型和上两层。 */
export async function findTemplateVersionWithPath(
  database: D1Database,
  id: string
): Promise<TemplateVersionWithPathRow | null> {
  return await database
    .prepare(
      `SELECT t.id AS id, t.sbu_id AS sbu_id, t.version AS version, t.status AS status,
              t.settlement_mode AS settlement_mode,
              t.summary AS summary, t.note AS note, t.created_at AS created_at,
              t.published_at AS published_at, t.retired_at AS retired_at,
              s.name AS sbu_name, b.name AS bu_name, c.name AS sector_name
         FROM template_versions AS t
         JOIN sbus AS s ON s.id = t.sbu_id
         JOIN business_units AS b ON b.id = s.bu_id
         JOIN sectors AS c ON c.id = b.sector_id
        WHERE t.id = ?`
    )
    .bind(id)
    .first<TemplateVersionWithPathRow>()
}

/** 全部模板版本，连带所属店型。后台列表用，按状态筛。 */
export async function listTemplateVersionsByStatus(
  database: D1Database,
  status: string,
  limit: number
): Promise<TemplateVersionWithPathRow[]> {
  const result = await database
    .prepare(
      `SELECT t.id AS id, t.sbu_id AS sbu_id, t.version AS version, t.status AS status,
              t.settlement_mode AS settlement_mode,
              t.summary AS summary, t.note AS note, t.created_at AS created_at,
              t.published_at AS published_at, t.retired_at AS retired_at,
              s.name AS sbu_name, b.name AS bu_name, c.name AS sector_name
         FROM template_versions AS t
         JOIN sbus AS s ON s.id = t.sbu_id
         JOIN business_units AS b ON b.id = s.bu_id
         JOIN sectors AS c ON c.id = b.sector_id
        WHERE t.status = ?
        ORDER BY t.created_at DESC
        LIMIT ?`
    )
    .bind(status, limit)
    .all<TemplateVersionWithPathRow>()
  return result.results
}

/** 各状态各有多少个模板版本。 */
export async function countTemplateVersions(database: D1Database): Promise<Record<string, number>> {
  const result = await database
    .prepare(`SELECT status, COUNT(*) AS total FROM template_versions GROUP BY status`)
    .all<{ status: string; total: number }>()
  const counts: Record<string, number> = { draft: 0, published: 0, retired: 0 }
  for (const row of result.results) {
    counts[row.status] = row.total
  }
  return counts
}

/** 一个版本的建议参数，按登记的顺序。 */
export async function listParameters(
  database: D1Database,
  versionId: string
): Promise<TemplateParameterRow[]> {
  const result = await database
    .prepare(
      `SELECT p.id AS id, p.template_version_id AS template_version_id, p.position AS position,
              p.label AS label, p.value_kind AS value_kind, p.amount_cents AS amount_cents,
              p.value_text AS value_text, p.unit AS unit, p.source AS source, p.flow AS flow,
              p.driver AS driver, q.label AS driver_label, p.period AS period
         FROM template_parameters AS p
         LEFT JOIN template_quantities AS q
           ON q.template_version_id = p.template_version_id AND q.key = p.driver
        WHERE p.template_version_id = ? ORDER BY p.position, p.label`
    )
    .bind(versionId)
    .all<TemplateParameterRow>()
  return result.results
}

/** 一个版本的默认角色，按登记的顺序。 */
export async function listRoles(database: D1Database, versionId: string): Promise<TemplateRoleRow[]> {
  const result = await database
    .prepare(
      `SELECT id, template_version_id, position, name, category, reward, stage, priority, basis,
              contribution, benefit, amount_cents, per_mille, base, weight,
              lends, share_units, equity_units
         FROM template_roles WHERE template_version_id = ? ORDER BY stage DESC, priority, position, name`
    )
    .bind(versionId)
    .all<TemplateRoleRow>()
  return result.results
}

/** 一个版本的债权条款和收入分成条款。两类都没定过时返回 null。 */
export async function findCapitalTerms(
  database: D1Database,
  versionId: string
): Promise<TemplateCapitalTermsRow | null> {
  return await database
    .prepare(`SELECT * FROM template_capital_terms WHERE template_version_id = ?`)
    .bind(versionId)
    .first<TemplateCapitalTermsRow>()
}

/** 一个版本的规模项，按登记的顺序。 */
export async function listQuantities(
  database: D1Database,
  versionId: string
): Promise<TemplateQuantityRow[]> {
  const result = await database
    .prepare(
      `SELECT id, template_version_id, position, key, label, unit, value
         FROM template_quantities WHERE template_version_id = ? ORDER BY position, key`
    )
    .bind(versionId)
    .all<TemplateQuantityRow>()
  return result.results
}

/** 一个 SBU 下现有的最大版本号。还没有版本时返回 0。 */
export async function maxVersionOf(database: D1Database, sbuId: string): Promise<number> {
  const row = await database
    .prepare(`SELECT COALESCE(MAX(version), 0) AS top FROM template_versions WHERE sbu_id = ?`)
    .bind(sbuId)
    .first<{ top: number }>()
  return row?.top ?? 0
}

// ---------------------------------------------------------------- 写

/** 新建一个 Sector。 */
export function insertSectorStatement(
  database: D1Database,
  sector: { id: string; slug: string; name: string; summary: string; position: number; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO sectors (id, slug, name, summary, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(sector.id, sector.slug, sector.name, sector.summary, sector.position, sector.at, sector.at)
}

/** 新建一个 BU。上级 Sector 必须存在，否则这条写入不生效。 */
export function insertBusinessUnitStatement(
  database: D1Database,
  unit: {
    id: string
    sectorId: string
    slug: string
    name: string
    summary: string
    position: number
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO business_units (id, sector_id, slug, name, summary, position, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM sectors WHERE id = ?)`
    )
    .bind(
      unit.id,
      unit.sectorId,
      unit.slug,
      unit.name,
      unit.summary,
      unit.position,
      unit.at,
      unit.at,
      unit.sectorId
    )
}

/** 新建一个 SBU。上级 BU 必须存在。 */
export function insertSbuStatement(
  database: D1Database,
  sbu: {
    id: string
    buId: string
    slug: string
    name: string
    summary: string
    position: number
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO sbus (id, bu_id, slug, name, summary, position, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM business_units WHERE id = ?)`
    )
    .bind(sbu.id, sbu.buId, sbu.slug, sbu.name, sbu.summary, sbu.position, sbu.at, sbu.at, sbu.buId)
}

/**
 * 新建一份草稿版本。
 * 两个条件写在同一条语句里，所以同时来的两个请求不可能都建成：
 * 这个 SBU 存在；它名下没有草稿。
 */
export function insertDraftStatement(
  database: D1Database,
  draft: {
    id: string
    sbuId: string
    version: number
    settlementMode: string
    summary: string
    note: string
    createdByAccountId: string
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO template_versions
         (id, sbu_id, version, status, settlement_mode, summary, note, created_by_account_id, created_at)
       SELECT ?, ?, ?, 'draft', ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM sbus WHERE id = ?)
          AND NOT EXISTS (SELECT 1 FROM template_versions WHERE sbu_id = ? AND status = 'draft')`
    )
    .bind(
      draft.id,
      draft.sbuId,
      draft.version,
      draft.settlementMode,
      draft.summary,
      draft.note,
      draft.createdByAccountId,
      draft.at,
      draft.sbuId,
      draft.sbuId
    )
}

/** 往草稿里加一个规模项。只有草稿能加，数据库的触发器也拦着。同一版里 key 不能重复。 */
export function insertQuantityStatement(
  database: D1Database,
  quantity: {
    id: string
    versionId: string
    position: number
    key: string
    label: string
    unit: string
    value: number
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO template_quantities (id, template_version_id, position, key, label, unit, value)
       SELECT ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')`
    )
    .bind(
      quantity.id,
      quantity.versionId,
      quantity.position,
      quantity.key,
      quantity.label,
      quantity.unit,
      quantity.value,
      quantity.versionId
    )
}

/**
 * 从草稿里删一个规模项。还有参数跟着它变时删不掉：
 * 删了的话那些参数就指向一个不存在的规模项，套用之后悄悄变成「不随规模变」。
 */
export function deleteQuantityStatement(
  database: D1Database,
  versionId: string,
  quantityId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM template_quantities
        WHERE id = ? AND template_version_id = ?
          AND EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')
          AND NOT EXISTS (
            SELECT 1 FROM template_parameters
             WHERE template_version_id = ? AND driver = template_quantities.key)`
    )
    .bind(quantityId, versionId, versionId, versionId)
}

/**
 * 往草稿里加一条参数。只有草稿能加，数据库的触发器也拦着。
 * 写了「跟着哪个规模项变」时，那个规模项必须在这一版里：条件写在语句里，不靠先查后写。
 */
export function insertParameterStatement(
  database: D1Database,
  parameter: {
    id: string
    versionId: string
    position: number
    label: string
    valueKind: string
    amountCents: number | null
    valueText: string | null
    unit: string
    source: string
    flow: string
    driver: string | null
    period: number | null
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO template_parameters
         (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source,
          flow, driver, period)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')
          AND (? IS NULL OR EXISTS (
                SELECT 1 FROM template_quantities WHERE template_version_id = ? AND key = ?))`
    )
    .bind(
      parameter.id,
      parameter.versionId,
      parameter.position,
      parameter.label,
      parameter.valueKind,
      parameter.amountCents,
      parameter.valueText,
      parameter.unit,
      parameter.source,
      parameter.flow,
      parameter.driver,
      parameter.period,
      parameter.versionId,
      parameter.driver,
      parameter.versionId,
      parameter.driver
    )
}

/** 往草稿里加一个角色。 */
export function insertRoleStatement(
  database: D1Database,
  role: {
    id: string
    versionId: string
    position: number
    name: string
    category: string
    reward: string
    stage: string
    priority: number
    basis: string
    contribution: string
    benefit: string
    amountCents: number | null
    perMille: number | null
    base: string | null
    weight: number | null
    lends: boolean
    shareUnits: number
    equityUnits: number
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO template_roles
         (id, template_version_id, position, name, category, reward, stage, priority, basis,
          contribution, benefit, amount_cents, per_mille, base, weight,
          lends, share_units, equity_units)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')`
    )
    .bind(
      role.id,
      role.versionId,
      role.position,
      role.name,
      role.category,
      role.reward,
      role.stage,
      role.priority,
      role.basis,
      role.contribution,
      role.benefit,
      role.amountCents,
      role.perMille,
      role.base,
      role.weight,
      role.lends ? 1 : 0,
      role.shareUnits,
      role.equityUnits,
      role.versionId
    )
}

/** 草稿才写得进去的那个条件。 */
const DRAFT_ONLY = `EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')`

/**
 * 定下（或者清空）草稿的债权条款。给 null 就是这一版不设债权这一类。
 * 一个版本只有一行，所以定第二次是改这一组，不是再加一组。
 */
export function setDebtTermsStatement(
  database: D1Database,
  versionId: string,
  terms: { annualRateBp: number; periodsPerYear: number; periods: number; method: string } | null
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO template_capital_terms
         (template_version_id, debt_rate_bp, debt_periods_per_year, debt_periods, debt_method)
       SELECT ?, ?, ?, ?, ?
        WHERE ${DRAFT_ONLY}
       ON CONFLICT (template_version_id) DO UPDATE
          SET debt_rate_bp = excluded.debt_rate_bp,
              debt_periods_per_year = excluded.debt_periods_per_year,
              debt_periods = excluded.debt_periods,
              debt_method = excluded.debt_method`
    )
    .bind(
      versionId,
      terms?.annualRateBp ?? null,
      terms?.periodsPerYear ?? null,
      terms?.periods ?? null,
      terms?.method ?? null,
      versionId
    )
}

/** 定下（或者清空）草稿的收入分成条款。给 null 就是这一版不设收入分成这一类。 */
export function setShareTermsStatement(
  database: D1Database,
  versionId: string,
  terms: { perMille: number; totalUnits: number } | null
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO template_capital_terms (template_version_id, share_per_mille, share_total_units)
       SELECT ?, ?, ?
        WHERE ${DRAFT_ONLY}
       ON CONFLICT (template_version_id) DO UPDATE
          SET share_per_mille = excluded.share_per_mille,
              share_total_units = excluded.share_total_units`
    )
    .bind(versionId, terms?.perMille ?? null, terms?.totalUnits ?? null, versionId)
}

/** 从草稿里删一条参数。 */
export function deleteParameterStatement(
  database: D1Database,
  versionId: string,
  parameterId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM template_parameters
        WHERE id = ? AND template_version_id = ?
          AND EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')`
    )
    .bind(parameterId, versionId, versionId)
}

/** 从草稿里删一个角色。 */
export function deleteRoleStatement(
  database: D1Database,
  versionId: string,
  roleId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM template_roles
        WHERE id = ? AND template_version_id = ?
          AND EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')`
    )
    .bind(roleId, versionId, versionId)
}

/**
 * 发布一份草稿。条件写在语句里：它还是草稿，而且至少有一个角色。
 * 发布之后内容就冻住了，改不动也删不掉（见 migrations/0006_library.sql 的触发器）。
 */
export function publishStatement(database: D1Database, versionId: string, at: string): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE template_versions
          SET status = 'published', published_at = ?
        WHERE id = ? AND status = 'draft'
          AND EXISTS (SELECT 1 FROM template_roles WHERE template_version_id = ?)`
    )
    .bind(at, versionId, versionId)
}

/** 停用一个已发布的版本。老项目照旧引用它，只是不再给新项目用。 */
export function retireStatement(database: D1Database, versionId: string, at: string): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE template_versions SET status = 'retired', retired_at = ? WHERE id = ? AND status = 'published'`
    )
    .bind(at, versionId)
}

/** 丢弃一份草稿。只有草稿能丢：已发布的版本删不掉。 */
export function discardDraftStatements(database: D1Database, versionId: string): D1PreparedStatement[] {
  const draftOnly = `EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'draft')`
  return [
    database
      .prepare(`DELETE FROM template_parameters WHERE template_version_id = ? AND ${draftOnly}`)
      .bind(versionId, versionId),
    database
      .prepare(`DELETE FROM template_roles WHERE template_version_id = ? AND ${draftOnly}`)
      .bind(versionId, versionId),
    // 规模项排在参数后面删：参数指着它。
    database
      .prepare(`DELETE FROM template_quantities WHERE template_version_id = ? AND ${draftOnly}`)
      .bind(versionId, versionId),
    // 投资权益的条款指着这一版，要先删。
    database
      .prepare(`DELETE FROM template_capital_terms WHERE template_version_id = ? AND ${draftOnly}`)
      .bind(versionId, versionId),
    database.prepare(`DELETE FROM template_versions WHERE id = ? AND status = 'draft'`).bind(versionId)
  ]
}
