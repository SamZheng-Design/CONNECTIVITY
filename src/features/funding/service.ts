/**
 * 募资的业务流程：发起方开要约，资金方自己认领份数。
 *
 * 负责：开要约、关要约、认购、撤回；把募资进度整理成页面要的内容。
 * 不负责：SQL（见 repo.ts）；角色条款（见 model）；**真的收钱**。
 *
 * **认购不是付款。** 认购只是「我认下这几份、承诺出这些钱」，
 * 钱什么时候进项目账户是 B11 的事，而且走的是第三方支付机构
 * （docs/PRE-SETTING.md 第 12.0 节）。这里只记一个承诺。
 *
 * 这一块的核心判断：**认购就是自助版的指派。**
 * 认购一成立就写一行参与，和发起方手工指派出来的那一行完全一样。由此：
 *
 *   R1  条款仍然只挂在角色上。认购人只选份数，选不了条件。
 *   R2  同一角色内按份数线性换算。认 2 份就是认 1 份的两倍，没有另议的余地。
 *   R3  一个人既认购又当房东，仍然是两行参与、两份合约。
 *   R13 不冲突：要约的条件、总量、截止日都是发起方定的，
 *       认购人只能在他划定的范围内认领。这是一次预先授权，不是绕过他。
 *
 * 封顶（BE3）真正的保证在数据库的触发器上，不在这里。
 * 这里也算一遍剩余份数，是为了在页面上给人一句看得懂的话。
 */
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { projectEventStatement } from '../projects'
import {
  closeOfferStatement,
  deleteParticipationOfSubscriptionStatement,
  deleteSubscriptionStatement,
  findOffer,
  findSubscription,
  insertOfferStatement,
  insertSubscriptionParticipationStatement,
  insertSubscriptionStatement,
  joinAsMemberStatement,
  listMarketplaceRows,
  listOffers,
  listSubscriptions
} from './repo'
import type { OfferRow, OfferStatusValue, SubscriptionRow } from './repo'

/** 一次写入的结果。 */
export type FundingWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'already_open' }
  | { status: 'closed' }
  | { status: 'past_due' }
  | { status: 'below_min' }
  | { status: 'not_enough_left' }
  | { status: 'already_subscribed' }

/** 页面上的一笔认购。 */
export type SubscriptionView = {
  id: string
  offerId: string
  subjectId: string
  subjectName: string
  units: number
  amountCents: number
  note: string
  subscribedAt: string
  /** 这一笔是不是访问者自己的。只有自己的那一笔能撤回。 */
  mine: boolean
}

/** 页面上的一份要约。 */
export type OfferView = {
  id: string
  roleId: string
  roleName: string
  unitPriceCents: number
  totalUnits: number
  minUnits: number
  /** 已经认走的份数。 */
  takenUnits: number
  /** 还剩几份。 */
  leftUnits: number
  /** 已经认下的总金额。 */
  takenCents: number
  /** 募满需要的总金额。 */
  targetCents: number
  closesAt: string
  status: OfferStatusValue
  /** 认这个角色的一份，带着什么投资权益、照什么条款。和方案、合约上写的是同一句。 */
  rights: string
  note: string
  /** 认完了没有。 */
  full: boolean
  /** 过没过截止日。关掉的要约不算过期，它就是关了。 */
  pastDue: boolean
  /** 这份要约下的全部认购，按先后。先到先得，这个顺序本身就是凭据。 */
  subscriptions: SubscriptionView[]
  /** 访问者自己在这份要约上认的那一笔。没认过时为 null。 */
  mine: SubscriptionView | null
  /** 访问者现在认不认得了。 */
  canSubscribe: boolean
}

/** 项目页 · 募资要显示的全部内容。 */
export type FundingView = {
  offers: OfferView[]
  /** 可以开要约、但还没开的资金角色。只有发起方看得到。 */
  openable: { roleId: string; roleName: string; amountCents: number }[]
  /** 全部要约加起来的目标金额。 */
  targetCents: number
  /** 全部要约加起来已经认下的金额。 */
  takenCents: number
  /** 访问者能不能开要约、关要约。只有发起方能（R13）。 */
  canManage: boolean
  /** 访问者是不是项目外的人。是的话页面上要说清「认购即加入」。 */
  outsider: boolean
}

