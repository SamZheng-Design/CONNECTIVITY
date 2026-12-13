/**
 * 生意库的业务流程（前台这一侧）。
 *
 * 负责：把生意库四个页面需要的内容整理好：三层目录、每层下面有多少东西、一个店型的模板版本和它的内容。
 * 不负责：维护这些内容（见 admin.service.ts），以及数据库语句本身（见 repo.ts）。
 *
 * 前台只看得到已发布和已停用的版本，看不到草稿。草稿只在运营后台里。
 */
import {
  countByBusinessUnit,
  countBySbu,
  countBySector,
  findBusinessUnitBySlug,
  findSbuWithParents,
  findSectorBySlug,
  listBusinessUnits,
  listParameters,
  listRoles,
  listSbus,
  listSectors,
  listTemplateVersions
} from './repo'
import type { CountsRow } from './repo'
import { LIBRARY_PATHS } from './paths'
import {
  isParameterDriver,
  isParameterKind,
  isParameterSource,
  isRoleCategory,
  isRoleReward,
  isRoleStage,
  isSettlementMode,
  isTemplateStatus
} from './labels'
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

/** 目录页上的一行：一层目录，加上它下面有多少东西。 */
export type DirectoryEntry = {
  id: string
  name: string
  summary: string
  href: string
  /** 下级的数目。SBU 没有下级，为 null。 */
  children: number | null
  /** 下面有多少个已发布的模板版本。 */
  templates: number
}

/** 生意库首页。 */
export type LibraryHomeView = {
  sectors: DirectoryEntry[]
}

/** Sector 页。 */
export type SectorView = {
  sector: { id: string; slug: string; name: string; summary: string }
  units: DirectoryEntry[]
}

/** BU 页。 */
export type BusinessUnitView = {
  sector: { slug: string; name: string }
  unit: { id: string; slug: string; name: string; summary: string }
  sbus: DirectoryEntry[]
}

/** 一条建议经营账参数，整理成页面要显示的样子。 */
export type ParameterView = {
  id: string
  label: string
  kind: ParameterKind
  /** 金额按整数“分”给出；其余形式为 null。 */
  amountCents: number | null
  /** 金额之外的写法。金额时为 null。 */
  text: string | null
  unit: string
  source: ParameterSource
  /** 这一项跟着什么变：改了场地数、营业时长、教练人数之后要不要动。 */
  driver: ParameterDriver
}

/** 一个默认角色。 */
export type RoleView = {
  id: string
  name: string
  category: RoleCategory
  reward: RoleReward
  /** 在哪一段结算：成本段（房东、教练、员工）还是分配段（投资人、发起方）。 */
  stage: RoleStage
  /** 分配顺序，小的先拿。 */
  priority: number
  /** 这个角色的钱按什么算，一句话。 */
  basis: string
  contribution: string
  benefit: string
}

/** 一个模板版本连同它的内容。 */
export type TemplateVersionView = {
  id: string
  version: number
  status: TemplateStatus
  /** 按月反复结算，还是一次性结清。 */
  settlementMode: SettlementMode
  summary: string
  note: string
  createdAt: string
  publishedAt: string | null
  parameters: ParameterView[]
  roles: RoleView[]
}

/** SBU 页。 */
export type SbuView = {
  sector: { slug: string; name: string }
  unit: { slug: string; name: string }
  sbu: { id: string; name: string; summary: string }
  /** 当前给新项目用的那一版：最新的已发布版本。一个都没有时为 null。 */
  current: TemplateVersionView | null
  /** 此前的版本，新的在前。不含草稿。 */
  history: {
    id: string
    version: number
    status: TemplateStatus
    summary: string
    publishedAt: string | null
  }[]
}

/** 把计数查询的结果整理成按编号取用的表。 */
function countsOf(rows: CountsRow[]): Map<string, CountsRow> {
  return new Map(rows.map((row) => [row.id, row]))
}

/** 生意库首页：全部 Sector。 */
export async function getLibraryHome(database: D1Database): Promise<LibraryHomeView> {
  const [sectors, counts] = await Promise.all([listSectors(database), countBySector(database)])
  const table = countsOf(counts)
  return {
    sectors: sectors.map((sector) => ({
      id: sector.id,
      name: sector.name,
      summary: sector.summary,
      href: LIBRARY_PATHS.sector(sector.slug),
      children: table.get(sector.id)?.children ?? 0,
      templates: table.get(sector.id)?.templates ?? 0
    }))
  }
}

/**
 * Sector 页。
 * @returns 没有这个 Sector 时返回 null
 */
export async function getSector(database: D1Database, slug: string): Promise<SectorView | null> {
  const sector = await findSectorBySlug(database, slug)
  if (sector === null) {
    return null
  }
  const [units, counts] = await Promise.all([
    listBusinessUnits(database, sector.id),
    countByBusinessUnit(database, sector.id)
  ])
  const table = countsOf(counts)
  return {
    sector: { id: sector.id, slug: sector.slug, name: sector.name, summary: sector.summary },
    units: units.map((unit) => ({
      id: unit.id,
      name: unit.name,
      summary: unit.summary,
      href: LIBRARY_PATHS.businessUnit(sector.slug, unit.slug),
      children: table.get(unit.id)?.children ?? 0,
      templates: table.get(unit.id)?.templates ?? 0
    }))
  }
}

