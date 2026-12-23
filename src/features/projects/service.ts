/**
 * 项目功能的业务流程。
 *
 * 负责：建项目、发布、邀请、申请、审批、推进、终止；认出访问者在项目里是什么身份；
 *       把项目页、项目卡片、个人看板需要的内容整理好。
 * 不负责：阶段能不能走、这个身份能做什么（纯规则，见 src/domain/lifecycle）；
 *         数据库语句本身（见 repo.ts）。
 *
 * 每个写入动作都遵循同一条路子：先按条件生成语句 → 和操作记录、项目动态放在同一批里提交 →
 * 看写入有没有生效 → 据此返回结果。条件写在 SQL 里而不是先查后写，所以同时来的两个请求不会都成功。
 */
import {
  allowedActions,
  canMoveTo,
  entryBlockers,
  isInsider,
  isProjectRole,
  isProjectStage,
  isVisible,
  primaryActionOf,
  PROJECT_ROLE_LABELS,
  STAGE_LABELS,
  STAGE_METRIC_LABELS
} from '../../domain/lifecycle'
import type { ProjectAction, ProjectRole, ProjectStage, StageFacts } from '../../domain/lifecycle'
import { newId, randomToken } from '../../platform/crypto'
import type { Operation } from '../../platform/operation'
import { auditStatement } from '../../platform/repo'
import { toIso } from '../../platform/time'
import type { Viewer } from '../../platform/viewer'
import {
  advanceStatement,
  codeExists,
  consumeInviteStatement,
  countPublicByStage,
  findInvite,
  findMembership,
  findProject,
  findStageFacts,
  insertEventStatement,
  insertInviteStatement,
  insertMemberStatement,
  insertProjectStatement,
  listEvents,
  listInvites,
  listMembers,
  listProjectsOfSbu,
  listProjectsOfSubjects,
  listPublicProjects,
  publishStatement,
  revokeInviteStatement,
  terminateStatement,
  updateMemberRoleStatement
} from './repo'
import type { EventRow, InviteRow, MemberRow, ProjectWithContextRow } from './repo'
import type { SubjectKind } from '../../platform/viewer'
import { PROJECT_PATHS } from './paths'
import { isVisibility } from './schema'
import type { Visibility } from './schema'

/** 首页项目流一次最多显示几个。 */
export const FEED_LIMIT = 24

/** 个人看板一次最多列出几个项目。 */
export const BOARD_LIMIT = 50

/** 项目页上一次显示多少条动态。 */
export const EVENT_LIMIT = 30

/** 一次写入动作的结果。 */
export type ProjectWriteResult =
  | { status: 'done'; id: string }
  | { status: 'not_found' }
  | { status: 'not_allowed' }
  | { status: 'conflict' }
  | { status: 'invite_unusable' }
  | { status: 'template_unusable' }

/**
 * 推进阶段的结果。比别的写入多一种：条件没满足，被拦下了。
 * 拦下时带着原因——每一句都说得出还差什么，发起方看了知道下一步去办哪件事。
 */
export type AdvanceResult = ProjectWriteResult | { status: 'blocked'; to: ProjectStage; reasons: string[] }

/** 项目卡片上的内容。首页、生意库、个人看板共用这一份。 */
export type ProjectCard = {
  id: string
  code: string
  name: string
  summary: string
  href: string
  stage: ProjectStage
  stageLabel: string
  /** 这个阶段的主数字说的是什么。真正的数由后面的积木填，现在先给口径。 */
  metricLabel: string
  initiatorName: string
  /**
   * 这个项目依据的 SBU。为空表示它是从零建的，不依据任何模板
   * （docs/PRE-SETTING.md 第 1.2、1.7 节：项目可以没有 SBU）。
   * 页面上这几项要一起判空，不能单看某一项。
   */
  template: ProjectTemplateRef | null
  /** 是不是演示项目。演示项目的名字前面带「Demo」标记。 */
  demo: boolean
  publishedAt: string | null
  /** 看这张卡片的人在这个项目里是什么身份。不涉及某个人时为 null。 */
  myRole: ProjectRole | null
}

