/**
 * 参与的业务流程：谁承担了哪个角色，以及由此算出的参与账。
 *
 * 负责：记下和改动参与；把参与账整理成页面要的内容。
 * 不负责：角色条款本身（那是 model 功能的事）；算账（见 src/domain/terms）；SQL（见 repo.ts）。
 *
 * 这一块要守住的两条：
 *
 *   R2  同一个角色里按份数线性换算。两方各担一半就是 1 和 1，
 *       按出资额分就填出资额。单位条件完全一样，不因为谁出得多就另给条件。
 *
 *   R3  一个主体兼几个角色，就是几条参与，各自分开算、分开签约、
 *       分账单上分行显示。房东同时当投资人是允许的，但**不能合并成一行**——
 *       合并了就看不出他哪部分钱是租金、哪部分是投资回报，签约时也说不清签的是哪一份。
 */
import { auditStatement } from '../../platform/repo'
import type { Operation } from '../../platform/operation'
import type { Viewer } from '../../platform/viewer'
import { getModel } from '../model'
import type { ModelView } from '../model'
import { projectEventStatement } from '../projects'
import { newId } from '../../platform/crypto'
import {
  deleteParticipationStatement,
  insertParticipationStatement,
  listParticipations,
  updateParticipationUnitsStatement
} from './repo'
import type { ParticipationRow, RoleStageValue, SubjectKindValue } from './repo'

/**
 * 第一条语句有没有真的改到行。
 *
 * 每处都写 `results[0]?.meta.changes ?? 0` 的话，那个 `?? 0` 走不到——
 * batch 返回的结果条数和送进去的语句条数一样多——重复三遍就是三段死代码（DR-017）。
 */
function changed(results: D1Result[]): boolean {
  const first = results[0]
  return first !== undefined && first.meta.changes > 0
}

/** 一次写入的结果。 */
export type RolesWriteResult = { status: 'done' } | { status: 'not_found' } | { status: 'duplicate' }

/** 页面上的一条参与。 */
export type ParticipationView = {
  id: string
  roleId: string
  roleName: string
  stage: RoleStageValue
  subjectId: string
  subjectName: string
  subjectKind: SubjectKindValue
  units: number
  /** 这一行参与认购了多少钱。不是认购来的（发起方直接指派的）是 0。 */
  pledgedCents: number
  note: string
  createdAt: string
}

/** 把数据库的一行整理成页面要的形状。页面只认这一份，不认数据库的行（依赖规则 5）。 */
function toView(row: ParticipationRow): ParticipationView {
  return {
    id: row.id,
    roleId: row.role_id,
    roleName: row.role_name,
    stage: row.role_stage,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    subjectKind: row.subject_kind,
    units: row.units,
    pledgedCents: row.pledged_cents,
    note: row.note,
    createdAt: row.created_at
  }
}

/** 一个项目里的全部参与，交给 domain/terms 去算账，也交给页面去显示。 */
export async function getParticipations(
  database: D1Database,
  projectId: string
): Promise<ParticipationView[]> {
  const rows = await listParticipations(database, projectId)
  return rows.map(toView)
}

/**
 * 把参与接上经营账，算出完整的两本账。
 *
 * **依赖方向是单向的：这里调 model，model 不回头调这里。**
 * R4 说的就是这个顺序——先算经营账，再算参与账，参与账引用一份确定的经营账。
 * 一旦反过来（model 去读参与），「各方」这一页要读条款时就会绕成一个环。
 */
export async function getModelWithParticipations(
  database: D1Database,
  projectId: string
): Promise<{ model: ModelView; participations: ParticipationView[] }> {
  const participations = await getParticipations(database, projectId)
  const model = await getModel(database, projectId, {
    // 一个主体兼几个角色就有几条，各自分开算（R3）；
    // 同一个角色由几方分担时按份数线性换算（R2）。
    participations: participations.map((item) => ({
      roleId: item.roleId,
      subjectId: item.subjectId,
      subjectName: item.subjectName,
      units: item.units,
      // 借款的角色，试算拿认购的金额当本金；结算时用实际到位的钱。
      pledgedCents: item.pledgedCents
    }))
  })
  return { model, participations }
}

/**
 * 记下「谁承担了这个角色」。
 *
 * 同一个主体在同一个角色上只占一行（数据库的唯一约束钉着）。
 * 撞上了就返回 duplicate，让页面说一句「他已经在这个角色上了，要改份数就改那一行」，
 * 而不是悄悄多出一行、或者把原来那行覆盖掉。
 *
 * 但**换一个角色就是另一回事**：房东再承担投资人，这里会多出第二条，两条各自算（R3）。
 */
export async function addParticipation(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: {
    roleId: string
    subjectId: string
    subjectName: string
    roleName: string
    units: number
    note: string
  },
  operation: Operation
): Promise<RolesWriteResult> {
  const at = operation.now.toISOString()
  let results: D1Result[]
  try {
    results = await database.batch([
      insertParticipationStatement(database, projectId, {
        roleId: input.roleId,
        subjectId: input.subjectId,
        units: input.units,
        note: input.note,
        accountId: actor.accountId,
        at
      }),
      projectEventStatement(database, {
        id: newId(),
        projectId,
        kind: 'project.participation.added',
        actorSubjectId: actor.acting.id,
        summary: `${input.subjectName} 承担「${input.roleName}」${input.units} 份`,
        at
      }),
      auditStatement(database, {
        accountId: actor.accountId,
        subjectId: actor.acting.id,
        action: 'project.participation.add',
        targetType: 'project',
        targetId: projectId,
        detail: { roleId: input.roleId, subjectId: input.subjectId, units: input.units },
        requestId: operation.requestId,
        occurredAt: operation.now
      })
    ])
  } catch (error) {
    // 唯一约束是「同一个人不能在同一个角色上占两行」。
    // 认出这一种，换成一句能看懂的话；其余的错照常往上抛，不吞。
    if (isUniqueViolation(error)) {
      return { status: 'duplicate' }
    }
    throw error
  }
  return changed(results) ? { status: 'done' } : { status: 'not_found' }
}

/** 名称或唯一键重复时，数据库会报这个错。认出来换成一句能看懂的话。 */
function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message)
}

/** 改一条参与承担的份数。 */
export async function setParticipationUnits(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  participationId: string,
  units: number,
  operation: Operation
): Promise<RolesWriteResult> {
  const results = await database.batch([
    updateParticipationUnitsStatement(database, projectId, participationId, units),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.participation.set_units',
      targetType: 'project',
      targetId: projectId,
      detail: { participationId, units },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done' } : { status: 'not_found' }
}

/** 把一个人从一个角色上去掉。角色本身还在，只是暂时没人承担。 */
export async function removeParticipation(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  participationId: string,
  operation: Operation
): Promise<RolesWriteResult> {
  const results = await database.batch([
    deleteParticipationStatement(database, projectId, participationId),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.participation.remove',
      targetType: 'project',
      targetId: projectId,
      detail: { participationId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done' } : { status: 'not_found' }
}
