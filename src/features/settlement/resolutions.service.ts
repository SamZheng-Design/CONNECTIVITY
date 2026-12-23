/**
 * 股东决议：分红和清算（docs/PRE-SETTING.md 第 4.5 节，DR-057、DR-058、DR-061、DR-063）。
 *
 * 归股东的钱平时留在项目里。要拿出来只有两条路，走的是同一套流程：
 *
 *   分红  从以前各期留给股东的钱（留存）里拿出一笔，按持股分。分的只能是留存，不动各方投进来的钱。
 *   清算  项目结束时把账上的钱全部分掉：先补欠着各方的款，再还借款的本金，剩下的按持股分。
 *         分完项目进入「结束」。
 *
 *   发起方提出 → 每个股东本人确认 → 发起方执行。
 *   有一个股东不同意，这一次作废；发起方也可以撤回。作废之后可以改了数再提。
 *
 * 怎么算在 src/domain/terms/capital.ts（declareDividend、liquidate），这里只管流程和记账。
 * 同一时间只有一件事在等确认：有一期结算开着时提不了决议，有决议等着时开不了新的一期。
 */
import { capitalHoldings, declareDividend, liquidate, periodBlockers } from '../../domain/terms'
import { newId } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import type { Viewer } from '../../platform/viewer'
import { getPaymentProvider } from '../../providers/payment'
import { doneForProjectStatements, doneStatements, noticeStatements } from '../notifications'
import { projectAdvanceStatement, projectEventStatement, PROJECT_PATHS } from '../projects'
import { insertEntryStatement, listDebts, listEntries, listLoans, listPeriods } from './repo'
import {
  closeResolutionStatement,
  findOpenResolution,
  findResolutionLine,
  insertResolutionLineStatement,
  insertResolutionStatement,
  listPrincipalRepaid,
  listResolutionLines,
  listResolutions,
  payLineStatement,
  respondLineStatement
} from './resolutions.repo'
import type {
  ResolutionClaimValue,
  ResolutionKindValue,
  ResolutionLineRow,
  ResolutionLineStatusValue,
  ResolutionRow,
  ResolutionStatusValue
} from './resolutions.repo'
import { balanceOf, debtRepayStatements, investedOf, owedOf } from './service'
import type { SettlementBasis } from './service'

/** 一次写入的结果。 */
export type ResolutionWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  /** 有一期结算还没分完：先把它走完。 */
  | { status: 'period_open' }
  /** 已经有一次决议等着股东确认。 */
  | { status: 'resolution_exists' }
  /** 权益结构说不通，或者持股的角色还没有人。text 里逐条说清差什么。 */
  | { status: 'not_ready'; text: string }
  /** 想分的比留存多。 */
  | { status: 'over_retained'; availableCents: number }
  /** 账上没有钱：没什么可清算的，项目可以直接结束。 */
  | { status: 'nothing_to_distribute' }
  | { status: 'not_all_confirmed' }
  /** 提出之后账上的数变了（有人放弃了欠款）：撤回重提。 */
  | { status: 'stale' }

/** 页面上决议里的一行。 */
export type ResolutionLineView = {
  id: string
  subjectName: string
  roleName: string
  claim: ResolutionClaimValue
  /** 持多少股。收回本金的那一行是 0。 */
  units: number
  amountCents: number
  status: ResolutionLineStatusValue
  note: string
  /** 这一行是不是访问者自己的。只有自己的那一行有表态入口。 */
  mine: boolean
  paidAt: string | null
  externalId: string
}

/** 页面上的一次决议。 */
export type ResolutionView = {
  id: string
  kind: ResolutionKindValue
  /** 这一次一共分出去多少。 */
  amountCents: number
  /** 清算时先拿去补欠款的那一部分。分红是 0。 */
  arrearsCents: number
  note: string
  status: ResolutionStatusValue
  voidReason: string
  createdAt: string
  closedAt: string | null
  lines: ResolutionLineView[]
  /** 还有几个股东没确认。 */
  waitingCount: number
}

