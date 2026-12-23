/**
 * 项目功能的数据库访问。四张表的 SQL 在这里：
 * projects、project_members、project_invites、project_events。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；阶段能不能走（见 src/domain/lifecycle）。
 *
 * 模板版本、主体两类表归别的功能读写；这里只在查询里顺带读它们的名称，不写。
 */

/** 项目的一行。 */
export type ProjectRow = {
  id: string
  code: string
  name: string
  summary: string
  background: string
  /** 依据哪一版模板。为空表示这个项目是从零建的，不依据任何 SBU（出处，不是引用）。 */
  template_version_id: string | null
  initiator_subject_id: string
  stage: string
  visibility: string
  terminated_reason: string | null
  /** 是不是演示项目（docs/PRE-SETTING.md 第 1.6 节）。数据库里是 0 或 1。 */
  is_demo: number
  created_at: string
  published_at: string | null
  updated_at: string
}

/**
 * 项目连带它引用的模板和发起方的名称。项目页和项目卡片用它。
 *
 * 模板那几列可以为空：项目可以不依据任何 SBU 就存在（docs/PRE-SETTING.md 第 1.2、1.7 节）。
 * 建项目时先建一个空项目，进去之后再决定是套用已有 SBU 还是自己从零搭。
 */
export type ProjectWithContextRow = ProjectRow & {
  initiator_name: string
  sbu_id: string | null
  sbu_name: string | null
  bu_name: string | null
  sector_name: string | null
  sector_slug: string | null
  template_version: number | null
  settlement_mode: string | null
}

/** 一个成员。 */
export type MemberRow = {
  id: string
  project_id: string
  subject_id: string
  role: string
  note: string
  joined_at: string
  subject_name: string
  subject_kind: string
  subject_level: string
}

/** 一个邀请链接。 */
export type InviteRow = {
  id: string
  project_id: string
  code: string
  note: string
  max_uses: number | null
  used_count: number
  expires_at: string | null
  revoked_at: string | null
  created_at: string
  /**
   * 这封邀请冲着哪个角色去的。没有角色意向时为空。
   *
   * 它只是**意图**，不是指派：对方接受邀请只是成为成员，
   * 还要发起方再点一下「确认指派」才算数（R13）。
   * 否则链接一转发，谁点谁就成房东了。
   */
  role_id: string | null
  /** 那个角色叫什么。连出来方便页面直接显示，没有角色意向时为空。 */
  role_name: string | null
}

/** 项目里的一条动态。 */
export type EventRow = {
  id: string
  project_id: string
  kind: string
  actor_subject_id: string | null
  summary: string
  occurred_at: string
  actor_name: string | null
}

const PROJECT_COLUMNS = `p.id AS id, p.code AS code, p.name AS name, p.summary AS summary,
              p.background AS background, p.template_version_id AS template_version_id,
              p.initiator_subject_id AS initiator_subject_id, p.stage AS stage,
              p.visibility AS visibility, p.terminated_reason AS terminated_reason,
              p.is_demo AS is_demo,
              p.created_at AS created_at, p.published_at AS published_at, p.updated_at AS updated_at`

const CONTEXT_COLUMNS = `${PROJECT_COLUMNS},
              i.name AS initiator_name,
              s.id AS sbu_id, s.name AS sbu_name, b.name AS bu_name,
              c.name AS sector_name, c.slug AS sector_slug,
              t.version AS template_version, t.settlement_mode AS settlement_mode`

// 模板那一串用 LEFT JOIN：没套用 SBU 的项目也要查得出来，只是模板几列为空。
const CONTEXT_FROM = `FROM projects AS p
         JOIN subjects AS i ON i.id = p.initiator_subject_id
         LEFT JOIN template_versions AS t ON t.id = p.template_version_id
         LEFT JOIN sbus AS s ON s.id = t.sbu_id
         LEFT JOIN business_units AS b ON b.id = s.bu_id
         LEFT JOIN sectors AS c ON c.id = b.sector_id`

