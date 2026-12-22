/**
 * 参与的数据库访问：project_participations 一张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；算账本身（见 src/domain/terms）。
 *
 * 角色那张表归 model 功能读写，这里只在查询里顺带读它的名称和条款，不写。
 * 认购那张表归 funding 功能读写，这里只顺带读「这一行参与认购了多少钱」，不写。
 */
import { newId } from '../../platform/crypto'

/**
 * 这两个联合类型和建表时的 CHECK 约束是同一套词
 * （project_roles.stage 见迁移 0009，subjects.kind 见迁移 0002）。
 *
 * 写成联合类型而不是 string，是为了不在上层再写一遍「万一不是这几个词怎么办」的兜底。
 * 那种兜底永远走不到——数据库先一步就拒了（DR-017）。
 */
export type RoleStageValue = 'cost' | 'distribution'
export type SubjectKindValue = 'person' | 'company'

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
  role_stage: RoleStageValue
  subject_name: string
  subject_kind: SubjectKindValue
  /** 这一行参与认购了多少钱（一行参与最多一笔认购）。不是认购来的是 0。 */
  pledged_cents: number
}

const SELECT_COLUMNS = `p.id AS id, p.project_id AS project_id, p.role_id AS role_id,
              p.subject_id AS subject_id, p.units AS units, p.note AS note,
              p.created_at AS created_at,
              r.name AS role_name, r.stage AS role_stage,
              s.name AS subject_name, s.kind AS subject_kind,
              COALESCE(f.amount_cents, 0) AS pledged_cents`

const SELECT_FROM = `FROM project_participations AS p
         JOIN project_roles AS r ON r.id = p.role_id
         JOIN subjects AS s ON s.id = p.subject_id
         LEFT JOIN funding_subscriptions AS f ON f.participation_id = p.id`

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