function toSubscription(row: SubscriptionRow, mySubjectIds: string[]): SubscriptionView {
  return {
    id: row.id,
    offerId: row.offer_id,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    units: row.units,
    amountCents: row.amount_cents,
    note: row.note,
    subscribedAt: row.subscribed_at,
    mine: mySubjectIds.includes(row.subject_id)
  }
}

/** 日期按天比：截止日当天还能认，第二天不能。 */
function isPastDue(closesAt: string, now: Date): boolean {
  const today = now.toISOString().slice(0, 10)
  return closesAt < today
}

function toOffer(
  row: OfferRow,
  subscriptions: SubscriptionView[],
  context: { mySubjectIds: string[]; now: Date; canSubscribe: boolean },
  rights: string
): OfferView {
  const leftUnits = row.total_units - row.taken_units
  const pastDue = isPastDue(row.closes_at, context.now)
  const mine = subscriptions.find((item) => item.mine) ?? null
  return {
    id: row.id,
    roleId: row.role_id,
    roleName: row.role_name,
    unitPriceCents: row.unit_price_cents,
    totalUnits: row.total_units,
    minUnits: row.min_units,
    takenUnits: row.taken_units,
    leftUnits,
    takenCents: row.taken_units * row.unit_price_cents,
    targetCents: row.total_units * row.unit_price_cents,
    closesAt: row.closes_at,
    status: row.status,
    rights,
    note: row.note,
    full: leftUnits <= 0,
    pastDue: row.status === 'open' && pastDue,
    subscriptions,
    mine,
    // 认得了的四个条件：要约开着、没过期、还有剩、自己还没认过。
    // 「他够不够格认购」（已实名）由门槛判，不在这里。
    canSubscribe: context.canSubscribe && row.status === 'open' && !pastDue && leftUnits > 0 && mine === null
  }
}

/**
 * 取项目页 · 募资的内容。
 *
 * @param openableRoles 这个项目里的资金角色。用来算「还有哪些角色可以开要约」。
 *                      由调用方传进来，不在这里读角色表——那是 model 功能的事。
 */
export async function getFunding(
  database: D1Database,
  projectId: string,
  context: {
    mySubjectIds: string[]
    canManage: boolean
    canSubscribe: boolean
    outsider: boolean
    now: Date
    capitalRoles: { roleId: string; roleName: string; amountCents: number; rights: string }[]
  }
): Promise<FundingView> {
  const [offerRows, subscriptionRows] = await Promise.all([
    listOffers(database, projectId),
    listSubscriptions(database, projectId)
  ])

  const offers = offerRows.map((row) =>
    toOffer(
      row,
      subscriptionRows
        .filter((item) => item.offer_id === row.id)
        .map((item) => toSubscription(item, context.mySubjectIds)),
      context,
      // 要约只开给出钱的角色（数据库触发器拦着），所以这个角色必定在清单里（DR-017）。
      (context.capitalRoles.find((role) => role.roleId === row.role_id) as { rights: string }).rights
    )
  )

  const withOffer = new Set(offerRows.map((row) => row.role_id))
  return {
    offers,
    openable: context.canManage ? context.capitalRoles.filter((role) => !withOffer.has(role.roleId)) : [],
    targetCents: offers.reduce((sum, offer) => sum + offer.targetCents, 0),
    takenCents: offers.reduce((sum, offer) => sum + offer.takenCents, 0),
    canManage: context.canManage,
    outsider: context.outsider
  }
}

/**
 * 开一份募资要约。
 *
 * 只有发起方能开（R13）。只有资金角色能开：房东、教练也在项目里拿钱，
 * 但他们出的是房子和时间，「认购 3 份房东」是句没有意义的话。
 * 这一条数据库的触发器也拦着，这里先判是为了给一句能看懂的话。
 */