// ---------------------------------------------------------------- 读

/** 按编号找一个项目，连带模板和发起方。 */
export async function findProject(
  database: D1Database,
  projectId: string
): Promise<ProjectWithContextRow | null> {
  return await database
    .prepare(`SELECT ${CONTEXT_COLUMNS} ${CONTEXT_FROM} WHERE p.id = ?`)
    .bind(projectId)
    .first<ProjectWithContextRow>()
}

/** 首页项目流：公开的、已发布的、没终止的项目，新发布的在前。 */
export async function listPublicProjects(
  database: D1Database,
  limit: number
): Promise<ProjectWithContextRow[]> {
  const result = await database
    .prepare(
      `SELECT ${CONTEXT_COLUMNS} ${CONTEXT_FROM}
        WHERE p.visibility = 'public' AND p.stage NOT IN ('draft', 'terminated')
        ORDER BY p.published_at DESC
        LIMIT ?`
    )
    .bind(limit)
    .all<ProjectWithContextRow>()
  return result.results
}

/** 一个店型下已经公开的项目。生意库的店型页用它。 */
export async function listProjectsOfSbu(
  database: D1Database,
  sbuId: string,
  limit: number
): Promise<ProjectWithContextRow[]> {
  const result = await database
    .prepare(
      `SELECT ${CONTEXT_COLUMNS} ${CONTEXT_FROM}
        WHERE s.id = ? AND p.visibility = 'public' AND p.stage NOT IN ('draft', 'terminated')
        ORDER BY p.published_at DESC
        LIMIT ?`
    )
    .bind(sbuId, limit)
    .all<ProjectWithContextRow>()
  return result.results
}

/**
 * 一个人看得到的项目：他名下任一身份参与的全部项目，连同他在各自里面的身份。
 * 个人看板用它。草稿也在内——发起方看得到自己的草稿。
 */
export async function listProjectsOfSubjects(
  database: D1Database,
  subjectIds: string[],
  limit: number
): Promise<(ProjectWithContextRow & { my_role: string; my_subject_id: string })[]> {
  if (subjectIds.length === 0) {
    return []
  }
  const holes = subjectIds.map(() => '?').join(', ')
  const result = await database
    .prepare(
      `SELECT ${CONTEXT_COLUMNS}, m.role AS my_role, m.subject_id AS my_subject_id
         ${CONTEXT_FROM}
         JOIN project_members AS m ON m.project_id = p.id
        WHERE m.subject_id IN (${holes})
        ORDER BY p.updated_at DESC
        LIMIT ?`
    )
    .bind(...subjectIds, limit)
    .all<ProjectWithContextRow & { my_role: string; my_subject_id: string }>()
  return result.results
}

/** 一个项目的成员，按身份和加入时间排。 */
export async function listMembers(database: D1Database, projectId: string): Promise<MemberRow[]> {
  const result = await database
    .prepare(
      `SELECT m.id AS id, m.project_id AS project_id, m.subject_id AS subject_id, m.role AS role,
              m.note AS note, m.joined_at AS joined_at,
              s.name AS subject_name, s.kind AS subject_kind, s.level AS subject_level
         FROM project_members AS m
         JOIN subjects AS s ON s.id = m.subject_id
        WHERE m.project_id = ?
        ORDER BY CASE m.role
                   WHEN 'initiator' THEN 0
                   WHEN 'member' THEN 1
                   WHEN 'applicant' THEN 2
                   ELSE 3
                 END,
                 m.joined_at`
    )
    .bind(projectId)
    .all<MemberRow>()
  return result.results
}

/**
 * 这几个主体里，有谁在这个项目里、是什么身份。
 * 一个账户可以代表多个主体，所以要一次查完，取其中最靠里的那一个身份。
 */