/** 名单上的一方。只写身份，不写条款——条款在角色上（核心规则 R1）。 */
export type MemberView = {
  subjectId: string
  subjectName: string
  subjectKind: SubjectKind
  role: ProjectRole
  roleLabel: string
  /** 申请时写的话。成员名单上为空。 */
  note: string
  joinedAt: string
}

/** 项目里的一条动态。只追加，改不了也删不掉。 */
export type EventView = {
  id: string
  kind: string
  summary: string
  actorName: string | null
  occurredAt: string
}

/** 一条邀请链接。只有发起方看得到。 */
export type InviteView = {
  id: string
  code: string
  href: string
  note: string
  maxUses: number | null
  usedCount: number
  revoked: boolean
  /**
   * 这封邀请冲着哪个角色去的。没有角色意向时为空。
   * 只是意图，不是指派：对方接受邀请只是成为成员，还要发起方再确认一次（R13）。
   */
  roleId: string | null
  roleName: string | null
}

/** 项目页需要的全部内容。 */
export type ProjectView = {
  project: ProjectCard & { background: string; terminatedReason: string | null; visibility: Visibility }
  /** 访问者在这个项目里是什么身份。 */
  role: ProjectRole
  /** 他现在能做哪些事。 */
  actions: ProjectAction[]
  /** 行动面板上写的那一件事。 */
  primary: { action: ProjectAction; text: string } | null
  /** 成员名单。项目外的人看不到，为空。 */
  members: MemberView[]
  /** 待审批的申请。只有发起方看得到。 */
  applicants: MemberView[]
  /** 邀请链接。只有发起方看得到。 */
  invites: InviteView[]
  /** 项目动态。项目外的人看不到，为空。 */
  events: EventView[]
  /**
   * 可以推进到的下一个阶段。不是发起方、或者不能推进时为空。
   * blockers 是现在还进不去的原因；为空就是可以进。
   */
  nextStages: { stage: ProjectStage; label: string; blockers: string[] }[]
}

/**
 * 项目依据的那一版 SBU，只在页面上报个出处。
 * 「依据」不等于「引用」：套用的那一刻内容就抄进项目自己的表了，之后两边各走各的。
 */
export type ProjectTemplateRef = {
  /** 依据的那一版的编号。「这个项目抄的是哪一版」问的就是它。 */
  versionId: string
  sectorName: string
  buName: string
  sbuName: string
  sbuId: string
  version: number
  /** 「行业 / 业务 / 店型 v3」，页面上直接显示这一串。 */
  label: string
}

/**
 * 把一行里的模板几列整理成出处。
 * 这几列是 LEFT JOIN 出来的，要么一起有、要么一起没有：
 * 有 sbu_id 就说明模板那一串都在，没有就是从零建的项目。
 */
function toTemplateRef(row: ProjectWithContextRow): ProjectTemplateRef | null {
  // 这几列要么一起有、要么一起没有，所以一次判完。
  // 逐列写 `?? ''` 兜底是走不到的：LEFT JOIN 接得上就全都接得上（DR-017）。
  const versionId = row.template_version_id
  const sbuId = row.sbu_id
  const sbuName = row.sbu_name
  const buName = row.bu_name
  const sectorName = row.sector_name
  const version = row.template_version
  if (
    versionId === null ||
    sbuId === null ||
    sbuName === null ||
    buName === null ||
    sectorName === null ||
    version === null
  ) {
    return null
  }
  return {
    versionId,
    sectorName,
    buName,
    sbuName,
    sbuId,
    version,
    label: `${sectorName} / ${buName} / ${sbuName} v${version}`
  }
}