export async function openOffer(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: {
    roleId: string
    roleName: string
    unitPriceCents: number
    totalUnits: number
    minUnits: number
    closesAt: string
    note: string
  },
  operation: Operation
): Promise<FundingWriteResult> {
  if (input.minUnits > input.totalUnits) {
    return { status: 'below_min' }
  }
  if (isPastDue(input.closesAt, operation.now)) {
    return { status: 'past_due' }
  }

  const at = operation.now.toISOString()
  const id = newId()
  let results: D1Result[]
  try {
    results = await database.batch([
      insertOfferStatement(database, {
        id,
        projectId,
        roleId: input.roleId,
        unitPriceCents: input.unitPriceCents,
        totalUnits: input.totalUnits,
        minUnits: input.minUnits,
        closesAt: input.closesAt,
        note: input.note,
        accountId: actor.accountId,
        at
      }),
      projectEventStatement(database, {
        id: newId(),
        projectId,
        kind: 'funding.opened',
        actorSubjectId: actor.acting.id,
        summary: `「${input.roleName}」开放认购，共 ${input.totalUnits} 份`,
        at
      }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: actor.acting.id,
        action: 'project.funding.open',
        targetType: 'project',
        targetId: projectId,
        detail: {
          roleId: input.roleId,
          unitPriceCents: input.unitPriceCents,
          totalUnits: input.totalUnits
        },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
  } catch (error) {
    // 一个角色同时只有一份要约（UNIQUE (role_id)）。撞上了说一句人话。
    //
    // 「不是资金角色」不在这里认：repo 的 SQL 条件里已经写了 category = 'capital'，
    // 走不到触发器就先一步返回了 0 行。那一句话由路由给出去——
    // 它手上有角色的类别，判得出来；这里认不出来，也就不写那段死代码（DR-017）。
    if (isUniqueViolation(error)) {
      return { status: 'already_open' }
    }
    throw error
  }
  // 第一条没写进去：角色不属于这个项目、不是资金角色、或者项目已终止。
  return changed(results) ? { status: 'done', id } : { status: 'not_found' }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message)
}

/** 第一条语句有没有真的改到行。 */
function changed(results: D1Result[]): boolean {
  const first = results[0]
  return first !== undefined && first.meta.changes > 0
}

/**
 * 关掉一份要约。不再接受认购，已经认下的不动。
 *
 * **关闭不等于募满。** 募不满也要关得掉——关了之后发起方才好三选一：
 * 延期、缩减规模重出方案、或者终止（PRE-SETTING 第 4.3 节）。
 */
export async function closeOffer(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  offerId: string,
  operation: Operation
): Promise<FundingWriteResult> {
  const row = await findOffer(database, projectId, offerId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'closed') {
    return { status: 'closed' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    closeOfferStatement(database, projectId, offerId),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'funding.closed',
      actorSubjectId: actor.acting.id,
      summary: `「${row.role_name}」停止认购，已认 ${row.taken_units} / ${row.total_units} 份`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.funding.close',
      targetType: 'project',
      targetId: projectId,
      detail: { offerId, takenUnits: row.taken_units, totalUnits: row.total_units },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: offerId } : { status: 'not_found' }
}

/**
 * 认一笔。
 *
 * 一次写四样东西，必须在同一批里：
 *   1. 认购记录
 *   2. 那一行参与——认购就是自助版的指派，产出的东西和手工指派一模一样
 *   3. 成员关系（还不是成员的话）——认购本身就是加入的理由
 *   4. 项目动态和操作记录
 *
 * 拆开写的话会出现「认购写进去了、参与没写进去」的半截状态：
 * 那个人认了钱却不在任何角色上，分账时分不到——这种账是查不清的。
 *
 * 封顶由触发器保证。这里先算一遍剩余份数，是为了给一句看得懂的话；
 * 两个人同一秒认走最后三份时，先写进去的成功，后一个被数据库拒掉。
 */
export async function subscribe(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { offerId: string; units: number; note: string },
  operation: Operation
): Promise<FundingWriteResult> {
  const row = await findOffer(database, projectId, input.offerId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'closed') {
    return { status: 'closed' }
  }
  if (isPastDue(row.closes_at, operation.now)) {
    return { status: 'past_due' }
  }
  if (input.units < row.min_units) {
    return { status: 'below_min' }
  }
  if (input.units > row.total_units - row.taken_units) {
    return { status: 'not_enough_left' }
  }

  const at = operation.now.toISOString()
  const subject = actor.acting
  const subscriptionId = newId()
  const participationId = newId()
  const amountCents = input.units * row.unit_price_cents

  let results: D1Result[]
  try {
    results = await database.batch([
      // 参与先写：认购那一行要引用它的编号。
      insertSubscriptionParticipationStatement(database, {
        id: participationId,
        projectId,
        roleId: row.role_id,
        subjectId: subject.id,
        units: input.units,
        note: `认购 ${input.units} 份`,
        accountId: actor.accountId,
        at
      }),
      insertSubscriptionStatement(database, {
        id: subscriptionId,
        offerId: row.id,
        projectId,
        subjectId: subject.id,
        units: input.units,
        amountCents,
        participationId,
        note: input.note,
        accountId: actor.accountId,
        at
      }),
      // 认购人还不是成员的话，这一笔就是他加入的理由。
      // 已经是成员时这条什么也不做（ON CONFLICT DO NOTHING）。
      joinAsMemberStatement(database, {
        id: newId(),
        projectId,
        subjectId: subject.id,
        at
      }),
      projectEventStatement(database, {
        id: newId(),
        projectId,
        kind: 'funding.subscribed',
        actorSubjectId: subject.id,
        summary: `${subject.name} 认购「${row.role_name}」${input.units} 份`,
        at
      }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: subject.id,
        action: 'project.funding.subscribe',
        targetType: 'project',
        targetId: projectId,
        detail: { offerId: row.id, units: input.units, amountCents },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
  } catch (error) {
    // 同一个人在同一份要约上只占一行；参与表那边的唯一约束是同一回事。
    if (isUniqueViolation(error)) {
      return { status: 'already_subscribed' }
    }
    // 触发器挡住的：加起来超过了总份数。两个人同时认走最后几份时走这里。
    if (error instanceof Error && /exceed the total units/i.test(error.message)) {
      return { status: 'not_enough_left' }
    }
    throw error
  }
  return changed(results) ? { status: 'done', id: subscriptionId } : { status: 'not_found' }
}

/**
 * 撤回自己的一笔认购。认购记录和那一行参与一起去掉。
 *
 * **只有本人撤得了。** 和签合约那条是同一个道理：
 * 发起方权力再大，也不能替别人决定要不要出钱。
 *
 * 要约已经关了就撤不了：那时候发起方多半已经按认下的总额在排后面的事了，
 * 这时候要退出得谈，不是点一下的事。
 */
export async function withdraw(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  subscriptionId: string,
  operation: Operation
): Promise<FundingWriteResult> {
  const row = await findSubscription(database, projectId, subscriptionId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (!actor.subjects.some((subject) => subject.id === row.subject_id)) {
    return { status: 'not_allowed' }
  }
  // 认购在，要约就一定在（外键钉着），所以只判它关没关，
  // 不写 `offer !== null` 那一支——它永远为真（DR-017）。
  const offer = await findOffer(database, projectId, row.offer_id)
  if (offer?.status === 'closed') {
    return { status: 'closed' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    deleteSubscriptionStatement(database, projectId, subscriptionId, row.subject_id),
    deleteParticipationOfSubscriptionStatement(database, projectId, row.participation_id, row.subject_id),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'funding.withdrawn',
      actorSubjectId: row.subject_id,
      summary: `${row.subject_name} 撤回了「${row.role_name}」的 ${row.units} 份认购`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: row.subject_id,
      action: 'project.funding.withdraw',
      targetType: 'project',
      targetId: projectId,
      detail: { subscriptionId, units: row.units },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: subscriptionId } : { status: 'not_found' }
}

/** Marketplace 上的一条：一个正在募资的项目。 */
export type MarketplaceEntry = {
  projectId: string
  /** 还开着几份要约。 */
  openOffers: number
  targetCents: number
  takenCents: number
  /** 募到几成。页面上用它排序和画进度。 */
  percent: number
}

/**
 * 正在募资的那些项目，募得最少的排在前面。
 *
 * 为什么按「募得最少」排：Marketplace 是给资金方看机会的地方，
 * 快募满的那些已经不缺人了。差得多的排前面，钱才流得到需要它的项目上。
 *
 * 这里只回项目编号和几个数，项目卡片由 projects 功能出（依赖规则 3）。
 */
export async function getMarketplace(database: D1Database): Promise<MarketplaceEntry[]> {
  const rows = await listMarketplaceRows(database)
  return rows
    .map((row) => ({
      projectId: row.project_id,
      openOffers: row.open_offers,
      targetCents: row.target_cents,
      takenCents: row.taken_cents,
      // 目标是零的要约开不出来（CHECK 钉着），所以这里不会除以零。
      percent: Math.min(100, Math.round((row.taken_cents / row.target_cents) * 100))
    }))
    .sort((left, right) => left.percent - right.percent)
}
