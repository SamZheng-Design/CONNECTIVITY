/**
 * 募资的数据库访问：funding_offers、funding_subscriptions 两张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；算账（见 src/domain/terms）。
 *
 * 认购产出的那一行参与归 roles 功能写，这里不碰 project_participations
 * ——除了撤回时要连它一起删掉，那条语句也写在这里，因为它和撤回是同一笔事务。
 */

/** 要约的状态。和建表时的 CHECK 是同一套词（迁移 0014）。 */
export type OfferStatusValue = 'open' | 'closed'

/** 一份募资要约，连带角色名称和已认走的份数。 */
export type OfferRow = {
  id: string
  project_id: string
  role_id: string
  unit_price_cents: number
  total_units: number
  min_units: number
  closes_at: string
  status: OfferStatusValue
  note: string
  created_at: string
  /** 从角色表连出来。 */
  role_name: string
  /** 已经认走的份数。没人认时是 0。 */
  taken_units: number
}

/** 一笔认购，连带认购人的名字。 */
export type SubscriptionRow = {
  id: string
  offer_id: string
  project_id: string
  subject_id: string
  units: number
  amount_cents: number
  participation_id: string
  note: string
  subscribed_at: string
  subject_name: string
  role_id: string
  role_name: string
}

const OFFER_COLUMNS = `o.id AS id, o.project_id AS project_id, o.role_id AS role_id,
              o.unit_price_cents AS unit_price_cents, o.total_units AS total_units,
              o.min_units AS min_units, o.closes_at AS closes_at, o.status AS status,
              o.note AS note, o.created_at AS created_at,
              r.name AS role_name,
              (SELECT COALESCE(SUM(s.units), 0) FROM funding_subscriptions AS s
                WHERE s.offer_id = o.id) AS taken_units`

const OFFER_FROM = `FROM funding_offers AS o
         JOIN project_roles AS r ON r.id = o.role_id`

/** 一个项目的全部要约，按开放的先后。 */
export async function listOffers(database: D1Database, projectId: string): Promise<OfferRow[]> {
  const result = await database
    .prepare(
      `SELECT ${OFFER_COLUMNS} ${OFFER_FROM}
        WHERE o.project_id = ?
        ORDER BY o.created_at`
    )
    .bind(projectId)
    .all<OfferRow>()
  return result.results
}

/** 找一份要约。不存在或者不属于这个项目时返回 null。 */
export async function findOffer(
  database: D1Database,
  projectId: string,
  offerId: string
): Promise<OfferRow | null> {
  return await database
    .prepare(`SELECT ${OFFER_COLUMNS} ${OFFER_FROM} WHERE o.id = ? AND o.project_id = ?`)
    .bind(offerId, projectId)
    .first<OfferRow>()
}

/** 一个项目的全部认购，按时间先后——先到先得，这个顺序本身就是凭据。 */
export async function listSubscriptions(database: D1Database, projectId: string): Promise<SubscriptionRow[]> {
  const result = await database
    .prepare(
      `SELECT s.id AS id, s.offer_id AS offer_id, s.project_id AS project_id,
              s.subject_id AS subject_id, s.units AS units, s.amount_cents AS amount_cents,
              s.participation_id AS participation_id, s.note AS note,
              s.subscribed_at AS subscribed_at,
              u.name AS subject_name,
              o.role_id AS role_id, r.name AS role_name
         FROM funding_subscriptions AS s
         JOIN subjects AS u ON u.id = s.subject_id
         JOIN funding_offers AS o ON o.id = s.offer_id
         JOIN project_roles AS r ON r.id = o.role_id
        WHERE s.project_id = ?
        ORDER BY s.subscribed_at, s.id`
    )
    .bind(projectId)
    .all<SubscriptionRow>()
  return result.results
}

