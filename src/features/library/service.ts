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
  findCapitalTerms,
  findSbuWithParents,
  findSectorBySlug,
  listBusinessUnits,
  listParameters,
  listQuantities,
  listRoles,
  listSbus,
  listSectors,
  listTemplateVersions
} from './repo'
import type { ParameterFlow } from '../../domain/model'
import { rightsBlockers } from '../../domain/terms'
import type { CapitalClasses, DebtTerms } from '../../domain/terms'
import type { CountsRow, TemplateParameterRow, TemplateQuantityRow, TemplateRoleRow } from './repo'
import { LIBRARY_PATHS } from './paths'
import {
  isParameterKind,
  isParameterSource,
  isRoleCategory,
  isRoleReward,
  isRoleStage,
  isSettlementMode,
  isTemplateStatus
} from './labels'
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
  /** 在账上算什么：收入、成本、一次性投入，还是只是备注。 */
  flow: ParameterFlow
  /** 跟着哪个规模项变：那个规模项的标识。null 表示不随规模变。 */
  driver: string | null
  /** 那个规模项叫什么，例如「场地数」「场次」。不随规模变时为 null。 */
  driverLabel: string | null
  /** 发生在第几期。null 表示每期都发生。 */
  period: number | null
}

/** 一个规模项：这一版模板用什么描述规模。 */
export type QuantityView = {
  id: string
  key: string
  label: string
  unit: string
  /** 基准规模：参数上的金额是在这个规模下填的。 */
  value: number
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
  /**
   * 模板给的默认数。四项都可以是 null：null 表示模板不给，由发起方自己定。
   * 固定报酬和债权看 amountCents；收入分成看 perMille 和 base；股权看 weight。
   */
  amountCents: number | null
  /** 千分数。5% 是 50。 */
  perMille: number | null
  base: RoleBase | null
  weight: number | null
  /**
   * 这个角色的一份带着什么投资权益（docs/PRE-SETTING.md 第 4.5 节）。
   * 三项都不带就是模板没给：套用之后由发起方在项目里定。
   */
  lends: boolean
  shareUnits: number
  equityUnits: number
}

/**
 * 一版模板的三类投资权益：债权和收入分成各一组条款，以及照这一版套用出来的项目，权益结构还差什么。
 * 差的那几处不拦发布：模板可以只给一部分，剩下的留给发起方定。
 */
export type TemplateCapitalView = {
  debt: DebtTerms | null
  share: { perMille: number; totalUnits: number } | null
  blockers: string[]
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
  quantities: QuantityView[]
  parameters: ParameterView[]
  roles: RoleView[]
  capital: TemplateCapitalView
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

function toQuantityView(row: TemplateQuantityRow): QuantityView {
  return { id: row.id, key: row.key, label: row.label, unit: row.unit, value: row.value }
}

/** 把数据库里的一行参数整理成页面要显示的样子。取值不认识时按“待补”和“文字”处理，页面不会因此崩掉。 */
function toParameterView(row: TemplateParameterRow): ParameterView {
  const kind: ParameterKind = isParameterKind(row.value_kind) ? row.value_kind : 'text'
  return {
    id: row.id,
    label: row.label,
    kind,
    amountCents: kind === 'money' ? row.amount_cents : null,
    text: kind === 'money' ? null : row.value_text,
    unit: row.unit,
    source: isParameterSource(row.source) ? row.source : 'todo',
    flow: row.flow,
    driver: row.driver,
    driverLabel: row.driver_label,
    period: row.period
  }
}

/** 把数据库里的一行角色整理成页面要显示的样子。 */
function toRoleView(row: TemplateRoleRow): RoleView {
  return {
    id: row.id,
    name: row.name,
    category: isRoleCategory(row.category) ? row.category : 'labor',
    reward: isRoleReward(row.reward) ? row.reward : 'fixed',
    stage: isRoleStage(row.stage) ? row.stage : 'distribution',
    priority: row.priority,
    basis: row.basis,
    contribution: row.contribution,
    benefit: row.benefit,
    amountCents: row.amount_cents,
    perMille: row.per_mille,
    base: row.base,
    weight: row.weight,
    lends: row.lends === 1,
    shareUnits: row.share_units,
    equityUnits: row.equity_units
  }
}

/** 库里存两组条款的那几列。模板和项目两张表的列名相同（迁移 0024、0025）。 */
export type CapitalTermsColumns = {
  debt_rate_bp: number | null
  debt_periods_per_year: number | null
  debt_periods: number | null
  debt_method: 'bullet' | 'equal_principal' | null
  share_per_mille: number | null
  share_total_units: number | null
}

/**
 * 把库里那一行整理成两组条款。没有这一行就是两类都没设。
 *
 * 债权的四项同有同无、收入分成的两项同有同无（建表的 CHECK 钉着），
 * 所以各看一项是不是空就够了，另外几项必定跟它一致，不逐项再判（DR-017）。
 */
export function capitalClassesOf(row: CapitalTermsColumns | null): CapitalClasses {
  return {
    debt:
      row === null || row.debt_rate_bp === null
        ? null
        : {
            annualRateBp: row.debt_rate_bp,
            periodsPerYear: row.debt_periods_per_year as number,
            periods: row.debt_periods as number,
            method: row.debt_method as DebtTerms['method']
          },
    share:
      row === null || row.share_per_mille === null
        ? null
        : { perMille: row.share_per_mille, totalUnits: row.share_total_units as number }
  }
}

/** 取一个版本的全部内容：版本本身、规模项、建议参数、默认角色。 */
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
  const [quantities, parameters, roles, terms] = await Promise.all([
    listQuantities(database, version.id),
    listParameters(database, version.id),
    listRoles(database, version.id),
    findCapitalTerms(database, version.id)
  ])
  const classes = capitalClassesOf(terms)
  return {
    id: version.id,
    version: version.version,
    status: isTemplateStatus(version.status) ? version.status : 'draft',
    settlementMode: isSettlementMode(version.settlement_mode) ? version.settlement_mode : 'recurring',
    summary: version.summary,
    note: version.note,
    createdAt: version.created_at,
    publishedAt: version.published_at,
    quantities: quantities.map(toQuantityView),
    parameters: parameters.map(toParameterView),
    roles: roles.map(toRoleView),
    capital: {
      ...classes,
      blockers: rightsBlockers(
        classes,
        roles.map((row) => ({
          roleId: row.id,
          roleName: row.name,
          lends: row.lends === 1,
          shareUnits: row.share_units,
          equityUnits: row.equity_units
        }))
      )
    }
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
