/**
 * 参与的数据库访问：project_participations 一张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；算账本身（见 src/domain/terms）。
 *
 * 角色那张表归 model 功能读写，这里只在查询里顺带读它的名称和条款，不写。
 */
import { newId } from '../../platform/crypto'

/** 一条参与：某个主体在某个角色上承担多少份。 */
export type ParticipationRow = {
  id: string
  project_id: string
  role_id: string
  subject_id: string
  units: number
  note: string
  created_at: string
  /** 下面几项从角色表和主体表连出来，方便页面直接显示。 */
  role_name: string
  role_stage: string
  subject_name: string
  subject_kind: string
}

const SELECT_COLUMNS = `p.id AS id, p.project_id AS project_id, p.role_id AS role_id,
              p.subject_id AS subject_id, p.units AS units, p.note AS note,
              p.created_at AS created_at,
              r.name AS role_name, r.stage AS role_stage,
              s.name AS subject_name, s.kind AS subject_kind`

const SELECT_FROM = `FROM project_participations AS p
         JOIN project_roles AS r ON r.id = p.role_id
         JOIN subjects AS s ON s.id = p.subject_id`

/**
 * 一个项目里的全部参与。
 * 排序跟角色表一致：成本段在前、分配段在后，段内按分配顺序。
 */
export async function listParticipations(
  database: D1Database,
  projectId: string
): Promise<ParticipationRow[]> {
  const result = await database
    .prepare(
      `SELECT ${SELECT_COLUMNS} ${SELECT_FROM}
        WHERE p.project_id = ?
        ORDER BY CASE r.stage WHEN 'cost' THEN 0 ELSE 1 END, r.priority, r.position, p.created_at`
    )
    .bind(projectId)
    .all<ParticipationRow>()
  return result.results
}

/** 一个主体在哪些项目里承担了角色。个人主页「我的权益」要用。 */
export async function listParticipationsOfSubject(
  database: D1Database,
  subjectIds: readonly string[]
): Promise<ParticipationRow[]> {
  if (subjectIds.length === 0) {
    return []
  }
  const placeholders = subjectIds.map(() => '?').join(', ')
  const result = await database
    .prepare(
      `SELECT ${SELECT_COLUMNS} ${SELECT_FROM}
        WHERE p.subject_id IN (${placeholders})
        ORDER BY p.created_at DESC`
    )
    .bind(...subjectIds)
    .all<ParticipationRow>()
  return result.results
}

/** 新增一条参与要填的东西。 */
export type ParticipationInput = {
  roleId: string
  subjectId: string
  units: number
  note: string
  accountId: string
  at: string
}

/**
 * 记下「谁承担了这个角色」。
 *
 * 条件写在 SQL 里而不是先查后写：同时来的两个请求不会都成功。
 * 这里要同时满足三件事——项目还在、没终止、而且这个角色确实属于这个项目。
 * 最后一条还有触发器兜着，但在 SQL 里挡住的话，返回的是「没找到」而不是一句数据库报错。
 */
export function insertParticipationStatement(
  database: D1Database,
  projectId: string,
  input: ParticipationInput
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_participations
         (id, project_id, role_id, subject_id, units, note, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
          AND EXISTS (SELECT 1 FROM project_roles WHERE id = ? AND project_id = ?)
          AND EXISTS (SELECT 1 FROM subjects WHERE id = ?)`
    )
    .bind(
      newId(),
      projectId,
      input.roleId,
      input.subjectId,
      input.units,
      input.note,
      input.at,
      input.accountId,
      projectId,
      input.roleId,
      projectId,
      input.subjectId
    )
}

/** 改一条参与承担的份数。 */
export function updateParticipationUnitsStatement(
  database: D1Database,
  projectId: string,
  participationId: string,
  units: number
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_participations SET units = ?
        WHERE id = ? AND project_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(units, participationId, projectId, projectId)
}

/** 把一个人从一个角色上去掉。 */
export function deleteParticipationStatement(
  database: D1Database,
  projectId: string,
  participationId: string
): D1PreparedStatement {
  return database
    .prepare(
      `DELETE FROM project_participations
        WHERE id = ? AND project_id = ?
          AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')`
    )
    .bind(participationId, projectId, projectId)
}