export async function findMembership(
  database: D1Database,
  projectId: string,
  subjectIds: string[]
): Promise<{ subject_id: string; role: string }[]> {
  if (subjectIds.length === 0) {
    return []
  }
  const holes = subjectIds.map(() => '?').join(', ')
  const result = await database
    .prepare(
      `SELECT subject_id, role FROM project_members
        WHERE project_id = ? AND subject_id IN (${holes})`
    )
    .bind(projectId, ...subjectIds)
    .all<{ subject_id: string; role: string }>()
  return result.results
}

/**
 * 邀请的那几列，连上角色意向的名字。
 * 角色是可空的，所以用 LEFT JOIN：没有角色意向的邀请照样查得出来。
 */
const INVITE_COLUMNS = `i.id AS id, i.project_id AS project_id, i.code AS code, i.note AS note,
         i.max_uses AS max_uses, i.used_count AS used_count, i.expires_at AS expires_at,
         i.revoked_at AS revoked_at, i.created_at AS created_at,
         i.role_id AS role_id, r.name AS role_name
    FROM project_invites AS i
    LEFT JOIN project_roles AS r ON r.id = i.role_id`

/** 一个项目的邀请链接，新的在前。 */
export async function listInvites(database: D1Database, projectId: string): Promise<InviteRow[]> {
  const result = await database
    .prepare(`SELECT ${INVITE_COLUMNS} WHERE i.project_id = ? ORDER BY i.created_at DESC`)
    .bind(projectId)
    .all<InviteRow>()
  return result.results
}

/** 按邀请码找一个邀请。 */
export async function findInvite(
  database: D1Database,
  projectId: string,
  code: string
): Promise<InviteRow | null> {
  return await database
    .prepare(`SELECT ${INVITE_COLUMNS} WHERE i.project_id = ? AND i.code = ?`)
    .bind(projectId, code)
    .first<InviteRow>()
}

/** 一个项目的动态，新的在前。 */
export async function listEvents(
  database: D1Database,
  projectId: string,
  limit: number
): Promise<EventRow[]> {
  const result = await database
    .prepare(
      `SELECT e.id AS id, e.project_id AS project_id, e.kind AS kind,
              e.actor_subject_id AS actor_subject_id, e.summary AS summary,
              e.occurred_at AS occurred_at, s.name AS actor_name
         FROM project_events AS e
         LEFT JOIN subjects AS s ON s.id = e.actor_subject_id
        WHERE e.project_id = ?
        ORDER BY e.occurred_at DESC, e.rowid DESC
        LIMIT ?`
    )
    .bind(projectId, limit)
    .all<EventRow>()
  return result.results
}

/** 各阶段各有多少个公开项目。首页的筛选用它。 */
export async function countPublicByStage(database: D1Database): Promise<Record<string, number>> {
  const result = await database
    .prepare(
      `SELECT stage, COUNT(*) AS total FROM projects
        WHERE visibility = 'public' AND stage NOT IN ('draft', 'terminated')
        GROUP BY stage`
    )
    .all<{ stage: string; total: number }>()
  const counts: Record<string, number> = {}
  for (const row of result.results) {
    counts[row.stage] = row.total
  }
  return counts
}

// ---------------------------------------------------------------- 写

