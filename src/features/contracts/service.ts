/**
 * 合约的业务流程：按方案版本生成合约，当事方逐张签署。
 *
 * 负责：生成、读、签；把签署进度整理成页面要的内容。
 * 不负责：正文怎么写（见 draft.ts）；SQL（见 repo.ts）；
 * **签约本身**（在外部机构，见 src/providers/esign）。
 *
 * 这一块守四条：
 *
 *   R3  一行参与一份合约。房东同时当投资人就是两份，分开签。
 *   R6  经济条款取自方案版本。生成时从那一版的快照里抄，不读项目当前的数。
 *   R13 的分界：生成合约只有发起方能做；签字只有当事方本人能做——
 *       发起方不能替别人签，这是整条链路上最该守住的一条。
 *
 *   还有 Sam 要的那条治理规矩：
 *       **签字之前发起方一个人说了算，签字之后一个人说了不算。**
 *       所以出新方案版本时只作废「待签」的合约，已签的碰都不碰（触发器也拦着）。
 */
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { getEsignProvider } from '../../providers/esign'
import { doneStatements, noticeStatements } from '../notifications'
import type { NoticeRequest } from '../notifications'
import { projectEventStatement } from '../projects'
import { getCurrentVersion } from '../proposal'
import { getParticipations } from '../roles'
import { draftContract } from './draft'
import {
  findContract,
  insertContractStatement,
  insertSignatureStatement,
  listContracts,
  markSignedStatement,
  voidStaleContractsStatement
} from './repo'
import type { ContractRow, ContractStatusValue } from './repo'

/** 一次写入的结果。 */
export type ContractWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'no_proposal' }
  | { status: 'nothing_to_generate' }
  | { status: 'already_signed' }
  | { status: 'superseded' }

/** 页面上的一份合约。 */
export type ContractView = {
  id: string
  roleName: string
  subjectId: string
  subjectName: string
  amountCents: number
  content: string
  status: ContractStatusValue
  /** 依据的是第几版方案。 */
  version: number
  createdAt: string
  /** 签了的话，这几项有值。 */
  signedAt: string | null
  /** 哪家电子签机构签的。'simulated' 时页面要带「示意」标签。 */
  signatureProvider: string | null
  /** 外部机构那边的签署编号。平台只存这一个字符串，真凭证在他们那里。 */
  signatureExternalId: string | null
  /** 这一份是不是访问者自己的。自己的那几份排在最前面。 */
  mine: boolean
  /**
   * 这一份依据的方案是不是已经被新版取代了。
   * 取代了的待签合约签不了：条款已经变了，要等发起方按新方案重新生成。
   * 取代了的已签合约留着可查，但不再算进「签完了没有」。
   */
  stale: boolean
}

function toView(row: ContractRow, mySubjectIds: string[]): ContractView {
  return {
    stale: row.version_status !== 'published',
    id: row.id,
    roleName: row.role_name,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    amountCents: row.amount_cents,
    content: row.content,
    status: row.status,
    version: row.version,
    createdAt: row.created_at,
    signedAt: row.signed_at,
    signatureProvider: row.signature_provider,
    signatureExternalId: row.signature_external_id,
    mine: mySubjectIds.includes(row.subject_id)
  }
}

/** 项目页 · 合约要显示的全部内容。 */
export type ContractsView = {
  /** 当前这一版方案下的合约。 */
  contracts: ContractView[]
  /** 作废的那些：方案换版之后不再有效，留着可查。 */
  voided: ContractView[]
  /** 访问者自己待签的那几份。被动方进来最先要看的就是这个。 */
  mine: ContractView[]
  /** 已签的份数。 */
  signedCount: number
  /** 当前这一版下一共几份。 */
  totalCount: number
  /** 当前这一版方案是第几版。还没发布过时为 null。 */
  currentVersion: number | null
  /** 访问者能不能生成合约。只有发起方能（R13）。 */
  canGenerate: boolean
  /** 还有几行参与没有合约。发起方据此决定要不要再生成一次。 */
  missingCount: number
  /** 电子签是不是模拟的。是的话页面上要带「示意」标签。 */
  esignSimulated: boolean
}

