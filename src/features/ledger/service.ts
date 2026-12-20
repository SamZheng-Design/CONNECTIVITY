/**
 * 到位与项目账户的业务流程：开账户、列出应到位、交付、核验。
 *
 * 负责：把合约变成一份「谁该出什么」的清单，并跟踪每一项到没到。
 * 不负责：SQL（见 repo.ts）；**真的开户和收钱**（在支付机构，见 src/providers/payment）。
 *
 * **平台不碰钱**（PRE-SETTING 第 12.0 节）。这一块存的是
 * 「这一笔该是多少、打没打」，不是付款凭证本身。真凭证在支付机构那里，
 * 平台存的是它给的流水号。
 *
 * 这一块守四条：
 *
 *   R3  一行参与一项应到位，和合约同一个粒度。一个人既出钱又出房子，
 *       那是两项——钱到账和房子交付是两个完全不同的时点，合成一项就答不出
 *       「他到位了没有」。
 *
 *   R7  整数分。应出的金额不让任何人手填，只能从认购那边取——
 *       手填的话，签约时双方看到的数和实际要打的数就会对不上。
 *
 *   R10 「待补」不当作零。没有认购撑着的资金角色，列出来的是一项
 *       金额为零的 in_kind？不——它根本不该被列出来，见 buildContributions。
 *
 *   R13 的分界：列清单、核验是发起方的事；说「我交了」只有本人做得了。
 *       发起方不能替别人宣布他出了钱。
 */
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { getPaymentProvider } from '../../providers/payment'
import { getContracts } from '../contracts'
import { doneStatements, noticeStatements } from '../notifications'
import type { NoticeRequest } from '../notifications'
import { projectEventStatement } from '../projects'
import {
  findAccount,
  findContribution,
  insertAccountStatement,
  insertContributionEntryStatement,
  insertContributionStatement,
  listContributions,
  markDeliveredStatement,
  markReturnedStatement,
  markVerifiedStatement,
  sumContributionEntries
} from './repo'
import type { ContributionKindValue, ContributionRow, ContributionStatusValue } from './repo'

/** 一次写入的结果。 */
export type LedgerWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'no_account' }
  | { status: 'account_exists' }
  | { status: 'not_all_signed' }
  | { status: 'nothing_to_list' }
  | { status: 'already_delivered' }
  | { status: 'already_verified' }
  | { status: 'not_delivered' }

/** 页面上的一项应到位。 */
export type ContributionView = {
  id: string
  roleName: string
  subjectId: string
  subjectName: string
  kind: ContributionKindValue
  amountCents: number
  what: string
  status: ContributionStatusValue
  deliveredAt: string | null
  deliveredNote: string
  /** 支付机构那边的流水号。平台只存这一个字符串。 */
  externalId: string
  verifiedAt: string | null
  /** 这一项是不是访问者自己的。只有自己的那几项能标「我交了」。 */
  mine: boolean
}

/** 项目页 · 到位要显示的全部内容。 */
export type LedgerView = {
  /** 账户开了没有。没开时为 null。 */
  account: { externalId: string; provider: string; openedAt: string } | null
  /** 应到位的全部项目。 */
  contributions: ContributionView[]
  /** 访问者自己还没交的那几项。被动方进来最先要看的就是这个。 */
  mine: ContributionView[]
  /** 发起方等着核验的那几项。 */
  awaitingVerify: ContributionView[]
  /** 应到位的现金总额。 */
  targetCents: number
  /** 已经核验到账的现金。**这就是项目账户上的余额**——由记录推算，不单独存。 */
  receivedCents: number
  /** 已核验的项数。 */
  verifiedCount: number
  totalCount: number
  /** 访问者能不能开户、列清单、核验。只有发起方能（R13）。 */
  canManage: boolean
  /** 合约是不是都签完了。没签完就不该列清单。 */
  allSigned: boolean
  /** 还有几份合约没签。 */
  unsignedCount: number
  /** 支付是不是模拟的。是的话页面上要带「示意」标签。 */
  paymentSimulated: boolean
}

function toView(row: ContributionRow, mySubjectIds: string[]): ContributionView {
  return {
    id: row.id,
    roleName: row.role_name,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    kind: row.kind,
    amountCents: row.amount_cents,
    what: row.what,
    status: row.status,
    deliveredAt: row.delivered_at,
    deliveredNote: row.delivered_note,
    externalId: row.external_id,
    verifiedAt: row.verified_at,
    mine: mySubjectIds.includes(row.subject_id)
  }
}

/** 第一条语句有没有真的改到行。 */
function changed(results: D1Result[]): boolean {
  const first = results[0]
  return first !== undefined && first.meta.changes > 0
}

/**
 * 取项目页 · 到位的内容。
 *
 * 「已到位多少」不向支付机构要，也不另存一个数：由台账里「出资到位」的流水加总算出来（R8）。
 * 两边各存一份就一定有对不上的那天，而对不上的时候谁也说不清哪个才是对的。
 */