/**
 * BU 页。
 * @returns 没有这个 Sector 或这个 BU 时返回 null
 */
export async function getBusinessUnit(
  database: D1Database,
  sectorSlug: string,
  buSlug: string
): Promise<BusinessUnitView | null> {
  const sector = await findSectorBySlug(database, sectorSlug)
  if (sector === null) {
    return null
  }
  const unit = await findBusinessUnitBySlug(database, sector.id, buSlug)
  if (unit === null) {
    return null
  }
  const [sbus, counts] = await Promise.all([listSbus(database, unit.id), countBySbu(database, unit.id)])
  const table = countsOf(counts)
  return {
    sector: { slug: sector.slug, name: sector.name },
    unit: { id: unit.id, slug: unit.slug, name: unit.name, summary: unit.summary },
    sbus: sbus.map((sbu) => ({
      id: sbu.id,
      name: sbu.name,
      summary: sbu.summary,
      href: LIBRARY_PATHS.sbu(sbu.id),
      children: null,
      templates: table.get(sbu.id)?.templates ?? 0
    }))
  }
}

/** 把数据库里的一行参数整理成页面要显示的样子。取值不认识时按“待补”和“文字”处理，页面不会因此崩掉。 */
function toParameterView(row: {
  id: string
  label: string
  value_kind: string
  amount_cents: number | null
  value_text: string | null
  unit: string
  source: string
  driver: string
}): ParameterView {
  const kind: ParameterKind = isParameterKind(row.value_kind) ? row.value_kind : 'text'
  return {
    id: row.id,
    label: row.label,
    kind,
    amountCents: kind === 'money' ? row.amount_cents : null,
    text: kind === 'money' ? null : row.value_text,
    unit: row.unit,
    source: isParameterSource(row.source) ? row.source : 'todo',
    driver: isParameterDriver(row.driver) ? row.driver : 'none'
  }
}

/** 把数据库里的一行角色整理成页面要显示的样子。 */
function toRoleView(row: {
  id: string
  name: string
  category: string
  reward: string
  stage: string
  priority: number
  basis: string
  contribution: string
  benefit: string
}): RoleView {
  return {
    id: row.id,
    name: row.name,
    category: isRoleCategory(row.category) ? row.category : 'labor',
    reward: isRoleReward(row.reward) ? row.reward : 'fixed',
    stage: isRoleStage(row.stage) ? row.stage : 'distribution',
    priority: row.priority,
    basis: row.basis,
    contribution: row.contribution,
    benefit: row.benefit
  }
}

/** 取一个版本的全部内容：版本本身、建议参数、默认角色。 */
export async function getTemplateVersionContent(
  database: D1Database,
  version: {
    id: string
    version: number
    status: string
    settlement_mode: string
    summary: string
    note: string
    created_at: string
    published_at: string | null
  }
): Promise<TemplateVersionView> {
  const [parameters, roles] = await Promise.all([
    listParameters(database, version.id),
    listRoles(database, version.id)
  ])
  return {
    id: version.id,
    version: version.version,
    status: isTemplateStatus(version.status) ? version.status : 'draft',
    settlementMode: isSettlementMode(version.settlement_mode) ? version.settlement_mode : 'recurring',
    summary: version.summary,
    note: version.note,
    createdAt: version.created_at,
    publishedAt: version.published_at,
    parameters: parameters.map(toParameterView),
    roles: roles.map(toRoleView)
  }
}

/**
 * SBU 页：店型的模型摘要、默认角色和版本记录。
 * 前台看不到草稿：草稿只在运营后台里。
 * @returns 没有这个店型时返回 null
 */
export async function getSbu(database: D1Database, sbuId: string): Promise<SbuView | null> {
  const sbu = await findSbuWithParents(database, sbuId)
  if (sbu === null) {
    return null
  }
  const versions = (await listTemplateVersions(database, sbu.id)).filter((row) => row.status !== 'draft')
  const latest = versions.find((row) => row.status === 'published') ?? null
  const current = latest === null ? null : await getTemplateVersionContent(database, latest)
  return {
    sector: { slug: sbu.sector_slug, name: sbu.sector_name },
    unit: { slug: sbu.bu_slug, name: sbu.bu_name },
    sbu: { id: sbu.id, name: sbu.name, summary: sbu.summary },
    current,
    history: versions
      .filter((row) => row.id !== latest?.id)
      .map((row) => ({
        id: row.id,
        version: row.version,
        status: isTemplateStatus(row.status) ? row.status : 'retired',
        summary: row.summary,
        publishedAt: row.published_at
      }))
  }
}