/** 把数据库里的一行整理成项目卡片。 */
function toCard(row: ProjectWithContextRow, myRole: ProjectRole | null = null): ProjectCard {
  const stage: ProjectStage = isProjectStage(row.stage) ? row.stage : 'draft'
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    summary: row.summary,
    href: PROJECT_PATHS.project(row.id),
    stage,
    stageLabel: STAGE_LABELS[stage],
    metricLabel: STAGE_METRIC_LABELS[stage],
    initiatorName: row.initiator_name,
    template: toTemplateRef(row),
    demo: row.is_demo === 1,
    publishedAt: row.published_at,
    myRole
  }
}

/** 把数据库里的一行整理成名单上的一方。页面只认这一份，不认数据库的行（依赖规则 5）。 */
function toMember(row: MemberRow): MemberView {
  const role: ProjectRole = isProjectRole(row.role) ? row.role : 'follower'
  return {
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    subjectKind: row.subject_kind === 'company' ? 'company' : 'person',
    role,
    roleLabel: PROJECT_ROLE_LABELS[role],
    note: row.note,
    joinedAt: row.joined_at
  }
}

/** 把数据库里的一行整理成一条动态。 */
function toEvent(row: EventRow): EventView {
  return {
    id: row.id,
    kind: row.kind,
    summary: row.summary,
    actorName: row.actor_name,
    occurredAt: row.occurred_at
  }
}

/** 把数据库里的一行整理成一条邀请链接。链接地址在这里拼好，页面不再算。 */
function toInvite(row: InviteRow): InviteView {
  return {
    id: row.id,
    code: row.code,
    href: PROJECT_PATHS.join(row.project_id, row.code),
    note: row.note,
    maxUses: row.max_uses,
    usedCount: row.used_count,
    revoked: row.revoked_at !== null,
    roleId: row.role_id,
    roleName: row.role_name
  }
}

/**
 * 认出一个访问者在某个项目里是什么身份。
 * 一个账户可以代表多个主体，取其中最靠里的那一个：发起方 > 成员 > 申请中 > 关注。
 */
export async function roleOf(
  database: D1Database,
  projectId: string,
  viewer: Viewer | null
): Promise<ProjectRole> {
  if (viewer === null) {
    return 'outsider'
  }
  const subjectIds = viewer.subjects.map((subject) => subject.id)
  const rows = await findMembership(database, projectId, subjectIds)
  const order: ProjectRole[] = ['initiator', 'member', 'applicant', 'follower']
  for (const candidate of order) {
    if (rows.some((row) => row.role === candidate)) {
      return candidate
    }
  }
  return 'outsider'
}

/** 这个项目是不是公开的。 */
function isPublic(row: ProjectWithContextRow): boolean {
  return row.visibility === 'public'
}

/**
 * 取项目页需要的全部内容。
 * @returns 没有这个项目、或者这个项目对他不存在时返回 null（一律按“页面不存在”处理，不透露项目的存在）
 */
export async function getProject(
  database: D1Database,
  projectId: string,
  viewer: Viewer | null
): Promise<ProjectView | null> {
  const row = await findProject(database, projectId)
  if (row === null) {
    return null
  }
  const stage: ProjectStage = isProjectStage(row.stage) ? row.stage : 'draft'
  const role = await roleOf(database, projectId, viewer)
  const open = isPublic(row)
  if (!isVisible(role, stage, open)) {
    return null
  }

  const actions = allowedActions(role, stage, open)
  const inside = isInsider(role)
  // 只有能推进的人才需要知道「下一阶段还差什么」，别人不查。
  const canAdvance = role === 'initiator' && actions.includes('advance')
  const [members, invites, events, facts] = await Promise.all([
    inside ? listMembers(database, projectId) : Promise.resolve([]),
    role === 'initiator' ? listInvites(database, projectId) : Promise.resolve([]),
    inside ? listEvents(database, projectId, EVENT_LIMIT) : Promise.resolve([]),
    canAdvance ? stageFactsOf(database, projectId) : Promise.resolve(NO_FACTS)
  ])

  return {
    project: {
      ...toCard(row, role),
      background: row.background,
      terminatedReason: row.terminated_reason,
      visibility: isVisibility(row.visibility) ? row.visibility : 'invite_only'
    },
    role,
    actions,
    primary: primaryActionOf(role, stage, open),
    members: members.filter((member) => member.role !== 'applicant').map(toMember),
    applicants:
      role === 'initiator' ? members.filter((member) => member.role === 'applicant').map(toMember) : [],
    invites: invites.map(toInvite),
    events: events.map(toEvent),
    nextStages: canAdvance
      ? nextStagesFor(stage).map((next) => ({
          stage: next,
          label: STAGE_LABELS[next],
          blockers: entryBlockers(stage, next, facts)
        }))
      : []
  }
}