export async function getLedger(
  database: D1Database,
  projectId: string,
  context: { mySubjectIds: string[]; canManage: boolean }
): Promise<LedgerView> {
  const [account, rows, contracts, receivedCents] = await Promise.all([
    findAccount(database, projectId),
    listContributions(database, projectId),
    getContracts(database, projectId, { mySubjectIds: context.mySubjectIds, canGenerate: false }),
    sumContributionEntries(database, projectId)
  ])

  const contributions = rows.map((row) => toView(row, context.mySubjectIds))
  const cash = contributions.filter((item) => item.kind === 'cash')
  const unsignedCount = contracts.totalCount - contracts.signedCount

  return {
    account:
      account === null
        ? null
        : { externalId: account.external_id, provider: account.provider, openedAt: account.opened_at },
    contributions,
    mine: contributions.filter((item) => item.mine && item.status === 'pending'),
    awaitingVerify: contributions.filter((item) => item.status === 'delivered'),
    targetCents: cash.reduce((sum, item) => sum + item.amountCents, 0),
    receivedCents,
    verifiedCount: contributions.filter((item) => item.status === 'verified').length,
    totalCount: contributions.length,
    canManage: context.canManage,
    // 合约一份都还没生成时，谈不上「都签完了」。
    allSigned: contracts.totalCount > 0 && unsignedCount === 0,
    unsignedCount,
    paymentSimulated: getPaymentProvider().simulated
  }
}

/**
 * 给项目开一个虚拟账户。
 *
 * 平台只发指令、接结果：账户开在支付机构，这里存的是对方给的编号
 * （PRE-SETTING 第 12.0 节）。现阶段是模拟实现，界面上带「示意」。
 */