/** 找一笔认购。 */
export async function findSubscription(
  database: D1Database,
  projectId: string,
  subscriptionId: string
): Promise<SubscriptionRow | null> {
  return await database
    .prepare(
      `SELECT s.id AS id, s.offer_id AS offer_id, s.project_id AS project_id,
              s.subject_id AS subject_id, s.units AS units, s.amount_cents AS amount_cents,
              s.participation_id AS participation_id, s.note AS note,
              s.subscribed_at AS subscribed_at,
              u.name AS subject_name,
              o.role_id AS role_id, r.name AS role_name
         FROM funding_subscriptions AS s
         JOIN subjects AS u ON u.id = s.subject_id
         JOIN funding_offers AS o ON o.id = s.offer_id
         JOIN project_roles AS r ON r.id = o.role_id
        WHERE s.id = ? AND s.project_id = ?`
    )
    .bind(subscriptionId, projectId)
    .first<SubscriptionRow>()
}

/** 开一份要约要填的东西。 */
export type NewOffer = {
  id: string
  projectId: string
  roleId: string
  unitPriceCents: number
  totalUnits: number
  minUnits: number
  closesAt: string
  note: string
  accountId: string
  at: string
}

/**
 * 开一份募资要约。
 *
 * 条件写在 SQL 里而不是先查后写：同时来的两个请求不会都成功。
 * 「这个角色属于这个项目」「这个角色是资金角色」两条触发器也拦着，
 * 但在 SQL 里挡住的话返回的是「没找到」，而不是一句数据库报错。
 */
export function insertOfferStatement(database: D1Database, input: NewOffer): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO funding_offers
         (id, project_id, role_id, unit_price_cents, total_units, min_units,
          closes_at, status, note, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
          AND EXISTS (
            SELECT 1 FROM project_roles
             WHERE id = ? AND project_id = ? AND category = 'capital'
          )`
    )
    .bind(
      input.id,
      input.projectId,
      input.roleId,
      input.unitPriceCents,
      input.totalUnits,
      input.minUnits,
      input.closesAt,
      input.note,
      input.at,
      input.accountId,
      input.projectId,
      input.roleId,
      input.projectId
    )
}

/**
 * 关掉一份要约。不再接受认购，已经认下的不动。
 *
 * 关闭不等于募满：募不满也要关，关了之后发起方才好决定是延期、缩减还是终止
 * （PRE-SETTING 第 4.3 节）。
 */
export function closeOfferStatement(
  database: D1Database,
  projectId: string,
  offerId: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE funding_offers SET status = 'closed'
        WHERE id = ? AND project_id = ? AND status = 'open'`
    )
    .bind(offerId, projectId)
}

/** 认一笔要填的东西。 */
export type NewSubscription = {
  id: string
  offerId: string
  projectId: string
  subjectId: string
  units: number
  amountCents: number
  participationId: string
  note: string
  accountId: string
  at: string
}

/**
 * 记下一笔认购。
 *
 * 金额不从外面传算好的值进来用——这里重算一遍 units × unit_price，
 * 由数据库自己乘。调用方传进来的 amountCents 只用于比对，不直接写进去：
 * 两个数对不上的时候，以要约上的单价为准（R7：各份之和必须严格等于总额）。
 *
 * 总量封顶由触发器 subscription_must_not_exceed_total 保证，不在这里判。
 */
export function insertSubscriptionStatement(
  database: D1Database,
  input: NewSubscription
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO funding_subscriptions
         (id, offer_id, project_id, subject_id, units, amount_cents,
          participation_id, note, subscribed_at, subscribed_by_account_id)
       SELECT ?, ?, ?, ?, ?, ? * o.unit_price_cents, ?, ?, ?, ?
         FROM funding_offers AS o
        WHERE o.id = ? AND o.project_id = ? AND o.status = 'open'
          AND ? >= o.min_units
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(
      input.id,
      input.offerId,
      input.projectId,
      input.subjectId,
      input.units,
      input.units,
      input.participationId,
      input.note,
      input.at,
      input.accountId,
      input.offerId,
      input.projectId,
      input.units,
      input.projectId
    )
}