/**
 * 取项目页 · 合约的内容。
 *
 * @param mySubjectIds 访问者名下的主体。用来算「哪几份是我的」。
 */
export async function getContracts(
  database: D1Database,
  projectId: string,
  context: { mySubjectIds: string[]; canGenerate: boolean }
): Promise<ContractsView> {
  const [rows, current, participations] = await Promise.all([
    listContracts(database, projectId),
    getCurrentVersion(database, projectId),
    getParticipations(database, projectId)
  ])
  const all = rows.map((row) => toView(row, context.mySubjectIds))
  const live = all.filter((item) => item.status !== 'void')
  // 进度只数依据当前方案的那几份：照旧方案签的不算「签完了」（DR-050）。
  const inForce = live.filter((item) => !item.stale)
  // 还有几行参与没出合约：发起方据此决定要不要再生成一次。
  // 没有当前版本时谈不上缺不缺，算 0。同样只认依据当前方案的。
  const covered = new Set(
    rows
      .filter((row) => row.status !== 'void' && row.version_status === 'published')
      .map((row) => row.participation_id)
  )
  const missingCount = current === null ? 0 : participations.filter((item) => !covered.has(item.id)).length

  return {
    contracts: live,
    voided: all.filter((item) => item.status === 'void'),
    mine: inForce.filter((item) => item.mine && item.status === 'pending'),
    signedCount: inForce.filter((item) => item.status === 'signed').length,
    totalCount: inForce.length,
    currentVersion: current === null ? null : current.version,
    canGenerate: context.canGenerate,
    missingCount,
    esignSimulated: getEsignProvider().simulated
  }
}

/**
 * 按当前这一版方案，为还没有合约的每一行参与生成一份。
 *
 * 做三件事：把依据旧版的待签合约作废、为每一行缺的参与生成一份、留痕。
 *
 * **已签的合约不作废。** 这正是那条治理规矩的落地处：
 * 签字之前发起方改方案、重出合约都行；签字之后那一份就定了，
 * 发起方一个人动不了它（数据库触发器也拦着）。
 *
 * 重复点「生成」不会多出合约：唯一约束钉在 (version_id, participation_id) 上，
 * 而且这里只给「还没有合约的参与」生成。
 */
