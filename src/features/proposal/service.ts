/**
 * 方案版本的业务流程：把谈定的条件定格成一个版本，并让每个成员逐人确认。
 *
 * 负责：发布版本（抄一份快照）、读版本、记下确认、算出确认进度。
 * 不负责：两本账怎么算（见 model、roles 两个功能）；SQL（见 repo.ts）。
 *
 * 这一块守两条：
 *
 *   R5  方案版本一经发布不可修改。要改就出新版本。确认记录绑定版本号。
 *       所以发布时抄的是**快照**，不是外键——指回去的话，发起方第二天改一个参数，
 *       上个月大家确认过的那一版就跟着变了，「他确认的到底是哪一版」永远说不清。
 *
 *   R13 只有发起方能发布版本。条款是线下谈定的，线上只是把结果录进来。
 *       别人看得到、确认得了，但改不了。
 */
import { auditStatement } from '../../platform/repo'
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import type { Viewer } from '../../platform/viewer'
import { projectEventStatement } from '../projects'
import { CONFIRMATION_KINDS, CONFIRMATION_LABELS } from './kinds'
import { getModelWithParticipations } from '../roles'
import {
  findCurrentVersion,
  findVersion,
  insertConfirmationStatement,
  insertVersionStatement,
  listConfirmations,
  listVersions,
  nextVersionNumber,
  supersedeCurrentStatement
} from './repo'
import type { ConfirmationKindValue, ConfirmationRow, ProposalVersionRow } from './repo'

/** 一次写入的结果。 */
export type ProposalWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'nothing_to_publish' }
  /** 投资权益还没有填齐：照这份条款有人该拿钱却拿不到，或者剩下的钱没有归属。text 里逐条说清差什么。 */
  | { status: 'not_ready'; text: string }
  | { status: 'already_confirmed' }

/**
 * 快照里存的东西：发布那一刻的两本账和各方条款。
 *
 * 为什么连算好的数字一起存，而不是只存参数、用的时候再算：
 * 算法本身也会变。半年后引擎改了取整方式，重新算出来的数和当时签字时看到的就对不上了。
 * 存下来的是**当时各方看着点头的那些数**，这是它的全部意义。
 */
export type ProposalSnapshot = {
  /** 经营账的几个关键数字。 */
  account: {
    revenueCents: number
    costCents: number
    investmentCents: number
    profitCents: number
    distributableCents: number
  }
  /** 规模：这门生意当时按什么体量算的。 */
  quantities: { key: string; label: string; unit: string; value: number }[]
  /** 经营账的每一项。带来源，因为「待补」不当作零（R10）。 */
  parameters: { label: string; flowLabel: string; amountCents: number; source: string; pending: boolean }[]
  /** 各方条款，以及当时由谁承担、分多少。 */
  lines: {
    roleId: string
    roleName: string
    stageLabel: string
    rewardLabel: string
    /**
     * 这一项的钱怎么来的，一句话：成本段是它的条款，分配段是它带的投资权益和那一类的条款。
     * 和每一期结算时分账单上写的是同一句。
     */
    basis: string
    /** 这一项这一期总共付多少钱。只持股的是 0：归股东的钱留在项目里。 */
    totalCents: number
    /** 分担它的各方。没有人承担时为空数组。 */
    parties: {
      subjectId: string
      subjectName: string
      units: number
      amountCents: number
      /** 持股的那一方：归股东的结果里按他的持股对应多少。不付。不持股的为 null。 */
      equityCents: number | null
    }[]
  }[]
  /** 三类投资权益认满之后的合计：可分配收入、收入分成合计、归股东多少。 */
  capital: { distributableCents: number; shareCents: number; toEquityCents: number }
  /** 有没有「待补」的参数。有的话这一版是带着窟窿发布的，要让确认的人看见。 */
  hasPending: boolean
}

const STAGE_LABELS = { cost: '成本段', distribution: '分配段' } as const
const REWARD_LABELS = { fixed: '固定金额', share_of_base: '按基数分成', residual: '分剩下的' } as const
/** 分配段的角色只按投资权益拿钱（docs/PRE-SETTING.md 第 4.5 节），「怎么拿」写的是它带着哪一类。 */
const CLAIM_LABELS = { debt: '债权', share: '收入分成', equity: '股权' } as const

/** 把项目现在的样子整理成一份快照。发布那一刻调一次，之后这份内容就冻住了。 */
/**
 * 把项目现在的样子整理成一份快照。
 *
 * **只在投资权益填齐之后调**（publishVersion 先查过）。所以每一项都算得出来、合计也在：
 * 「算不了」的那几种情况走不到这里，下面不为它们留分支（DR-017）。
 */