/**
 * 一无所有的项目。给不能推进的人用：他们的页面上没有「推进」那张卡片，
 * 不必为他们去数一遍六处的表。按它算，每一道门都是关着的。
 */
const NO_FACTS: StageFacts = {
  hasProposal: false,
  memberCount: 0,
  confirmedCount: 0,
  capitalRoleCount: 0,
  vacantRoleCount: 0,
  vacantNonCapitalRoleCount: 0,
  openOfferCount: 0,
  participationCount: 0,
  unsignedParticipationCount: 0,
  hasAccount: false,
  contributionCount: 0,
  unverifiedContributionCount: 0,
  settledPeriodCount: 0,
  unsettledPeriodCount: 0,
  openDebtCount: 0,
  balanceCents: 0
}

/** 项目现在的实际情况。进入下一阶段的条件按它判。 */
async function stageFactsOf(database: D1Database, projectId: string): Promise<StageFacts> {
  const row = await findStageFacts(database, projectId)
  return {
    hasProposal: row.proposals > 0,
    memberCount: row.members,
    confirmedCount: row.confirmed,
    capitalRoleCount: row.capital_roles,
    vacantRoleCount: row.vacant_roles,
    vacantNonCapitalRoleCount: row.vacant_non_capital_roles,
    openOfferCount: row.open_offers,
    participationCount: row.participations,
    unsignedParticipationCount: row.unsigned_participations,
    hasAccount: row.accounts > 0,
    contributionCount: row.contributions,
    unverifiedContributionCount: row.unverified_contributions,
    settledPeriodCount: row.settled_periods,
    unsettledPeriodCount: row.unsettled_periods,
    openDebtCount: row.open_debts,
    balanceCents: row.balance_cents
  }
}

/** 从这个阶段往前能走到哪些阶段。不含终止：终止另有一张表单，要写原因。 */
function nextStagesFor(stage: ProjectStage): ProjectStage[] {
  const all: ProjectStage[] = [
    'draft',
    'forming',
    'confirming',
    'funding',
    'signing',
    'funded',
    'operating',
    'closed'
  ]
  return all.filter((candidate) => candidate !== stage && canMoveTo(stage, candidate))
}

/** 首页项目流。 */
export async function getFeed(
  database: D1Database
): Promise<{ cards: ProjectCard[]; counts: Record<string, number> }> {
  const [rows, counts] = await Promise.all([
    listPublicProjects(database, FEED_LIMIT),
    countPublicByStage(database)
  ])
  return { cards: rows.map((row) => toCard(row)), counts }
}

/** 一个店型下已经公开的项目。生意库的店型页用它。 */
export async function getProjectsOfSbu(database: D1Database, sbuId: string): Promise<ProjectCard[]> {
  const rows = await listProjectsOfSbu(database, sbuId, FEED_LIMIT)
  return rows.map((row) => toCard(row))
}

/** 个人看板上的一组项目。 */
export type BoardGroup = {
  key: 'initiated' | 'joined' | 'applied' | 'followed'
  label: string
  description: string
  cards: ProjectCard[]
}

