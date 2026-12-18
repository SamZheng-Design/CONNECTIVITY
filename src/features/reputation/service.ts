/**
 * 声誉的业务流程：把已经发生的事实读出来，喂给积分引擎。
 *
 * 负责：读履约事实和互评、算分、组织公开名片和 Track record 的内容。
 * 不负责：SQL（见 repo.ts）；怎么算分（见 src/domain/reputation）。
 *
 * **这一块最该守住的一条：声誉只认已经发生的事。**
 *
 * 平台不去问「你觉得他靠谱吗」然后把答案当成分数。它看的是：
 * 合约签了没有、该到位的到了没有、分账认了没有。这些记录当初是为了
 * 把事办成而留下的，不是为了打分而填的——为打分填的东西会被优化，
 * 办事留下的痕迹不会。
 *
 * 另外两条：
 *
 *   **只有走到分账的项目才计分。** 一个项目停在半路，谁也没真的交付过什么，
 *   拿它算守约率就是凭空造样本。
 *
 *   **一个账户名下的全部身份合起来算。** 一个人以个人身份干砸过一次，
 *   换个企业壳子重新开始——不行。身份可以换，账户下的记录跟着走。
 */
import { calculateReputation } from '../../domain/reputation'
import type { PeerRating, PerformanceEvent, Reputation, RoleCategory } from '../../domain/reputation'
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { projectEventStatement } from '../projects'
import {
  countSettledProjects,
  listParticipants,
  findSubject,
  isMemberOf,
  listCompleted,
  listPerformance,
  listRatingsIn,
  listRatingsOf,
  listTrack,
  readPlatformTotals,
  upsertRatingStatement
} from './repo'
import type { PlatformTotals } from './repo'

/** 一次写入的结果。 */
export type RatingWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'not_a_participant' }

/** 公开名片上的一行往绩。 */
export type TrackLine = {
  projectId: string
  projectName: string
  projectCode: string
  roleName: string
  category: RoleCategory
}

/** 公开名片上的一条评价。 */
export type RatingView = {
  id: string
  projectName: string
  raterName: string
  category: RoleCategory
  stars: number
  note: string
}

/** 公开名片的全部内容。 */
export type CardView = {
  subjectId: string
  name: string
  kind: 'person' | 'company'
  /** 是不是演示主体。演示主体的名片上带「Demo」标记。 */
  demo: boolean
  /** 实名过没有。没实名的人名片上不显示分数。 */
  verified: boolean
  reputation: Reputation
  track: TrackLine[]
  ratings: RatingView[]
}

/** 履约事实的那一行，翻译成引擎认得的形状。 */
function toEvent(row: { kind: string; kept: number }): PerformanceEvent[] {
  // kind 来自 SQL 里写死的三个字面量，必定是这三个之一；
  // 不写兜底分支（DR-017）。
  return [{ kind: row.kind as PerformanceEvent['kind'], kept: row.kept === 1 }]
}

/**
 * 互评那一行，翻译成引擎认得的形状。
 *
 * category 在建表时就有 CHECK 约束（迁移 0017），只可能是那四个词之一，
 * 所以不写「认不出来就丢掉」的兜底分支——它永远走不到（DR-017）。
 */
function toRating(row: { category: string; stars: number }): PeerRating {
  return { category: row.category as RoleCategory, stars: row.stars }
}

/**
 * 算一个主体的声誉。
 *
 * @param subjectIds 这个账户名下的全部身份。换个身份不能把记录甩掉。
 */
export async function getReputation(database: D1Database, subjectIds: string[]): Promise<Reputation> {
  const [performance, ratings, projectsCounted] = await Promise.all([
    listPerformance(database, subjectIds),
    listRatingsOf(database, subjectIds),
    countSettledProjects(database, subjectIds)
  ])

  return calculateReputation({
    events: performance.flatMap(toEvent),
    ratings: ratings.map(toRating),
    projectsCounted
  })
}

/**
 * 取公开名片。
 *
 * 名片是**对所有人公开**的（PRE-SETTING 第 3.3 节）：声誉的意义就在于
 * 没共事过的人也看得到。但公开的只有「做过什么、分数多少」，
 * 不包括任何一个项目的金额——那是项目内部的事（R12）。
 */
export async function getCard(database: D1Database, subjectId: string): Promise<CardView | null> {
  const subject = await findSubject(database, subjectId)
  if (subject === null) {
    return null
  }

  const [reputation, track, ratings] = await Promise.all([
    // 名片只算这一个身份的，不把账户名下别的身份混进来——
    // 看名片的人看的是「这个主体」，而不同主体可能是不同的法律实体。
    getReputation(database, [subjectId]),
    listTrack(database, subjectId),
    listRatingsOf(database, [subjectId])
  ])

  return {
    subjectId: subject.id,
    name: subject.name,
    kind: subject.kind as 'person' | 'company',
    demo: subject.is_demo === 1,
    verified: subject.level !== 'registered',
    reputation,
    // 两处 category 都带着数据库的 CHECK 约束，不写认不出来的兜底分支（DR-017）。
    track: track.map((row) => ({
      projectId: row.project_id,
      projectName: row.project_name,
      projectCode: row.project_code,
      roleName: row.role_name,
      category: row.category as RoleCategory
    })),
    ratings: ratings.map((row) => ({
      id: row.id,
      projectName: row.project_name,
      raterName: row.rater_name,
      category: row.category as RoleCategory,
      stars: row.stars,
      note: row.note
    }))
  }
}