/** 新建一个项目。模板版本必须存在，而且不能是草稿（数据库的触发器也拦着）。 */
export function insertProjectStatement(
  database: D1Database,
  project: {
    id: string
    code: string
    name: string
    summary: string
    background: string
    /** 为空表示建一个空项目：套不套 SBU 进去之后再说。 */
    templateVersionId: string | null
    initiatorSubjectId: string
    createdByAccountId: string
    at: string
  }
): D1PreparedStatement {
  // 条件写在 SQL 里：给了模板就必须是已发布的那一版，没给就直接建。
  // 先查后写会有两个请求同时过关的缝，所以这里不先查。
  //
  // 最后一列是演示标记：发起方是演示主体，项目就是演示项目（migrations/0020_demo.sql）。
  // 数据库的触发器会核对它，所以这里漏算的话插入会被拒绝，不会悄悄建出一个没标记的演示项目。
  return database
    .prepare(
      `INSERT INTO projects
         (id, code, name, summary, background, template_version_id, initiator_subject_id,
          stage, visibility, created_by_account_id, created_at, updated_at, is_demo)
       SELECT ?, ?, ?, ?, ?, ?, ?, 'draft', 'invite_only', ?, ?, ?,
              COALESCE((SELECT is_demo FROM subjects WHERE id = ?), 0)
        WHERE ? IS NULL
           OR EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status <> 'draft')`
    )
    .bind(
      project.id,
      project.code,
      project.name,
      project.summary,
      project.background,
      project.templateVersionId,
      project.initiatorSubjectId,
      project.createdByAccountId,
      project.at,
      project.at,
      project.initiatorSubjectId,
      project.templateVersionId,
      project.templateVersionId
    )
}

/** 记一个人在项目里的身份。同一个主体在同一个项目里只有一行。 */
export function insertMemberStatement(
  database: D1Database,
  member: { id: string; projectId: string; subjectId: string; role: string; note: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_members (id, project_id, subject_id, role, note, joined_at)
       SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ?)
       ON CONFLICT (project_id, subject_id) DO NOTHING`
    )
    .bind(
      member.id,
      member.projectId,
      member.subjectId,
      member.role,
      member.note,
      member.at,
      member.projectId
    )
}

/**
 * 把一个人的身份改成另一种，例如申请通过（applicant → member）。
 * 只有当他现在正是 fromRole 时才改得动：同时来的两个审批不会都生效。
 */
export function updateMemberRoleStatement(
  database: D1Database,
  projectId: string,
  subjectId: string,
  fromRole: string,
  toRole: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_members SET role = ?
        WHERE project_id = ? AND subject_id = ? AND role = ?`
    )
    .bind(toRole, projectId, subjectId, fromRole)
}

/** 把一个人移出项目。发起方移不掉：数据库里一个项目必须有一个发起方。 */
export function removeMemberStatement(
  database: D1Database,
  projectId: string,
  subjectId: string
): D1PreparedStatement {
  return database
    .prepare(`DELETE FROM project_members WHERE project_id = ? AND subject_id = ? AND role <> 'initiator'`)
    .bind(projectId, subjectId)
}

/**
 * 发布项目：草稿 → 组局，并定下公开范围。
 * 条件写在语句里：它现在还是草稿。同时来的两次发布只有一次生效。
 */
export function publishStatement(
  database: D1Database,
  projectId: string,
  visibility: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE projects SET stage = 'forming', visibility = ?, published_at = ?, updated_at = ?
        WHERE id = ? AND stage = 'draft'`
    )
    .bind(visibility, at, at, projectId)
}

/**
 * 记下这个项目是照哪一版模型套用的，连同那一版的结算方式（按月反复结算，还是一次性结清）。
 *
 * 这是「出处」不是「依赖」：记下之后两边各走各的。
 * 条件写在语句里：项目没有终止，而且那一版是已发布的——草稿随时会变，不能作为依据
 * （数据库的触发器也拦着，见 migrations/0021_template_model.sql）。
 */
export function setTemplateStatement(
  database: D1Database,
  projectId: string,
  templateVersionId: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE projects
          SET template_version_id = ?,
              settlement_mode = (SELECT settlement_mode FROM template_versions WHERE id = ?),
              updated_at = ?
        WHERE id = ? AND stage <> 'terminated'
          AND EXISTS (SELECT 1 FROM template_versions WHERE id = ? AND status = 'published')`
    )
    .bind(templateVersionId, templateVersionId, at, projectId, templateVersionId)
}