export async function openAccount(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  projectName: string,
  operation: Operation
): Promise<LedgerWriteResult> {
  const existing = await findAccount(database, projectId)
  if (existing !== null) {
    return { status: 'account_exists' }
  }

  const provider = getPaymentProvider()
  const receipt = await provider.openAccount({ projectId, projectName })

  const at = operation.now.toISOString()
  const id = newId()
  const results = await database.batch([
    insertAccountStatement(database, {
      id,
      projectId,
      provider: receipt.provider,
      externalId: receipt.externalId,
      openedAt: receipt.openedAt,
      accountId: actor.accountId
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'account.opened',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 为项目开了账户`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.account.open',
      targetType: 'project',
      targetId: projectId,
      detail: { provider: receipt.provider, externalId: receipt.externalId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id } : { status: 'not_found' }
}

/** 列清单时每一行要知道的东西。由路由从别的功能取齐之后传进来。 */
export type ContributionSource = {
  participationId: string
  subjectId: string
  roleName: string
  /** 这个角色是不是出钱的。出钱的列成 cash，其余列成 in_kind。 */
  capital: boolean
  /** 出钱的那几项应出多少。**只能来自认购**，没有认购撑着时为 0。 */
  amountCents: number
}

/**
 * 按已签的合约，列出「谁该出什么」。
 *
 * **为什么出钱的金额只能来自认购、不让发起方手填：**
 * 手填的话，签约时双方看到的数和实际要打的数就可能对不上，而这时候
 * 合约已经签了、改不动了（B09）。所以没有认购撑着的资金角色一项也不列，
 * 让发起方回去先把募资那一步做完——「待补」不当作零（R10）。
 *
 * 非现金贡献列成一项，金额为零：房子和时间不走项目账户，
 * 它们的「到位」是交付和核验，不是打款。
 */
export async function listContributionsFor(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  sources: ContributionSource[],
  operation: Operation
): Promise<LedgerWriteResult> {
  const account = await findAccount(database, projectId)
  if (account === null) {
    return { status: 'no_account' }
  }

  const existing = await listContributions(database, projectId)
  const covered = new Set(existing.map((row) => row.participation_id))

  const at = operation.now.toISOString()
  const statements: D1PreparedStatement[] = []
  /** 这一轮要通知谁去交付。攒起来，最后和清单放进同一批。 */
  const pending: NoticeRequest[] = []
  let made = 0
  for (const source of sources) {
    if (covered.has(source.participationId)) {
      continue
    }
    // 出钱的角色没有认购撑着，就不列这一项：发起方得回去把募资做完。
    // 列一项金额为零的出资，等于把「还不知道多少」写成了「零」（R10）。
    if (source.capital && source.amountCents <= 0) {
      continue
    }
    made += 1
    pending.push({
      subjectId: source.subjectId,
      kind: 'contribution.to_deliver',
      title: source.capital
        ? `「${source.roleName}」要出的钱等你打款`
        : `「${source.roleName}」要交付的东西等你`,
      href: `/p/${projectId}/ledger`,
      projectId
    })
    statements.push(
      insertContributionStatement(database, {
        id: newId(),
        projectId,
        participationId: source.participationId,
        subjectId: source.subjectId,
        roleName: source.roleName,
        kind: source.capital ? 'cash' : 'in_kind',
        amountCents: source.capital ? source.amountCents : 0,
        what: source.capital ? '' : `按合约交付「${source.roleName}」约定的内容`,
        accountId: actor.accountId,
        at
      })
    )
  }

  if (made === 0) {
    return { status: 'nothing_to_list' }
  }

  statements.push(
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'contribution.listed',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 列出了 ${made} 项应到位的贡献`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.contribution.list',
      targetType: 'project',
      targetId: projectId,
      detail: { count: made },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  )
  statements.push(...(await noticeStatements(database, pending, at)))
  await database.batch(statements)
  return { status: 'done', id: projectId }
}

/**
 * 贡献方说「我交了」。
 *
 * **只有本人做得了。** 发起方权力再大，也不能替别人宣布他出了钱——
 * 和签合约、撤回认购那两条是同一个道理。
 *
 * 出钱的那几项会同时送一笔收款指令去支付机构，接回一个流水号。
 * 平台只存这个号，真凭证在他们那里。非现金贡献不走这一步：
 * 房子和时间不经过项目账户。
 */
export async function markDelivered(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  contributionId: string,
  note: string,
  operation: Operation
): Promise<LedgerWriteResult> {
  const row = await findContribution(database, projectId, contributionId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'verified') {
    return { status: 'already_verified' }
  }
  if (row.status === 'delivered') {
    return { status: 'already_delivered' }
  }
  if (!actor.subjects.some((subject) => subject.id === row.subject_id)) {
    return { status: 'not_allowed' }
  }

  const account = await findAccount(database, projectId)
  if (account === null) {
    return { status: 'no_account' }
  }

  // 出钱的那几项送去支付机构收款，接回流水号；出房子出时间的不走这一步。
  let externalId = ''
  if (row.kind === 'cash') {
    const receipt = await getPaymentProvider().collect({
      contributionId: row.id,
      accountExternalId: account.external_id,
      payerSubjectId: row.subject_id,
      payerName: row.subject_name,
      amountCents: row.amount_cents
    })
    externalId = receipt.externalId
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    markDeliveredStatement(database, {
      projectId,
      contributionId: row.id,
      subjectId: row.subject_id,
      note,
      externalId,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'contribution.delivered',
      actorSubjectId: row.subject_id,
      summary:
        row.kind === 'cash'
          ? `${row.subject_name} 出资到账，待发起方核验`
          : `${row.subject_name} 交付了「${row.role_name}」，待发起方核验`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: row.subject_id,
      action: 'project.contribution.deliver',
      targetType: 'project',
      targetId: projectId,
      detail: { contributionId: row.id, kind: row.kind, externalId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/**
 * 发起方核验：确实到了。
 *
 * **核验过的就定了**，触发器 contributions_verified_is_final 不让再动。
 * 这是 B09 那条治理规矩在钱这一侧的落点：核验过「这 60 万到账了」之后，
 * 谁也不能把它改回「没到」。真要撤，得在台账上记一笔反向的，不是抹掉历史。
 */
export async function verifyContribution(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  contributionId: string,
  operation: Operation
): Promise<LedgerWriteResult> {
  const row = await findContribution(database, projectId, contributionId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'verified') {
    return { status: 'already_verified' }
  }
  if (row.status === 'pending') {
    return { status: 'not_delivered' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    markVerifiedStatement(database, {
      projectId,
      contributionId: row.id,
      bySubjectId: actor.acting.id,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'contribution.verified',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 核验了 ${row.subject_name} 的「${row.role_name}」`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.contribution.verify',
      targetType: 'project',
      targetId: projectId,
      detail: { contributionId: row.id, amountCents: row.amount_cents },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    // 钱到了就记一笔台账，和核验放在同一批：不会出现「核验了但账上没有」。
    // 是不是现金、记没记过，条件都在语句里；非现金贡献这一条不会写入任何东西。
    insertContributionEntryStatement(database, {
      id: newId(),
      projectId,
      contributionId: row.id,
      summary: `${row.subject_name} 的出资到位（${row.role_name}）`,
      accountId: actor.accountId
    }),
    // 核验通过这一项才算真的到位，待办到这一步才销。
    // 贡献方点「我交了」的时候不销：那时候钱可能还在路上。
    ...(await doneStatements(
      database,
      { subjectId: row.subject_id, kind: 'contribution.to_deliver', projectId },
      at
    ))
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}

/**
 * 发起方打回：说交了，但其实没到。
 *
 * 退回「还没到位」，让贡献方重新来一次。打回要留痕——
 * 「谁说交了但其实没到」是后面算声誉时要用的事实（B13）。
 */
export async function returnContribution(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  contributionId: string,
  operation: Operation
): Promise<LedgerWriteResult> {
  const row = await findContribution(database, projectId, contributionId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'verified') {
    return { status: 'already_verified' }
  }
  if (row.status === 'pending') {
    return { status: 'not_delivered' }
  }

  const at = operation.now.toISOString()
  const results = await database.batch([
    markReturnedStatement(database, projectId, row.id),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'contribution.returned',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 打回了 ${row.subject_name} 的「${row.role_name}」，还没到位`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.contribution.return',
      targetType: 'project',
      targetId: projectId,
      detail: { contributionId: row.id },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: row.id } : { status: 'not_found' }
}