function snapshotOf(
  source: Awaited<ReturnType<typeof getModelWithParticipations>>,
  capital: ProposalSnapshot['capital']
): ProposalSnapshot {
  const { model, participations } = source
  return {
    account: {
      revenueCents: model.account.revenueCents,
      costCents: model.account.costCents,
      investmentCents: model.account.investmentCents,
      profitCents: model.account.profitCents,
      distributableCents: model.account.distributableCents
    },
    quantities: model.quantities.map((item) => ({
      key: item.key,
      label: item.label,
      unit: item.unit,
      value: item.currentValue
    })),
    parameters: model.parameters.map((item) => ({
      label: item.label,
      flowLabel: item.flowLabel,
      amountCents: item.amountCents,
      source: item.source,
      pending: item.pending
    })),
    lines: model.roles.map((role) => {
      const rows = model.participation.lines.filter((line) => line.roleId === role.id)
      // 试算给每个角色至少一行，所以第一行必定在（DR-017）。
      const first = rows[0] as (typeof rows)[number]
      return {
        roleId: role.id,
        roleName: role.name,
        stageLabel: STAGE_LABELS[role.stage],
        rewardLabel:
          first.claim === 'cost'
            ? REWARD_LABELS[role.reward]
            : CLAIM_LABELS[first.claim as keyof typeof CLAIM_LABELS],
        basis: first.basis,
        totalCents: rows.reduce((sum, line) => sum + line.amountCents, 0),
        parties: rows.flatMap((line) => {
          // subjectId 为空的那一行是「还没有人承担」的占位，不是一方。
          // subjectName 和它同生同灭，所以判一个就够。
          if (line.subjectId === null) {
            return []
          }
          // 参与账的这一行就是用参与表算出来的，所以有 subjectId 就必定找得到那一条。
          // 不写 `?? 1` 之类的兜底：那一支永远走不到，留着只会让人以为它在起作用（DR-017）。
          const record = participations.find(
            (item) => item.roleId === role.id && item.subjectId === line.subjectId
          )
          return record === undefined
            ? []
            : [
                {
                  subjectId: record.subjectId,
                  subjectName: record.subjectName,
                  units: record.units,
                  amountCents: line.amountCents,
                  equityCents: line.equityCents
                }
              ]
        })
      }
    }),
    capital,
    hasPending: model.hasPending
  }
}

/** 页面上的一个方案版本。 */
export type ProposalVersionView = {
  id: string
  version: number
  summary: string
  current: boolean
  publishedAt: string
  publishedByName: string
  snapshot: ProposalSnapshot
}

/**
 * 把数据库的一行整理成页面要的形状。
 *
 * 快照是我们自己在发布那一刻写进去的，所以必定解析得出来；
 * 真解析不出来说明数据被外力改过，那时候拿一份空的继续显示比整页报错好——
 * 至少「谁在什么时候发布了第几版」这些还看得到。
 */
function toVersion(row: ProposalVersionRow): ProposalVersionView {
  return {
    id: row.id,
    version: row.version,
    summary: row.summary,
    current: row.status === 'published',
    publishedAt: row.published_at,
    publishedByName: row.published_by_name,
    snapshot: JSON.parse(row.content) as ProposalSnapshot
  }
}

/** 一个人在当前版本上的确认情况。 */
export type ConfirmerView = {
  subjectId: string
  subjectName: string
  work: boolean
  benefit: boolean
  /** 两件事都认了。 */
  done: boolean
}

/** 项目页 · 方案要显示的全部内容。 */
export type ProposalView = {
  /** 当前在用的那一版。还没发布过时为 null。 */
  current: ProposalVersionView | null
  /** 全部版本，新的在前。 */
  history: ProposalVersionView[]
  /** 当前版本上，每个成员确认到哪一步。 */
  confirmers: ConfirmerView[]
  /** 两件事都认了的人数。 */
  doneCount: number
  /** 应该确认的人数。 */
  totalCount: number
  /** 访问者自己还差哪几件事没认。已经全认了、或者他不是成员时为空。 */
  pendingForMe: ConfirmationKindValue[]
  /** 访问者能不能发布新版本。只有发起方能（R13）。 */
  canPublish: boolean
}

/**
 * 取项目页 · 方案的内容。
 *
 * @param members 这个项目的成员名单。确认进度按它算——
 *   「应确认的人数」是成员数，不是参与方数：没承担角色的成员也要对这门生意表态。
 * @param mySubjectIds 访问者名下的主体。用来算「我还差什么没认」。
 */
export async function getProposal(
  database: D1Database,
  projectId: string,
  context: {
    members: { subjectId: string; subjectName: string }[]
    mySubjectIds: string[]
    canPublish: boolean
  }
): Promise<ProposalView> {
  const rows = await listVersions(database, projectId)
  const history = rows.map(toVersion)
  const current = history.find((item) => item.current) ?? null
  const confirmations: ConfirmationRow[] =
    current === null ? [] : await listConfirmations(database, current.id)

  const confirmers: ConfirmerView[] = context.members.map((member) => {
    const mine = confirmations.filter((row) => row.subject_id === member.subjectId)
    const work = mine.some((row) => row.kind === 'work')
    const benefit = mine.some((row) => row.kind === 'benefit')
    return {
      subjectId: member.subjectId,
      subjectName: member.subjectName,
      work,
      benefit,
      done: work && benefit
    }
  })

  // 访问者自己还差哪几件事。一个账户可能代表几个主体，但在一个项目里只会是其中一个。
  const me = confirmers.find((item) => context.mySubjectIds.includes(item.subjectId))
  const pendingForMe: ConfirmationKindValue[] =
    current === null || me === undefined
      ? []
      : CONFIRMATION_KINDS.filter((kind) => (kind === 'work' ? !me.work : !me.benefit))

  return {
    current,
    history,
    confirmers,
    doneCount: confirmers.filter((item) => item.done).length,
    totalCount: confirmers.length,
    pendingForMe,
    canPublish: context.canPublish
  }
}