/** 个人看板：这个人名下全部身份参与的项目，按参与方式分组。 */
export async function getBoard(database: D1Database, viewer: Viewer): Promise<BoardGroup[]> {
  const subjectIds = viewer.subjects.map((subject) => subject.id)
  const rows = await listProjectsOfSubjects(database, subjectIds, BOARD_LIMIT)
  const cards = rows.map((row) => toCard(row, isProjectRole(row.my_role) ? row.my_role : 'outsider'))
  return [
    {
      key: 'initiated',
      label: '我发起的',
      description: '我或我代表的企业建的项目，含还没发布的草稿。',
      cards: cards.filter((card) => card.myRole === 'initiator')
    },
    {
      key: 'joined',
      label: '我参与的',
      description: '已经进来的项目。',
      cards: cards.filter((card) => card.myRole === 'member')
    },
    {
      key: 'applied',
      label: '申请中',
      description: '提交了申请，等发起方审批。',
      cards: cards.filter((card) => card.myRole === 'applicant')
    },
    {
      key: 'followed',
      label: '我关注的',
      description: '只看，没参与。',
      cards: cards.filter((card) => card.myRole === 'follower')
    }
  ]
}

/** 写入是不是生效了。 */
function changed(results: D1Result[], index = 0): boolean {
  return (results[index]?.meta.changes ?? 0) > 0
}

/** 生成一个没被占用的项目代号，例如 P-7K3Q9M。 */
async function newCode(database: D1Database): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = `P-${randomToken()
      .replace(/[^0-9A-Z]/gi, '')
      .slice(0, 6)
      .toUpperCase()}`
    if (code.length >= 6 && !(await codeExists(database, code))) {
      return code
    }
  }
  return `P-${Date.now().toString(36).toUpperCase().slice(-6)}`
}

/**
 * 建一个项目。建出来是**空的草稿**，只有发起方看得见。
 *
 * 这里只问三件事：叫什么、一句话、背景。**不问用哪个模型**。
 * 套用已有 SBU 还是自己从零搭，是进了项目之后在「生意」那一页决定的——
 * 因为发起一个项目的那一刻，人往往还不知道自己要做成什么形状，
 * 逼他先选一个模板等于逼他先给出答案（docs/PRE-SETTING.md 第 1.2、1.7 节）。
 *
 * templateVersionId 给了就必须是已发布的那一版，不给就是空项目。
 */