/** 项目页 · 结算里「股东的钱」那一栏要的全部内容。 */
export type ResolutionsView = {
  /** 留存：以前各期归股东、还留在项目里的钱。亏着的时候是负数。 */
  retainedCents: number
  /** 现在最多能分红多少。留存不大于零时是 0。 */
  dividendableCents: number
  /** 账上现在的钱。清算分的就是它。 */
  balanceCents: number
  /** 等着股东确认的那一次。没有时为 null。 */
  open: ResolutionView | null
  /** 已经分完或者作废的，新的在前。 */
  past: ResolutionView[]
  /** 访问者能不能提出、撤回、执行。只有发起方能（R13）。 */
  canManage: boolean
}

const KIND_LABELS: Record<ResolutionKindValue, string> = { dividend: '分红', liquidation: '清算' }

/** 项目账上现在的几个数。 */
async function positionOf(database: D1Database, projectId: string) {
  const [entries, debts] = await Promise.all([
    listEntries(database, projectId),
    listDebts(database, projectId)
  ])
  const balanceCents = balanceOf(entries)
  const owedCents = owedOf(debts)
  // 留存 = 账上的钱 − 各方投进来的钱 − 欠着没付的。和每一期结算用的是同一个口径。
  return { debts, balanceCents, owedCents, retainedCents: balanceCents - investedOf(entries) - owedCents }
}

function toView(row: ResolutionRow, lines: ResolutionLineRow[], mySubjectIds: string[]): ResolutionView {
  const own = lines.filter((line) => line.resolution_id === row.id)
  return {
    id: row.id,
    kind: row.kind,
    amountCents: row.amount_cents,
    arrearsCents: row.amount_cents - own.reduce((sum, line) => sum + line.amount_cents, 0),
    note: row.note,
    status: row.status,
    voidReason: row.void_reason,
    createdAt: row.created_at,
    closedAt: row.closed_at,
    lines: own.map((line) => ({
      id: line.id,
      subjectName: line.subject_name,
      roleName: line.role_name,
      claim: line.claim,
      units: line.units,
      amountCents: line.amount_cents,
      status: line.status,
      note: line.note,
      mine: mySubjectIds.includes(line.subject_id),
      paidAt: line.paid_at,
      externalId: line.external_id
    })),
    waitingCount: own.filter((line) => line.status === 'pending').length
  }
}

/** 取「股东的钱」那一栏的内容。 */
export async function getResolutions(
  database: D1Database,
  projectId: string,
  context: { mySubjectIds: string[]; canManage: boolean }
): Promise<ResolutionsView> {
  const [position, rows, lines] = await Promise.all([
    positionOf(database, projectId),
    listResolutions(database, projectId),
    listResolutionLines(database, projectId)
  ])
  const views = rows.map((row) => toView(row, lines, context.mySubjectIds))
  return {
    retainedCents: position.retainedCents,
    dividendableCents: Math.max(0, position.retainedCents),
    balanceCents: position.balanceCents,
    open: views.find((view) => view.status === 'proposed') ?? null,
    past: views.filter((view) => view.status !== 'proposed'),
    canManage: context.canManage
  }
}

/**
 * 提出一次分红或者清算。只有发起方做得了（路由判）。
 *
 * 各行的数在这一刻算好、写下来：股东确认的就是这些数，之后不再变。要改就撤回重提。
 *
 * @param input.amountCents 分红分多少。清算不看这一项，分的是账上全部的钱
 * @param basis 条款和参与，和结算一期用的是同一份
 */