export async function generateContracts(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  projectName: string,
  operation: Operation
): Promise<ContractWriteResult> {
  const current = await getCurrentVersion(database, projectId)
  // 没有方案就没有经济条款可取（R6）。拦在这里，而不是生成一份空合约。
  if (current === null) {
    return { status: 'no_proposal' }
  }

  const [existing, participations] = await Promise.all([
    listContracts(database, projectId),
    getParticipations(database, projectId)
  ])
  const covered = new Set(
    existing.filter((row) => row.version_id === current.id).map((row) => row.participation_id)
  )

  const at = operation.now.toISOString()
  const statements: D1PreparedStatement[] = [
    // 依据旧版的待签合约先作废：方案换版之后签它没有意义。
    voidStaleContractsStatement(database, projectId, current.id)
  ]
  let made = 0
  /** 这一轮要通知谁去签字。攒起来，最后和合约放进同一批。 */
  const pending: NoticeRequest[] = []
  for (const participation of participations) {
    if (covered.has(participation.id)) {
      continue
    }
    // 条款从快照里抄，不读项目当前的角色表（R6）。
    const line = current.snapshot.lines.find((item) => item.roleId === participation.roleId)
    const party = line?.parties.find((item) => item.subjectId === participation.subjectId)
    // 这一行参与在那一版快照里没有对应的一方，说明它是发布之后才加的：
    // 它要等下一版方案，这一轮先不给它出合约。
    if (line === undefined || party === undefined) {
      continue
    }
    made += 1
    // 合约一生成，当事方就有一件事要做：签字。这条通知和合约本身同一批提交——
    // 分两批的话，合约生成成功、通知失败，人就永远等不到提醒（见 notifications）。
    pending.push({
      subjectId: participation.subjectId,
      kind: 'contract.to_sign',
      title: `「${line.roleName}」的合约等你签`,
      href: `/p/${projectId}/contracts`,
      projectId
    })
    statements.push(
      insertContractStatement(database, {
        id: newId(),
        projectId,
        versionId: current.id,
        participationId: participation.id,
        subjectId: participation.subjectId,
        roleName: line.roleName,
        amountCents: party.amountCents,
        content: draftContract({
          projectName,
          version: current.version,
          subjectName: participation.subjectName,
          line,
          party
        }),
        accountId: actor.accountId,
        at
      })
    )
  }

  if (made === 0) {
    return { status: 'nothing_to_generate' }
  }

  statements.push(
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'contract.generated',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 按方案 v${current.version} 生成了 ${made} 份合约`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.contract.generate',
      targetType: 'project',
      targetId: projectId,
      detail: { versionId: current.id, count: made },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  )
  statements.push(...(await noticeStatements(database, pending, at)))
  await database.batch(statements)
  return { status: 'done', id: current.id }
}

/**
 * 签一份合约。
 *
 * **只有当事方本人签得了。** 发起方权力再大也不能替别人签字——
 * 这是整条链路上最该守住的一条，所以在这里判一次、SQL 的条件里再判一次。
 *
 * 签这个动作本身不在平台做：送去电子签机构，接回一个编号
 * （docs/PRE-SETTING.md 第 12.0 节）。现阶段是模拟实现，点一下即视为签署，
 * 界面上带「示意」标签。
 */
export async function signContract(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  contractId: string,
  operation: Operation
): Promise<ContractWriteResult> {
  const row = await findContract(database, projectId, contractId)
  if (row === null) {
    return { status: 'not_found' }
  }
  if (row.status === 'signed') {
    return { status: 'already_signed' }
  }
  // 作废的合约签不了：方案已经换版，这一份不再有效。
  if (row.status === 'void') {
    return { status: 'not_found' }
  }
  // 方案换了版、发起方还没重新生成合约的那段时间里，旧版的待签合约还摆在那儿。
  // 它依据的条款已经不是现在这一版了，签下去签的是旧条款（R6）——拦住。
  // 这里判一次，写入的语句里再判一次：两个人同时「发新版」和「签字」时不会漏过去。
  if (row.version_status !== 'published') {
    return { status: 'superseded' }
  }
  // 只有当事方本人签得了。一个账户可以代表几个主体，取其中对得上的那个。
  if (!actor.subjects.some((subject) => subject.id === row.subject_id)) {
    return { status: 'not_allowed' }
  }

  // 送去签。签不成就抛错，不会留下一份「签了一半」的记录。
  const provider = getEsignProvider()
  const receipt = await provider.sign({
    contractId: row.id,
    signerSubjectId: row.subject_id,
    signerName: row.subject_name,
    content: row.content
  })

  const at = operation.now.toISOString()
  const results = await database.batch([
    insertSignatureStatement(database, {
      contractId: row.id,
      projectId,
      subjectId: row.subject_id,
      provider: receipt.provider,
      externalId: receipt.externalId,
      signedAt: receipt.signedAt,
      accountId: actor.accountId
    }),
    markSignedStatement(database, projectId, row.id),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'contract.signed',
      actorSubjectId: row.subject_id,
      summary: `${row.subject_name} 签署了「${row.role_name}」的合约`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: row.subject_id,
      action: 'project.contract.sign',
      targetType: 'project',
      targetId: projectId,
      detail: { contractId: row.id, provider: receipt.provider, externalId: receipt.externalId },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    // 签完就把那条待办销掉。签了约还在催你签约，是最让人不信任一个系统的那种细节。
    ...(await doneStatements(
      database,
      { subjectId: row.subject_id, kind: 'contract.to_sign', projectId },
      at
    ))
  ])
  // 第一条是写签署记录。它没生效说明这一份刚被别人签了、或者刚被作废。
  const inserted = results[0]
  return inserted !== undefined && inserted.meta.changes > 0
    ? { status: 'done', id: row.id }
    : { status: 'not_found' }
}

/** 看一份合约。看不到或者不存在时返回 null。 */
export async function getContract(
  database: D1Database,
  projectId: string,
  contractId: string,
  mySubjectIds: string[]
): Promise<ContractView | null> {
  const row = await findContract(database, projectId, contractId)
  return row === null ? null : toView(row, mySubjectIds)
}