/** 一个项目现在的实际情况：进入下一阶段的条件按它判（src/domain/lifecycle/gates.ts）。 */
export type StageFactsRow = {
  proposals: number
  members: number
  confirmed: number
  capital_roles: number
  vacant_roles: number
  vacant_non_capital_roles: number
  open_offers: number
  participations: number
  unsigned_participations: number
  accounts: number
  contributions: number
  unverified_contributions: number
  settled_periods: number
  unsettled_periods: number
  open_debts: number
  balance_cents: number
}

/**
 * 数出一个项目现在的实际情况。
 *
 * 这一条读了方案、参与、募资、合约、到位、结算（含欠款和台账余额）六处的表，只读、只数数：
 * 推进阶段是项目自己的事，但「能不能推进」取决于这六处各自办到了哪一步。
 * 放在一条语句里，是为了让推进时看到的是同一个时刻的情况。
 *
 * 「确认了」的口径：对**当前这一版**方案，「认可事」「认可利」两项都做了。
 * 「签了」的口径：这一行参与有一份**依据当前方案**的已签合约——依据旧版签的不算。
 */
export async function findStageFacts(database: D1Database, projectId: string): Promise<StageFactsRow> {
  const row = await database
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM proposal_versions
           WHERE project_id = ? AND status = 'published') AS proposals,
         (SELECT COUNT(*) FROM project_members
           WHERE project_id = ? AND role IN ('initiator', 'member')) AS members,
         (SELECT COUNT(*) FROM project_members AS m
           WHERE m.project_id = ? AND m.role IN ('initiator', 'member')
             AND (SELECT COUNT(DISTINCT c.kind) FROM proposal_confirmations AS c
                    JOIN proposal_versions AS v ON v.id = c.version_id
                   WHERE v.project_id = m.project_id AND v.status = 'published'
                     AND c.subject_id = m.subject_id) >= 2) AS confirmed,
         (SELECT COUNT(*) FROM project_roles
           WHERE project_id = ? AND category = 'capital') AS capital_roles,
         (SELECT COUNT(*) FROM project_roles AS r
           WHERE r.project_id = ?
             AND NOT EXISTS (SELECT 1 FROM project_participations AS x WHERE x.role_id = r.id)) AS vacant_roles,
         (SELECT COUNT(*) FROM project_roles AS r
           WHERE r.project_id = ? AND r.category <> 'capital'
             AND NOT EXISTS (SELECT 1 FROM project_participations AS x WHERE x.role_id = r.id))
           AS vacant_non_capital_roles,
         (SELECT COUNT(*) FROM funding_offers
           WHERE project_id = ? AND status = 'open') AS open_offers,
         (SELECT COUNT(*) FROM project_participations WHERE project_id = ?) AS participations,
         (SELECT COUNT(*) FROM project_participations AS x
           WHERE x.project_id = ?
             AND NOT EXISTS (SELECT 1 FROM contracts AS c
                               JOIN proposal_versions AS v ON v.id = c.version_id
                              WHERE c.participation_id = x.id AND c.status = 'signed'
                                AND v.status = 'published')) AS unsigned_participations,
         (SELECT COUNT(*) FROM project_accounts WHERE project_id = ?) AS accounts,
         (SELECT COUNT(*) FROM contributions WHERE project_id = ?) AS contributions,
         (SELECT COUNT(*) FROM contributions
           WHERE project_id = ? AND status <> 'verified') AS unverified_contributions,
         (SELECT COUNT(*) FROM settlement_periods
           WHERE project_id = ? AND status = 'settled') AS settled_periods,
         (SELECT COUNT(*) FROM settlement_periods
           WHERE project_id = ? AND status <> 'settled') AS unsettled_periods,
         (SELECT COUNT(*) FROM payout_debts
           WHERE project_id = ? AND status = 'open') AS open_debts,
         (SELECT COALESCE(SUM(CASE direction WHEN 'in' THEN amount_cents ELSE -amount_cents END), 0)
            FROM ledger_entries WHERE project_id = ?) AS balance_cents`
    )
    .bind(...Array.from({ length: 16 }, () => projectId))
    .first<StageFactsRow>()
  // 每一列都是一个计数的子查询，所以这条语句恒有一行；项目不存在时各项都是 0。
  // row 不会是 null，不写兜底分支（DR-017）。
  return row as StageFactsRow
}

/** 推进到下一阶段。条件写在语句里：它现在正在 fromStage 上。 */
export function advanceStatement(
  database: D1Database,
  projectId: string,
  fromStage: string,
  toStage: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(`UPDATE projects SET stage = ?, updated_at = ? WHERE id = ? AND stage = ?`)
    .bind(toStage, at, projectId, fromStage)
}

/** 终止项目。已经结束或已经终止的改不动。 */
export function terminateStatement(
  database: D1Database,
  projectId: string,
  reason: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE projects SET stage = 'terminated', terminated_reason = ?, updated_at = ?
        WHERE id = ? AND stage NOT IN ('closed', 'terminated')`
    )
    .bind(reason, at, projectId)
}