export async function proposeResolution(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { kind: ResolutionKindValue; amountCents: number; note: string },
  basis: SettlementBasis,
  operation: Operation
): Promise<ResolutionWriteResult> {
  const periods = await listPeriods(database, projectId)
  if (periods.some((row) => row.status !== 'settled')) {
    return { status: 'period_open' }
  }
  if ((await findOpenResolution(database, projectId)) !== null) {
    return { status: 'resolution_exists' }
  }

  const loans = await listLoans(database, projectId)
  const participations = basis.participations.map((item) => ({ ...item, loanCents: loans.get(item.id) ?? 0 }))
  const blockers = periodBlockers(basis.classes, basis.roles, participations)
  if (blockers.length > 0) {
    return { status: 'not_ready', text: blockers.join(' ') }
  }
  const holdings = capitalHoldings(
    basis.classes,
    basis.roles.map((role) => ({
      roleId: role.id,
      roleName: role.name,
      lends: role.lends,
      shareUnits: role.shareUnits,
      equityUnits: role.equityUnits
    })),
    participations.map((item) => ({
      id: item.id,
      roleId: item.roleId,
      units: item.units,
      paidCents: item.loanCents
    }))
  )
  const position = await positionOf(database, projectId)

  /** 这一次的各行：哪一行参与、凭什么、几股、多少钱。 */
  const made: { participationId: string; claim: ResolutionClaimValue; units: number; amountCents: number }[] =
    []
  const unitsOf = (participationId: string): number =>
    // 这一行出自股东名单，所以必定找得到（DR-017）。
    (holdings.equity.find((holder) => holder.id === participationId) as { units: number }).units

  let totalCents = input.amountCents
  if (input.kind === 'dividend') {
    const availableCents = Math.max(0, position.retainedCents)
    if (input.amountCents > availableCents) {
      return { status: 'over_retained', availableCents }
    }
    const result = declareDividend({
      retainedCents: position.retainedCents,
      amountCents: input.amountCents,
      equity: holdings.equity
    })
    for (const line of result.lines) {
      made.push({
        participationId: line.id,
        claim: 'equity',
        units: unitsOf(line.id),
        amountCents: line.amountCents
      })
    }
  } else {
    if (position.balanceCents === 0) {
      return { status: 'nothing_to_distribute' }
    }
    totalCents = position.balanceCents
    // 每个债权人还没收回的本金 = 借给项目的 − 已经还给他的。
    const repaidLeft = await listPrincipalRepaid(database, projectId)
    const lenders = holdings.lenders.map((lender) => {
      // 债权人名单是用同一批参与算出来的，所以必定找得到（DR-017）。
      const subjectId = (participations.find((item) => item.id === lender.id) as { subjectId: string })
        .subjectId
      const back = Math.min(lender.principalCents, repaidLeft.get(subjectId) ?? 0)
      repaidLeft.set(subjectId, (repaidLeft.get(subjectId) ?? 0) - back)
      return { id: lender.id, principalCents: lender.principalCents - back }
    })
    const result = liquidate({
      cashCents: position.balanceCents,
      arrearsCents: position.owedCents,
      lenders,
      equity: holdings.equity
    })
    for (const line of result.principalLines) {
      made.push({ participationId: line.id, claim: 'principal', units: 0, amountCents: line.amountCents })
    }
    for (const line of result.equityLines) {
      made.push({
        participationId: line.id,
        claim: 'equity',
        units: unitsOf(line.id),
        amountCents: line.amountCents
      })
    }
  }

  const id = newId()
  const at = operation.now.toISOString()
  const label = KIND_LABELS[input.kind]
  const statements: D1PreparedStatement[] = [
    insertResolutionStatement(database, {
      id,
      projectId,
      kind: input.kind,
      amountCents: totalCents,
      note: input.note,
      accountId: actor.accountId,
      at
    })
  ]
  const shareholders: string[] = []
  for (const line of made) {
    // 各行出自同一批参与和角色，所以两项都找得到（DR-017）。
    const participation = participations.find((item) => item.id === line.participationId) as {
      roleId: string
      subjectId: string
    }
    const role = basis.roles.find((item) => item.id === participation.roleId) as { name: string }
    if (line.claim === 'equity') {
      shareholders.push(participation.subjectId)
    }
    statements.push(
      insertResolutionLineStatement(database, {
        id: newId(),
        resolutionId: id,
        projectId,
        participationId: line.participationId,
        subjectId: participation.subjectId,
        roleName: role.name,
        claim: line.claim,
        units: line.units,
        amountCents: line.amountCents,
        note: ''
      })
    )
  }
  statements.push(
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: `resolution.${input.kind}.proposed`,
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 提出${label}，等全体股东确认`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.resolution.propose',
      targetType: 'project',
      targetId: projectId,
      detail: { resolutionId: id, kind: input.kind, amountCents: totalCents, lines: made.length },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    ...(await noticeStatements(
      database,
      [...new Set(shareholders)].map((subjectId) => ({
        subjectId,
        kind: 'payout.to_confirm' as const,
        title: `这一次${label}等你确认`,
        href: PROJECT_PATHS.settlement(projectId),
        projectId
      })),
      at
    ))
  )
  await database.batch(statements)
  return { status: 'done', id }
}

/**
 * 股东对自己那一行表态。**只有本人做得了**——发起方不能替股东点头。
 *
 * 不同意的话，这一次就此作废：分红和清算要全体股东同意（DR-058），少一个人就不成立。
 * 平台不判谁对谁错，只把话记下来；谈定之后由发起方改了数再提。
 */
export async function respondToResolution(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { lineId: string; agree: boolean; note: string },
  operation: Operation
): Promise<ResolutionWriteResult> {
  const line = await findResolutionLine(database, projectId, input.lineId)
  const open = await findOpenResolution(database, projectId)
  // 只有等着确认的那一次、按持股分的那几行能表态。收回本金的那几行不用确认。
  if (line === null || open === null || open.id !== line.resolution_id || line.claim !== 'equity') {
    return { status: 'not_found' }
  }
  if (!actor.subjects.some((subject) => subject.id === line.subject_id)) {
    return { status: 'not_allowed' }
  }

  const at = operation.now.toISOString()
  const label = KIND_LABELS[open.kind]
  const statements: D1PreparedStatement[] = [
    respondLineStatement(database, {
      projectId,
      lineId: line.id,
      subjectId: line.subject_id,
      status: input.agree ? 'confirmed' : 'rejected',
      note: input.note,
      at
    }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: input.agree ? 'resolution.confirmed' : 'resolution.rejected',
      actorSubjectId: line.subject_id,
      summary: input.agree
        ? `${line.subject_name} 同意这一次${label}`
        : `${line.subject_name} 不同意这一次${label}，这一次作废`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: line.subject_id,
      action: 'project.resolution.respond',
      targetType: 'project',
      targetId: projectId,
      detail: { resolutionId: open.id, lineId: line.id, agree: input.agree },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ]
  if (input.agree) {
    statements.push(
      ...(await doneStatements(
        database,
        { subjectId: line.subject_id, kind: 'payout.to_confirm', projectId },
        at
      ))
    )
  } else {
    statements.push(
      closeResolutionStatement(database, {
        resolutionId: open.id,
        status: 'void',
        reason: `${line.subject_name} 不同意`,
        at
      }),
      // 作废了，别的股东也不用再确认。
      ...doneForProjectStatements(database, { kind: 'payout.to_confirm', projectId }, at)
    )
  }
  await database.batch(statements)
  return { status: 'done', id: open.id }
}

/** 发起方撤回还没执行的那一次。撤回之后可以改了数再提。 */
export async function withdrawResolution(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  operation: Operation
): Promise<ResolutionWriteResult> {
  const open = await findOpenResolution(database, projectId)
  if (open === null) {
    return { status: 'not_found' }
  }
  const at = operation.now.toISOString()
  await database.batch([
    closeResolutionStatement(database, { resolutionId: open.id, status: 'void', reason: '发起方撤回', at }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'resolution.withdrawn',
      actorSubjectId: actor.acting.id,
      summary: `${actor.acting.name} 撤回了这一次${KIND_LABELS[open.kind]}`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.resolution.withdraw',
      targetType: 'project',
      targetId: projectId,
      detail: { resolutionId: open.id },
      requestId: operation.requestId,
      occurredAt: operation.now
    }),
    ...doneForProjectStatements(database, { kind: 'payout.to_confirm', projectId }, at)
  ])
  return { status: 'done', id: open.id }
}

/**
 * 执行：全体股东都确认之后，把钱付出去、记台账。
 *
 * 分红：每个股东一笔，台账上记「分红」。
 * 清算：先补欠款（和每一期结算补欠款是同一段），再还本金、分给股东；最后把项目推进到「结束」。
 * 这些写在同一批里：要么都成，要么都不成，不会出现「钱分了、项目还开着」。
 */
export async function executeResolution(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  operation: Operation
): Promise<ResolutionWriteResult> {
  const open = await findOpenResolution(database, projectId)
  if (open === null) {
    return { status: 'not_found' }
  }
  const lines = (await listResolutionLines(database, projectId)).filter(
    (line) => line.resolution_id === open.id
  )
  if (lines.some((line) => line.status === 'pending')) {
    return { status: 'not_all_confirmed' }
  }

  const position = await positionOf(database, projectId)
  const arrearsCents = open.amount_cents - lines.reduce((sum, line) => sum + line.amount_cents, 0)
  // 清算的数是照提出那一刻的账算的。之后有人放弃了欠款，账就变了：照旧数分会剩下钱没有去处。
  if (
    open.kind === 'liquidation' &&
    (position.balanceCents !== open.amount_cents ||
      Math.min(position.balanceCents, position.owedCents) !== arrearsCents)
  ) {
    return { status: 'stale' }
  }

  const provider = getPaymentProvider()
  const at = operation.now.toISOString()
  const label = KIND_LABELS[open.kind]
  const statements: D1PreparedStatement[] = []

  if (open.kind === 'liquidation') {
    statements.push(
      ...(await debtRepayStatements(database, {
        projectId,
        debts: position.debts,
        budgetCents: arrearsCents,
        accountRef: `resolution:${open.id}`,
        periodId: null,
        summaryOf: (debt) =>
          `清算时补付 ${debt.subject_name}（${debt.role_name}）第 ${debt.period_sequence} 期的欠款`,
        accountId: actor.accountId,
        at
      }))
    )
  }

  for (const line of lines) {
    // 分到 0 的那一行没有钱要付：它留着「已确认」，不标成已付。
    if (line.amount_cents === 0) {
      continue
    }
    const receipt = await provider.collect({
      contributionId: line.id,
      accountExternalId: `resolution:${open.id}`,
      payerSubjectId: line.subject_id,
      payerName: line.subject_name,
      amountCents: line.amount_cents
    })
    statements.push(
      payLineStatement(database, { lineId: line.id, externalId: receipt.externalId, at }),
      insertEntryStatement(database, {
        id: newId(),
        projectId,
        direction: 'out',
        kind: 'payout',
        nature: line.claim === 'principal' ? 'principal' : 'dividend',
        amountCents: line.amount_cents,
        summary:
          line.claim === 'principal'
            ? `清算时归还 ${line.subject_name}（${line.role_name}）的借款本金`
            : `${label}付给 ${line.subject_name}（${line.role_name}，持 ${line.units} 股）`,
        periodId: null,
        subjectId: line.subject_id,
        externalId: receipt.externalId,
        occurredAt: at,
        accountId: actor.accountId
      })
    )
  }

  statements.push(
    closeResolutionStatement(database, { resolutionId: open.id, status: 'done', reason: '', at }),
    projectEventStatement(database, {
      id: newId(),
      projectId,
      kind: `resolution.${open.kind}.done`,
      actorSubjectId: actor.acting.id,
      summary: `${label}完成`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.resolution.execute',
      targetType: 'project',
      targetId: projectId,
      detail: { resolutionId: open.id, kind: open.kind, amountCents: open.amount_cents },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  )
  if (open.kind === 'liquidation') {
    statements.push(
      projectAdvanceStatement(database, projectId, 'operating', 'closed', at),
      projectEventStatement(database, {
        id: newId(),
        projectId,
        kind: 'project.advanced',
        actorSubjectId: actor.acting.id,
        summary: '清算完成，项目进入“结束”',
        at
      })
    )
  }
  await database.batch(statements)
  return { status: 'done', id: open.id }
}