/**
 * 撤回一笔认购。只有本人撤得了——条件里带着 subject_id。
 *
 * 和签合约那条是同一个道理：发起方权力再大也不能替人决定要不要出钱。
 */
export function deleteSubscriptionStatement(
  database: D1Database,
  projectId: string,
  subscriptionId: string,
  subjectId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM funding_subscriptions
        WHERE id = ? AND project_id = ? AND subject_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(subscriptionId, projectId, subjectId, projectId)
}

/**
 * 撤回时把那一行参与一起删掉。
 *
 * 认购和参与是一一对应的：留着一行没有认购撑着的参与，
 * 那个人就白白占着角色的份数，分账时还会分到钱。
 */
export function deleteParticipationOfSubscriptionStatement(
  database: D1Database,
  projectId: string,
  participationId: string,
  subjectId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM project_participations
        WHERE id = ? AND project_id = ? AND subject_id = ?`
    )
    .bind(participationId, projectId, subjectId)
}

/** 认购要写的那一行参与。和发起方手工指派出来的那一行形状完全一样。 */
export type SubscriptionParticipation = {
  id: string
  projectId: string
  roleId: string
  subjectId: string
  units: number
  note: string
  accountId: string
  at: string
}

/**
 * 认购产出的那一行参与。
 *
 * 为什么这条语句写在 funding 里、而不是调 roles 的 addParticipation：
 * 它必须和认购那一条在**同一批**里提交，否则会出现认购写进去了、
 * 参与没写进去的半截状态。roles 的那个函数自带操作记录和项目动态，
 * 拆不开。两边插的是同一张表、同一套列，SQL 短，复制比纠缠便宜。
 */
export function insertSubscriptionParticipationStatement(
  database: D1Database,
  input: SubscriptionParticipation
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_participations
         (id, project_id, role_id, subject_id, units, note, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
          AND EXISTS (SELECT 1 FROM project_roles WHERE id = ? AND project_id = ?)`
    )
    .bind(
      input.id,
      input.projectId,
      input.roleId,
      input.subjectId,
      input.units,
      input.note,
      input.at,
      input.accountId,
      input.projectId,
      input.roleId,
      input.projectId
    )
}

/** 认购人还不是项目成员时，把他加进来。认购本身就是加入的理由。 */
export function joinAsMemberStatement(
  database: D1Database,
  input: { id: string; projectId: string; subjectId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_members (id, project_id, subject_id, role, note, joined_at)
       SELECT ?, ?, ?, 'member', '认购加入', ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ?)
       ON CONFLICT (project_id, subject_id) DO NOTHING`
    )
    .bind(input.id, input.projectId, input.subjectId, input.at, input.projectId)
}

/**
 * 正在募资的那些项目，以及各自的募资进度。
 *
 * Marketplace 用它。为什么只回编号和几个数、不回项目本身：
 * 项目的卡片归 projects 功能出（依赖规则 3），这里只回答
 * 「哪几个项目在募、募到什么程度了」——那是募资这一侧的问题。
 */
export type MarketplaceRow = {
  project_id: string
  /** 这个项目还开着几份要约。 */
  open_offers: number
  /** 全部开着的要约加起来要募多少。 */
  target_cents: number
  /** 已经认下多少。 */
  taken_cents: number
}

export async function listMarketplaceRows(database: D1Database): Promise<MarketplaceRow[]> {
  const result = await database
    .prepare(
      `SELECT o.project_id AS project_id,
              COUNT(*) AS open_offers,
              SUM(o.total_units * o.unit_price_cents) AS target_cents,
              SUM(
                o.unit_price_cents *
                COALESCE(
                  (SELECT SUM(s.units) FROM funding_subscriptions AS s WHERE s.offer_id = o.id),
                  0
                )
              ) AS taken_cents
         FROM funding_offers AS o
        WHERE o.status = 'open'
        GROUP BY o.project_id`
    )
    .all<MarketplaceRow>()
  return result.results
}