/** 发出一个邀请链接。 */
export function insertInviteStatement(
  database: D1Database,
  invite: {
    id: string
    projectId: string
    code: string
    note: string
    maxUses: number | null
    expiresAt: string | null
    /** 这封邀请冲着哪个角色去的。没有角色意向时传 null。 */
    roleId: string | null
    createdByAccountId: string
    at: string
  }
): D1PreparedStatement {
  // 角色意向必须是这个项目自己的角色。条件写在 SQL 里而不是先查后写：
  // 同时来的两个请求不会一个删角色、一个发邀请，留下一封指向别处的邀请。
  // 触发器也拦这一条，但在这里挡住的话，返回的是「没写进去」而不是一句数据库报错。
  return database
    .prepare(
      `INSERT INTO project_invites
         (id, project_id, code, note, max_uses, expires_at, role_id, created_by_account_id, created_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE ? IS NULL
           OR EXISTS (SELECT 1 FROM project_roles WHERE id = ? AND project_id = ?)`
    )
    .bind(
      invite.id,
      invite.projectId,
      invite.code,
      invite.note,
      invite.maxUses,
      invite.expiresAt,
      invite.roleId,
      invite.createdByAccountId,
      invite.at,
      invite.roleId,
      invite.roleId,
      invite.projectId
    )
}

/**
 * 用掉一次邀请。三个条件写在同一条语句里，所以同时来的请求不会把次数用超：
 * 没有作废；没有过期；次数还没用完。
 */
export function consumeInviteStatement(
  database: D1Database,
  inviteId: string,
  nowIso: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_invites SET used_count = used_count + 1
        WHERE id = ?
          AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > ?)
          AND (max_uses IS NULL OR used_count < max_uses)`
    )
    .bind(inviteId, nowIso)
}

/** 作废一个邀请链接。 */
export function revokeInviteStatement(
  database: D1Database,
  projectId: string,
  inviteId: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE project_invites SET revoked_at = ?
        WHERE id = ? AND project_id = ? AND revoked_at IS NULL`
    )
    .bind(at, inviteId, projectId)
}

/** 往项目动态里追加一条。 */
export function insertEventStatement(
  database: D1Database,
  event: {
    id: string
    projectId: string
    kind: string
    actorSubjectId: string | null
    summary: string
    at: string
  }
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO project_events (id, project_id, kind, actor_subject_id, summary, occurred_at)
       SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ?)`
    )
    .bind(
      event.id,
      event.projectId,
      event.kind,
      event.actorSubjectId,
      event.summary,
      event.at,
      event.projectId
    )
}

/** 这个项目代号有没有被占用。 */
export async function codeExists(database: D1Database, code: string): Promise<boolean> {
  const row = await database.prepare(`SELECT 1 AS hit FROM projects WHERE code = ?`).bind(code).first()
  return row !== null
}