/** Track record 那一页的内容。 */
/** 一组累计数。 */
export type TrackTotals = {
  settledProjects: number
  settledPeriods: number
  distributedCents: number
  parties: number
}

/** Track record 上的一个分过钱的项目。 */
export type TrackProject = {
  projectId: string
  projectName: string
  projectCode: string
  periods: number
  distributedCents: number
  parties: number
}

/**
 * Track record 那一页的数据。
 *
 * 顶层的四个数和 completed **只算真实项目**。演示项目单独放在 demo 里：
 * 它们是为了展示功能跑出来的，不是业绩，两边不相加。
 */
export type TrackRecordView = TrackTotals & {
  completed: TrackProject[]
  demo: TrackTotals & { completed: TrackProject[] }
}

/**
 * 取 Track record。
 *
 * 这一页回答一个很直接的问题：**这个平台上真的分出过钱吗。**
 *
 * 所以它只数走到分账的项目。发起了多少、谈了多少、签了多少，
 * 都不在这一页——那些数字好看但不说明问题，一个项目签完约黄掉是常事。
 */
export async function getTrackRecord(database: D1Database): Promise<TrackRecordView> {
  const [real, demo, completed] = await Promise.all([
    readPlatformTotals(database, false),
    readPlatformTotals(database, true),
    listCompleted(database)
  ])

  const totalsOf = (row: PlatformTotals): TrackTotals => ({
    settledProjects: row.settled_projects,
    settledPeriods: row.settled_periods,
    distributedCents: row.distributed_cents,
    parties: row.subjects
  })
  const projectsOf = (flag: number): TrackProject[] =>
    completed
      .filter((row) => row.is_demo === flag)
      .map((row) => ({
        projectId: row.project_id,
        projectName: row.project_name,
        projectCode: row.project_code,
        periods: row.periods,
        distributedCents: row.distributed_cents,
        parties: row.parties
      }))

  return {
    ...totalsOf(real),
    completed: projectsOf(0),
    demo: { ...totalsOf(demo), completed: projectsOf(1) }
  }
}

/** 项目页 · 互评那一段要显示的一个人。 */
export type RateableView = {
  subjectId: string
  name: string
  roleName: string
  category: RoleCategory
  /** 我给他打过几颗星。还没评过是 null。 */
  myStars: number | null
  myNote: string
}

/**
 * 这个项目里我可以评价的人。
 *
 * 不含我自己（自评不是评价），不含只看不做的关注者（他没做过事，评什么）。
 */
export async function getRateable(
  database: D1Database,
  projectId: string,
  mySubjectIds: string[]
): Promise<RateableView[]> {
  const [track, ratings] = await Promise.all([
    listRatingsIn(database, projectId),
    listParticipants(database, projectId)
  ])

  const mine = new Map(
    track
      .filter((row) => mySubjectIds.includes(row.rater_subject_id))
      .map((row) => [`${row.rated_subject_id}:${row.category}`, row])
  )

  return ratings.flatMap((row) => {
    // 自己评不了自己。category 带着数据库的 CHECK 约束，不另判（DR-017）。
    if (mySubjectIds.includes(row.subject_id)) {
      return []
    }
    const already = mine.get(`${row.subject_id}:${row.category}`)
    return [
      {
        subjectId: row.subject_id,
        name: row.subject_name,
        roleName: row.role_name,
        category: row.category as RoleCategory,
        myStars: already === undefined ? null : already.stars,
        myNote: already === undefined ? '' : already.note
      }
    ]
  })
}

/**
 * 给一个人打分。
 *
 * **只有同一个项目里的成员评得了，而且只评承担过角色的人。**
 * 这两条在数据库触发器里也拦着一次——界面可以绕过，触发器不能。
 *
 * 同一个人同一类角色再评一次就是改那一行，不另开一行：
 * 允许叠加的话，一个人可以刷十条五星把自己的分抬上去。
 */
export async function rate(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { ratedSubjectId: string; category: RoleCategory; stars: number; note: string },
  operation: Operation
): Promise<RatingWriteResult> {
  if (input.ratedSubjectId === actor.acting.id) {
    return { status: 'not_allowed' }
  }

  // 第一道门：评价人必须是这个项目的成员。
  // 数据库触发器也拦着同一条，但那一层抛的是 500；这里先判一次，
  // 好让绕不过去的人看到一句说得清的话，而不是一个服务器错误。
  if (!(await isMemberOf(database, projectId, actor.acting.id))) {
    return { status: 'not_a_participant' }
  }

  const rateable = await getRateable(database, projectId, [actor.acting.id])
  const target = rateable.find(
    (item) => item.subjectId === input.ratedSubjectId && item.category === input.category
  )
  if (target === undefined) {
    return { status: 'not_a_participant' }
  }

  const id = newId()
  const at = operation.now.toISOString()
  await database.batch([
    upsertRatingStatement(database, {
      id,
      projectId,
      raterSubjectId: actor.acting.id,
      ratedSubjectId: input.ratedSubjectId,
      category: input.category,
      stars: input.stars,
      note: input.note,
      at,
      accountId: actor.accountId
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'rating.given',
      actorSubjectId: actor.acting.id,
      // 星数不写进项目动态：那是给当事人看的，不是给全项目围观的。
      summary: `${actor.acting.name} 评价了 ${target.name} 的「${target.roleName}」`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.rating.give',
      targetType: 'subject',
      targetId: input.ratedSubjectId,
      detail: { projectId, category: input.category, stars: input.stars },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return { status: 'done', id }
}