export async function createProject(
  database: D1Database,
  actor: Viewer,
  input: {
    name: string
    summary: string
    background: string
    /** 可以不给。给了就当场记下出处，等于建项目的同时套用。 */
    templateVersionId?: string | null
  },
  operation: Operation
): Promise<ProjectWriteResult> {
  const id = newId()
  const at = toIso(operation.now)
  const code = await newCode(database)
  const initiator = actor.acting
  // 不给就是空项目。调用方要么给一个真的版本编号，要么干脆别给。
  const templateVersionId = input.templateVersionId ?? null

  const results = await database.batch([
    insertProjectStatement(database, {
      id,
      code,
      name: input.name,
      summary: input.summary,
      background: input.background,
      templateVersionId: templateVersionId,
      initiatorSubjectId: initiator.id,
      createdByAccountId: actor.accountId,
      at
    }),
    insertMemberStatement(database, {
      id: newId(),
      projectId: id,
      subjectId: initiator.id,
      role: 'initiator',
      note: '',
      at
    }),
    insertEventStatement(database, {
      id: newId(),
      projectId: id,
      kind: 'project.created',
      actorSubjectId: initiator.id,
      summary: `${initiator.name} 建立了项目`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: initiator.id,
      action: 'project.create',
      targetType: 'project',
      targetId: id,
      detail: { name: input.name, code, templateVersionId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id } : { status: 'template_unusable' }
}

/** 检查一件事能不能做：先找项目，再认身份，再看规则允不允许。 */
async function guard(
  database: D1Database,
  projectId: string,
  viewer: Viewer,
  action: ProjectAction
): Promise<
  | { ok: true; row: ProjectWithContextRow; stage: ProjectStage; role: ProjectRole }
  | { ok: false; result: ProjectWriteResult }
> {
  const row = await findProject(database, projectId)
  if (row === null) {
    return { ok: false, result: { status: 'not_found' } }
  }
  const stage: ProjectStage = isProjectStage(row.stage) ? row.stage : 'draft'
  const role = await roleOf(database, projectId, viewer)
  const open = isPublic(row)
  if (!isVisible(role, stage, open)) {
    return { ok: false, result: { status: 'not_found' } }
  }
  if (!allowedActions(role, stage, open).includes(action)) {
    return { ok: false, result: { status: 'not_allowed' } }
  }
  return { ok: true, row, stage, role }
}

/** 发布项目：草稿 → 组局，并定下公开范围。 */
export async function publishProject(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  visibility: Visibility,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await guard(database, projectId, actor, 'publish')
  if (!checked.ok) {
    return checked.result
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    publishStatement(database, projectId, visibility, at),
    insertEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'project.published',
      actorSubjectId: actor.acting.id,
      summary: `项目发布，进入组局（${visibility === 'public' ? '公开到首页' : '仅邀请'}）`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.publish',
      targetType: 'project',
      targetId: projectId,
      detail: { visibility },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: projectId } : { status: 'conflict' }
}

/** 申请加入。写成 applicant，等发起方审批。 */
export async function applyToJoin(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  note: string,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await guard(database, projectId, actor, 'apply')
  if (!checked.ok) {
    return checked.result
  }
  const at = toIso(operation.now)
  const subject = actor.acting
  const results = await database.batch([
    // 关注过的人再申请：把 follower 改成 applicant。没记录过的人直接插一行。
    updateMemberRoleStatement(database, projectId, subject.id, 'follower', 'applicant'),
    insertMemberStatement(database, {
      id: newId(),
      projectId,
      subjectId: subject.id,
      role: 'applicant',
      note,
      at
    }),
    insertEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'member.applied',
      actorSubjectId: subject.id,
      summary: `${subject.name} 申请加入`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: subject.id,
      action: 'project.apply',
      targetType: 'project',
      targetId: projectId,
      detail: { note },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  // 两条写入语句里有一条生效就算提交成功。
  return changed(results, 0) || changed(results, 1)
    ? { status: 'done', id: projectId }
    : { status: 'conflict' }
}

/** 关注一个项目。 */
export async function followProject(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await guard(database, projectId, actor, 'follow')
  if (!checked.ok) {
    return checked.result
  }
  const at = toIso(operation.now)
  const subject = actor.acting
  const results = await database.batch([
    insertMemberStatement(database, {
      id: newId(),
      projectId,
      subjectId: subject.id,
      role: 'follower',
      note: '',
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: subject.id,
      action: 'project.follow',
      targetType: 'project',
      targetId: projectId,
      detail: {},
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: projectId } : { status: 'conflict' }
}

/** 审批一份申请：通过就成为成员，否则移出项目。 */
export async function reviewApplication(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  applicantSubjectId: string,
  accept: boolean,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await guard(database, projectId, actor, 'review_application')
  if (!checked.ok) {
    return checked.result
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    accept
      ? updateMemberRoleStatement(database, projectId, applicantSubjectId, 'applicant', 'member')
      : updateMemberRoleStatement(database, projectId, applicantSubjectId, 'applicant', 'follower'),
    insertEventStatement(database, {
      id: newId(),
      projectId,
      kind: accept ? 'member.joined' : 'member.declined',
      actorSubjectId: actor.acting.id,
      summary: accept ? '发起方通过了一份加入申请' : '发起方没有通过一份加入申请',
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: accept ? 'project.application.accept' : 'project.application.decline',
      targetType: 'project',
      targetId: projectId,
      detail: { applicantSubjectId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: projectId } : { status: 'conflict' }
}

/**
 * 推进到下一阶段。三道判断都由 src/domain/lifecycle 给出：
 * 这个人有没有权推进、这两个阶段之间有没有路、进入那个阶段的条件满足了没有。
 *
 * 第三道是硬拦，不是提醒（DR-050）：方案没人确认就签约、合约没签完就算资金到位，
 * 之后每一步的记录都立不住。条件见 docs/PRE-SETTING.md 第 4.1 节。
 * 往回退不设条件——那是发起方处理意外的出口（第 4.3 节）。
 */
export async function advanceProject(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  toStage: ProjectStage,
  operation: Operation
): Promise<AdvanceResult> {
  const checked = await guard(database, projectId, actor, 'advance')
  if (!checked.ok) {
    return checked.result
  }
  if (!canMoveTo(checked.stage, toStage) || toStage === 'terminated') {
    return { status: 'not_allowed' }
  }
  const reasons = entryBlockers(checked.stage, toStage, await stageFactsOf(database, projectId))
  if (reasons.length > 0) {
    return { status: 'blocked', to: toStage, reasons }
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    advanceStatement(database, projectId, checked.stage, toStage, at),
    insertEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'project.advanced',
      actorSubjectId: actor.acting.id,
      summary: `项目从“${STAGE_LABELS[checked.stage]}”进入“${STAGE_LABELS[toStage]}”`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.advance',
      targetType: 'project',
      targetId: projectId,
      detail: { from: checked.stage, to: toStage },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: projectId } : { status: 'conflict' }
}

/** 终止项目。不可逆：之后项目页保留、可查，不再接受任何操作。 */
export async function terminateProject(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  reason: string,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await guard(database, projectId, actor, 'terminate')
  if (!checked.ok) {
    return checked.result
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    terminateStatement(database, projectId, reason, at),
    insertEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'project.terminated',
      actorSubjectId: actor.acting.id,
      summary: `项目终止：${reason}`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.terminate',
      targetType: 'project',
      targetId: projectId,
      detail: { reason, from: checked.stage },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: projectId } : { status: 'conflict' }
}

/**
 * 发出一个邀请链接。
 *
 * `roleId` 是**角色意向**：这封邀请是冲着哪个角色去的。
 * 它解决的是这条真实路径上唯一一处卡顿——管理人线下跟房东谈定，
 * 想立刻把这件事记下来，但房东还没注册，指派不了。
 *
 * 占位的是邀请，不是人：平台里不存在一个本人从没登录过的「人」。
 * 而且接受邀请**不会**自动指派，对方只是成为成员，
 * 还要发起方再点一下确认（R13）——否则链接一转发，谁点谁就成房东了。
 */
export async function createInvite(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  input: { note: string; maxUses: number | null; expiresAt: string | null; roleId?: string | null },
  operation: Operation
): Promise<ProjectWriteResult & { code?: string }> {
  const checked = await guard(database, projectId, actor, 'invite')
  if (!checked.ok) {
    return checked.result
  }
  const id = newId()
  const code = `${randomToken()}${randomToken()}`.replace(/[^0-9a-zA-Z]/g, '').slice(0, 24)
  const at = toIso(operation.now)
  const results = await database.batch([
    insertInviteStatement(database, {
      id,
      projectId,
      code,
      note: input.note,
      maxUses: input.maxUses,
      expiresAt: input.expiresAt,
      roleId: input.roleId ?? null,
      createdByAccountId: actor.accountId,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.invite.create',
      targetType: 'project',
      targetId: projectId,
      detail: { note: input.note, maxUses: input.maxUses, roleId: input.roleId ?? null },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id, code } : { status: 'conflict' }
}

/** 作废一个邀请链接。 */
export async function revokeInvite(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  inviteId: string,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await guard(database, projectId, actor, 'invite')
  if (!checked.ok) {
    return checked.result
  }
  const at = toIso(operation.now)
  const results = await database.batch([
    revokeInviteStatement(database, projectId, inviteId, at),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: actor.acting.id,
      action: 'project.invite.revoke',
      targetType: 'project',
      targetId: projectId,
      detail: { inviteId },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  return changed(results) ? { status: 'done', id: inviteId } : { status: 'conflict' }
}

/** 拿着邀请码进来时，先看看这个邀请能不能用。 */
export type InviteCheck =
  /** roleName 是这封邀请的角色意向，没有意向时为 null。只是意图，不是指派。 */
  | { status: 'ok'; project: ProjectCard; note: string; roleName: string | null }
  | { status: 'not_found' }
  | { status: 'unusable'; reason: string }

/** 校验一个邀请码。不改任何数据，只是看看。 */
export async function checkInvite(
  database: D1Database,
  projectId: string,
  code: string,
  now: Date
): Promise<InviteCheck> {
  const row = await findProject(database, projectId)
  const invite = row === null ? null : await findInvite(database, projectId, code)
  if (row === null || invite === null) {
    return { status: 'not_found' }
  }
  if (invite.revoked_at !== null) {
    return { status: 'unusable', reason: '这个邀请链接已经被发起方收回了。' }
  }
  if (invite.expires_at !== null && invite.expires_at <= toIso(now)) {
    return { status: 'unusable', reason: '这个邀请链接已经过期了。' }
  }
  if (invite.max_uses !== null && invite.used_count >= invite.max_uses) {
    return { status: 'unusable', reason: '这个邀请链接的使用次数已经用完了。' }
  }
  if (row.stage === 'terminated' || row.stage === 'closed') {
    return { status: 'unusable', reason: '这个项目已经结束，不再接受新的成员。' }
  }
  return { status: 'ok', project: toCard(row), note: invite.note, roleName: invite.role_name }
}

/**
 * 用一个邀请码加入项目。直接成为成员，不用再等审批：邀请本身就是发起方的意思表示。
 * 用掉次数和加入写在同一批里，所以同时来的两个人不会把次数用超。
 */
export async function joinByInvite(
  database: D1Database,
  actor: Viewer,
  projectId: string,
  code: string,
  operation: Operation
): Promise<ProjectWriteResult> {
  const checked = await checkInvite(database, projectId, code, operation.now)
  if (checked.status === 'not_found') {
    return { status: 'not_found' }
  }
  if (checked.status === 'unusable') {
    return { status: 'invite_unusable' }
  }
  const invite = await findInvite(database, projectId, code)
  if (invite === null) {
    return { status: 'not_found' }
  }
  const at = toIso(operation.now)
  const subject = actor.acting
  const results = await database.batch([
    consumeInviteStatement(database, invite.id, at),
    // 已经在项目里的人再点一次邀请链接：下面这条不生效，不会把发起方降成成员。
    insertMemberStatement(database, {
      id: newId(),
      projectId,
      subjectId: subject.id,
      role: 'member',
      note: '',
      at
    }),
    updateMemberRoleStatement(database, projectId, subject.id, 'follower', 'member'),
    updateMemberRoleStatement(database, projectId, subject.id, 'applicant', 'member'),
    insertEventStatement(database, {
      id: newId(),
      projectId,
      kind: 'member.joined',
      actorSubjectId: subject.id,
      summary: `${subject.name} 通过邀请链接加入`,
      at
    }),
    auditStatement(database, {
      accountId: actor.accountId,
      subjectId: subject.id,
      action: 'project.join',
      targetType: 'project',
      targetId: projectId,
      detail: { inviteId: invite.id },
      requestId: operation.requestId,
      occurredAt: operation.now
    })
  ])
  // 第一条是用掉次数：它没生效说明这个邀请刚刚被别人用完了。
  return changed(results, 0) ? { status: 'done', id: projectId } : { status: 'invite_unusable' }
}