/**
 * 发布一个方案版本。
 *
 * 做三件事，在同一批里：顶掉旧版本、写入新版本、留痕。
 * 中间不会出现「两版同时在用」或者「一版都没有」的瞬间。
 *
 * **旧版本的确认不删。** R5 说确认记录绑定版本号，所以新版本天然带零条确认，
 * 不需要清任何东西；旧确认留着，是「他当时确认过 v1」这个事实的凭据。
 */
export async function publishVersion(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  summary: string,
  operation: Operation
): Promise<ProposalWriteResult> {
  const source = await getModelWithParticipations(database, projectId)
  // 一个角色都没有的项目没什么可确认的。拦在这里，而不是发出一份空方案让大家点头。
  if (source.model.roles.length === 0) {
    return { status: 'nothing_to_publish' }
  }
  // 投资权益没填齐的方案不发：各方点头的会是一份算不出来的条款，到结算那一步才发现。
  // 查的是试算和结算用的同一张单子。往后每个阶段都要有一版生效的方案，所以这里拦住，项目也就推不过去。
  const { blockers, capital } = source.model.participation
  if (capital === null) {
    return { status: 'not_ready', text: blockers.join(' ') }
  }
  const snapshot = snapshotOf(source, capital)

  const version = await nextVersionNumber(database, projectId)
  const id = newId()
  const at = operation.now.toISOString()
  const results = await database.batch([
    supersedeCurrentStatement(database, projectId),
    insertVersionStatement(database, {
      id,
      projectId,
      version,
      summary,
      content: JSON.stringify(snapshot),
      publishedBySubjectId: actor.acting.id,
      accountId: actor.accountId,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'proposal.published',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 发布了方案 v${version}`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.proposal.publish',
      targetType: 'project',
      targetId: projectId,
      detail: { version, summary },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  // 第二条是写入新版本。它没生效说明项目不在了，或者刚被终止。
  const inserted = results[1]
  return inserted !== undefined && inserted.meta.changes > 0
    ? { status: 'done', id }
    : { status: 'not_found' }
}

/**
 * 确认一件事。
 *
 * 只能确认当前那一版，而且同一个人对同一件事只确认一次——
 * 这两条都写在 SQL 的条件里，数据库的唯一约束和触发器也拦着。
 *
 * 确认是一个事实，记下就不能改也不能撤（见迁移里那两个触发器）。
 * 改主意了就等发起方出新版本，在新版本上不确认。
 */
export async function confirm(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { versionId: string; kind: ConfirmationKindValue; note: string },
  operation: Operation
): Promise<ProposalWriteResult> {
  const at = operation.now.toISOString()
  const subject = actor.acting
  let results: D1Result[]
  try {
    results = await database.batch([
      insertConfirmationStatement(database, {
        versionId: input.versionId,
        projectId,
        subjectId: subject.id,
        kind: input.kind,
        note: input.note,
        accountId: actor.accountId,
        at
      }),
      projectEventStatement(database, {
        id: newId(),
        projectId,
        kind: 'proposal.confirmed',
        actorSubjectId: subject.id,
        summary: `${subject.name} ${CONFIRMATION_LABELS[input.kind]}`,
        at
      }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: subject.id,
        action: 'project.proposal.confirm',
        targetType: 'project',
        targetId: projectId,
        detail: { versionId: input.versionId, kind: input.kind },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
  } catch (error) {
    // 唯一约束是「同一个人对同一版的同一件事只确认一次」。
    // 认出这一种换成一句能看懂的话；其余的错照常往上抛，不吞。
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      return { status: 'already_confirmed' }
    }
    throw error
  }
  const inserted = results[0]
  return inserted !== undefined && inserted.meta.changes > 0
    ? { status: 'done', id: input.versionId }
    : { status: 'not_found' }
}

/** 看一个历史版本。看不到或者不存在时返回 null。 */
export async function getVersion(
  database: D1Database,
  projectId: string,
  versionId: string
): Promise<ProposalVersionView | null> {
  const row = await findVersion(database, projectId, versionId)
  return row === null ? null : toVersion(row)
}

/** 当前在用的那一版。签约（B09）要靠它取经济条款（R6）。 */
export async function getCurrentVersion(
  database: D1Database,
  projectId: string
): Promise<ProposalVersionView | null> {
  const row = await findCurrentVersion(database, projectId)
  return row === null ? null : toVersion(row)
}
