/**
 * 项目骨架的实测：建项目、发布、邀请、申请、审批、推进、终止，以及谁看得到什么。
 * 数据库是 wrangler 在本机启动的真实 D1；人都经由真实的登录流程登录。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addParameter,
  addRole,
  createBusinessUnit,
  createDraft,
  createSbu,
  createSector,
  publishDraft
} from '../../../src/features/library'
import {
  advanceProject,
  applyToJoin,
  checkInvite,
  createInvite,
  createProject,
  followProject,
  getBoard,
  getFeed,
  getProject,
  getProjectsOfSbu,
  joinByInvite,
  publishProject,
  reviewApplication,
  roleOf,
  terminateProject
} from '../../../src/features/projects/service'
import { insertRoleStatement } from '../../../src/features/model/repo'
import { publishVersion } from '../../../src/features/proposal'
import { addParticipation } from '../../../src/features/roles'
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staff: Viewer
let templateVersionId: string
let sbuId: string

let tick = 0
/** 每次调用给一个新的操作环境，时间依次往后走。 */
function operation(): Operation {
  tick += 1
  return { requestId: `req-${tick}`, now: new Date(Date.UTC(2026, 11, 14, 0, tick, 0)) }
}

let phoneCounter = 0
/** 注册一个人并登录，返回他的 Viewer。 */
async function newPerson(): Promise<Viewer> {
  phoneCounter += 1
  const phone = `139${String(phoneCounter).padStart(8, '0')}`
  return viewerFor(env, await signIn(env, phone))
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staff = await viewerFor(env, await signInStaff(env, '13600000001'))

  // 生意库里先有一个已发布的模板版本，项目才发起得了。
  const sector = await createSector(
    database,
    staff,
    { slug: 'entertainment', name: '文体娱乐', summary: '一句话', position: 0 },
    operation()
  )
  const sectorId = sector.status === 'done' ? sector.id : ''
  const bu = await createBusinessUnit(
    database,
    staff,
    { sectorId, slug: 'tennis', name: '网球', summary: '一句话', position: 0 },
    operation()
  )
  const buId = bu.status === 'done' ? bu.id : ''
  const sbu = await createSbu(
    database,
    staff,
    { buId, slug: 'indoor', name: '自建室内中心', summary: '一句话', position: 0 },
    operation()
  )
  sbuId = sbu.status === 'done' ? sbu.id : ''

  const draft = await createDraft(
    database,
    staff,
    { sbuId, summary: '标准版', note: '', settlementMode: 'recurring' },
    operation()
  )
  templateVersionId = draft.status === 'done' ? draft.id : ''
  await addRole(
    database,
    staff,
    templateVersionId,
    {
      name: '房东',
      category: 'resource',
      reward: 'fixed',
      stage: 'cost',
      priority: 10,
      basis: '每月固定 129,600 元',
      contribution: '提供场地',
      benefit: '每月收租',
      amountCents: null,
      perMille: null,
      base: null,
      weight: null,
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
    },
    operation()
  )
  await addParameter(
    database,
    staff,
    templateVersionId,
    {
      label: '月租金',
      kind: 'money',
      amountCents: 12_960_000,
      valueText: null,
      unit: '元 / 月',
      source: 'fact',
      flow: 'cost',
      driver: null,
      period: null,
      position: 0
    },
    operation()
  )
  await publishDraft(database, staff, templateVersionId, operation())
})

afterAll(async () => {
  await testDatabase.dispose()
})

/** 建一个项目，返回发起方和项目编号。 */
async function newProject(name: string): Promise<{ owner: Viewer; projectId: string }> {
  const owner = await newPerson()
  const result = await createProject(
    database,
    owner,
    { name, summary: `${name} 的一句话简介`, background: '', templateVersionId },
    operation()
  )
  expect(result.status).toBe('done')
  return { owner, projectId: result.status === 'done' ? result.id : '' }
}

describe('建项目', () => {
  it('建出来是草稿，发起方自动成为项目里的发起方', async () => {
    const { owner, projectId } = await newProject('建邺中心店')
    const view = await getProject(database, projectId, owner)
    expect(view?.project.stage).toBe('draft')
    expect(view?.role).toBe('initiator')
    expect(view?.project.visibility).toBe('invite_only')
    expect(await roleOf(database, projectId, owner)).toBe('initiator')
  })

  it('草稿别人看不到，当作没有这个项目', async () => {
    const { projectId } = await newProject('别人看不到的草稿')
    const stranger = await newPerson()
    expect(await getProject(database, projectId, stranger)).toBeNull()
    expect(await getProject(database, projectId, null)).toBeNull()
  })

  it('不能拿草稿模板发起项目', async () => {
    const owner = await newPerson()
    const draft = await createDraft(
      database,
      staff,
      { sbuId, summary: '还没发布的一版', note: '', settlementMode: 'recurring' },
      operation()
    )
    const draftId = draft.status === 'done' ? draft.id : ''
    const result = await createProject(
      database,
      owner,
      { name: '用草稿发起', summary: '不该成功', background: '', templateVersionId: draftId },
      operation()
    )
    expect(result.status).toBe('template_unusable')
  })

  it('建项目会留下操作记录和项目动态', async () => {
    const { projectId } = await newProject('记一笔')
    const audit = await database
      .prepare(`SELECT action FROM audit_logs WHERE target_id = ?`)
      .bind(projectId)
      .all<{ action: string }>()
    expect(audit.results.map((row) => row.action)).toContain('project.create')

    const events = await database
      .prepare(`SELECT kind FROM project_events WHERE project_id = ?`)
      .bind(projectId)
      .all<{ kind: string }>()
    expect(events.results.map((row) => row.kind)).toContain('project.created')
  })
})

describe('发布项目', () => {
  it('公开发布之后出现在首页项目流上', async () => {
    const { owner, projectId } = await newProject('公开的店')
    expect((await publishProject(database, owner, projectId, 'public', operation())).status).toBe('done')

    const feed = await getFeed(database)
    expect(feed.cards.map((card) => card.id)).toContain(projectId)

    // 项目外的人看得到摘要，但看不到全部内容。
    const stranger = await newPerson()
    const view = await getProject(database, projectId, stranger)
    expect(view?.role).toBe('outsider')
    expect(view?.actions).toContain('view_summary')
    expect(view?.actions).not.toContain('view_detail')
    // 成员名单对项目外的人不显示。
    expect(view?.members).toEqual([])
  })

  it('仅邀请发布的项目不出现在首页，项目外的人当作没有它', async () => {
    const { owner, projectId } = await newProject('不公开的店')
    expect((await publishProject(database, owner, projectId, 'invite_only', operation())).status).toBe('done')
    const feed = await getFeed(database)
    expect(feed.cards.map((card) => card.id)).not.toContain(projectId)

    const stranger = await newPerson()
    expect(await getProject(database, projectId, stranger)).toBeNull()
  })

  it('不是发起方的人发布不了', async () => {
    const { projectId } = await newProject('别人发布不了')
    const stranger = await newPerson()
    const result = await publishProject(database, stranger, projectId, 'public', operation())
    // 草稿对他不存在，所以是“没找到”，不透露项目的存在。
    expect(result.status).toBe('not_found')
  })

  it('发布过的项目不能再发布一次', async () => {
    const { owner, projectId } = await newProject('只能发布一次')
    await publishProject(database, owner, projectId, 'public', operation())
    const again = await publishProject(database, owner, projectId, 'public', operation())
    expect(again.status).toBe('not_allowed')
  })

  it('生意库的店型页列得出这个店型下公开的项目', async () => {
    const { owner, projectId } = await newProject('挂在店型下')
    await publishProject(database, owner, projectId, 'public', operation())
    const cards = await getProjectsOfSbu(database, sbuId)
    expect(cards.map((card) => card.id)).toContain(projectId)
  })
})

describe('申请加入与审批', () => {
  it('申请之后是“申请中”，发起方看得到这份申请', async () => {
    const { owner, projectId } = await newProject('有人要进来')
    await publishProject(database, owner, projectId, 'public', operation())

    const applicant = await newPerson()
    expect((await applyToJoin(database, applicant, projectId, '我想做场地方', operation())).status).toBe(
      'done'
    )
    expect(await roleOf(database, projectId, applicant)).toBe('applicant')

    const ownerView = await getProject(database, projectId, owner)
    expect(ownerView?.applicants).toHaveLength(1)
    expect(ownerView?.applicants[0]?.note).toBe('我想做场地方')
  })

  it('通过之后成为成员，看得到全部内容', async () => {
    const { owner, projectId } = await newProject('通过申请')
    await publishProject(database, owner, projectId, 'public', operation())
    const applicant = await newPerson()
    await applyToJoin(database, applicant, projectId, '', operation())

    const accepted = await reviewApplication(
      database,
      owner,
      projectId,
      applicant.acting.id,
      true,
      operation()
    )
    expect(accepted.status).toBe('done')
    expect(await roleOf(database, projectId, applicant)).toBe('member')

    const view = await getProject(database, projectId, applicant)
    expect(view?.actions).toContain('view_detail')
    expect(view?.actions).toContain('discuss')
    // 成员看得到名单，但没有发起方的权限。
    expect(view?.members.length).toBeGreaterThan(0)
    expect(view?.actions).not.toContain('advance')
  })

  it('不通过之后退回“关注”，看不到全部内容', async () => {
    const { owner, projectId } = await newProject('不通过申请')
    await publishProject(database, owner, projectId, 'public', operation())
    const applicant = await newPerson()
    await applyToJoin(database, applicant, projectId, '', operation())
    await reviewApplication(database, owner, projectId, applicant.acting.id, false, operation())
    expect(await roleOf(database, projectId, applicant)).toBe('follower')
  })

  it('不是发起方的人审批不了', async () => {
    const { owner, projectId } = await newProject('别人审批不了')
    await publishProject(database, owner, projectId, 'public', operation())
    const applicant = await newPerson()
    await applyToJoin(database, applicant, projectId, '', operation())

    const stranger = await newPerson()
    const result = await reviewApplication(
      database,
      stranger,
      projectId,
      applicant.acting.id,
      true,
      operation()
    )
    expect(result.status).toBe('not_allowed')
  })

  it('关注之后可以再申请', async () => {
    const { owner, projectId } = await newProject('先关注再申请')
    await publishProject(database, owner, projectId, 'public', operation())
    const person = await newPerson()
    expect((await followProject(database, person, projectId, operation())).status).toBe('done')
    expect(await roleOf(database, projectId, person)).toBe('follower')
    expect((await applyToJoin(database, person, projectId, '改主意了', operation())).status).toBe('done')
    expect(await roleOf(database, projectId, person)).toBe('applicant')
  })
})

describe('邀请链接', () => {
  it('拿着邀请码直接成为成员，不用再审批', async () => {
    const { owner, projectId } = await newProject('发邀请')
    await publishProject(database, owner, projectId, 'invite_only', operation())

    const invite = await createInvite(
      database,
      owner,
      projectId,
      { note: '给场地方', maxUses: null, expiresAt: null },
      operation()
    )
    expect(invite.status).toBe('done')
    const code = invite.code ?? ''
    expect(code.length).toBeGreaterThanOrEqual(16)

    const guest = await newPerson()
    const checked = await checkInvite(database, projectId, code, new Date())
    expect(checked.status).toBe('ok')

    expect((await joinByInvite(database, guest, projectId, code, operation())).status).toBe('done')
    expect(await roleOf(database, projectId, guest)).toBe('member')
    // 仅邀请的项目，加入之后就看得到全部内容了。
    expect((await getProject(database, projectId, guest))?.actions).toContain('view_detail')
  })

  it('邀请码不对时当作没有这个邀请', async () => {
    const { owner, projectId } = await newProject('邀请码不对')
    await publishProject(database, owner, projectId, 'invite_only', operation())
    const checked = await checkInvite(database, projectId, 'not-a-real-code', new Date())
    expect(checked.status).toBe('not_found')
  })

  it('终止的项目不再接受邀请', async () => {
    const { owner, projectId } = await newProject('终止之后不能加入')
    await publishProject(database, owner, projectId, 'invite_only', operation())
    const invite = await createInvite(
      database,
      owner,
      projectId,
      { note: '', maxUses: null, expiresAt: null },
      operation()
    )
    const code = invite.code ?? ''
    await terminateProject(database, owner, projectId, '这个项目不做了，场地方临时反悔。', operation())

    const checked = await checkInvite(database, projectId, code, new Date())
    expect(checked.status).toBe('unusable')
  })
})

describe('推进阶段', () => {
  /** 给项目加一个由发起方自己承担的角色，再把现状发布成一版方案。 */
  async function withProposal(owner: Viewer, projectId: string): Promise<void> {
    await database.batch([
      insertRoleStatement(database, projectId, {
        name: '运营',
        category: 'labor',
        stage: 'cost',
        reward: 'fixed',
        amountCents: 8_000_000,
        perMille: null,
        base: null,
        weight: null,
        priority: 10,
        contribution: '线下谈定',
        benefit: '按约定拿',
        basis: '线下谈定的条款',
        origin: 'added',
        position: 0,
        lends: false,
        shareUnits: 0,
        equityUnits: 0
      })
    ])
    const role = await database
      .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = '运营'`)
      .bind(projectId)
      .first<{ id: string }>()
    const assigned = await addParticipation(
      database,
      owner,
      projectId,
      {
        roleId: role?.id ?? '',
        subjectId: owner.acting.id,
        subjectName: owner.acting.name,
        roleName: '运营',
        units: 1,
        note: ''
      },
      operation()
    )
    expect(assigned.status).toBe('done')
    expect((await publishVersion(database, owner, projectId, '第一版', operation())).status).toBe('done')
  }

  it('没发方案时进不了确认：被拦下，说得出还差什么，阶段不动（DR-050）', async () => {
    const { owner, projectId } = await newProject('没方案推不动')
    await publishProject(database, owner, projectId, 'public', operation())

    const result = await advanceProject(database, owner, projectId, 'confirming', operation())
    expect(result.status).toBe('blocked')
    expect(result.status === 'blocked' ? result.to : '').toBe('confirming')
    expect(result.status === 'blocked' ? result.reasons.join('') : '').toContain('还没有发布方案版本')

    const view = await getProject(database, projectId, owner)
    expect(view?.project.stage).toBe('forming')
    // 发起方在点「推进」之前，就看得到这个去向还差什么。
    expect(view?.nextStages.find((next) => next.stage === 'confirming')?.blockers.join('')).toContain(
      '还没有发布方案版本'
    )
    // 被拦下的推进不留动态、不留操作记录：什么都没发生。
    const logged = await database
      .prepare(`SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'project.advance' AND target_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(logged?.n).toBe(0)
  })

  it('发了方案之后，发起方可以往前推到确认', async () => {
    const { owner, projectId } = await newProject('往前推')
    await publishProject(database, owner, projectId, 'public', operation())
    expect((await getProject(database, projectId, owner))?.project.stage).toBe('forming')
    await withProposal(owner, projectId)

    const view = await getProject(database, projectId, owner)
    expect(view?.nextStages.find((next) => next.stage === 'confirming')?.blockers).toEqual([])
    expect((await advanceProject(database, owner, projectId, 'confirming', operation())).status).toBe('done')
    expect((await getProject(database, projectId, owner))?.project.stage).toBe('confirming')
  })

  it('方案没有全员确认时进不了签约；往回退到组局不设条件', async () => {
    const { owner, projectId } = await newProject('没确认推不动')
    await publishProject(database, owner, projectId, 'public', operation())
    await withProposal(owner, projectId)
    expect((await advanceProject(database, owner, projectId, 'confirming', operation())).status).toBe('done')

    const blocked = await advanceProject(database, owner, projectId, 'signing', operation())
    expect(blocked.status).toBe('blocked')
    expect(blocked.status === 'blocked' ? blocked.reasons.join('') : '').toContain(
      '还有 1 方没有对当前这一版方案做完'
    )
    // 这个项目没有资金角色：募资那一步不用走，说得出为什么。
    const funding = await advanceProject(database, owner, projectId, 'funding', operation())
    expect(funding.status === 'blocked' ? funding.reasons.join('') : '').toContain('不需要募资')

    // 往回退是处理意外的出口，不看条件（第 4.3 节）。
    expect((await advanceProject(database, owner, projectId, 'forming', operation())).status).toBe('done')
    expect((await getProject(database, projectId, owner))?.project.stage).toBe('forming')
  })

  it('不是发起方的人看不到「还差什么」：那是推进的人才需要的', async () => {
    const { owner, projectId } = await newProject('别人不查')
    await publishProject(database, owner, projectId, 'public', operation())
    const member = await newPerson()
    await applyToJoin(database, member, projectId, '', operation())
    await reviewApplication(database, owner, projectId, member.acting.id, true, operation())
    expect((await getProject(database, projectId, member))?.nextStages).toEqual([])
  })

  it('不能跳步', async () => {
    const { owner, projectId } = await newProject('不能跳步')
    await publishProject(database, owner, projectId, 'public', operation())
    const result = await advanceProject(database, owner, projectId, 'operating', operation())
    expect(result.status).toBe('not_allowed')
  })

  it('不是发起方的人推不动', async () => {
    const { owner, projectId } = await newProject('别人推不动')
    await publishProject(database, owner, projectId, 'public', operation())
    const member = await newPerson()
    await applyToJoin(database, member, projectId, '', operation())
    await reviewApplication(database, owner, projectId, member.acting.id, true, operation())

    const result = await advanceProject(database, member, projectId, 'confirming', operation())
    expect(result.status).toBe('not_allowed')
  })
})

describe('终止项目', () => {
  it('终止之后记录还在，但谁都不能再做事', async () => {
    const { owner, projectId } = await newProject('要终止的店')
    await publishProject(database, owner, projectId, 'public', operation())
    const reason = '场地方临时反悔，这个点位做不成了。'
    expect((await terminateProject(database, owner, projectId, reason, operation())).status).toBe('done')

    const view = await getProject(database, projectId, owner)
    expect(view?.project.stage).toBe('terminated')
    expect(view?.project.terminatedReason).toBe(reason)
    // 只剩下看。
    expect(view?.actions.every((action) => action.startsWith('view_'))).toBe(true)
    expect(view?.nextStages).toEqual([])
  })

  it('终止的项目不再出现在首页项目流上', async () => {
    const { owner, projectId } = await newProject('终止后下架')
    await publishProject(database, owner, projectId, 'public', operation())
    await terminateProject(database, owner, projectId, '这个项目不做了，另找点位。', operation())
    const feed = await getFeed(database)
    expect(feed.cards.map((card) => card.id)).not.toContain(projectId)
  })

  it('终止之后推不动也终止不了第二次', async () => {
    const { owner, projectId } = await newProject('终止是不可逆的')
    await publishProject(database, owner, projectId, 'public', operation())
    await terminateProject(database, owner, projectId, '不做了，原因写在这里。', operation())
    expect((await advanceProject(database, owner, projectId, 'confirming', operation())).status).toBe(
      'not_allowed'
    )
    expect(
      (await terminateProject(database, owner, projectId, '再终止一次试试看。', operation())).status
    ).toBe('not_allowed')
  })
})

describe('个人看板', () => {
  it('按参与方式分四组，发起的、参与的、申请中的、关注的各就各位', async () => {
    const person = await newPerson()

    // 自己发起一个。
    const mine = await createProject(
      database,
      person,
      { name: '我发起的店', summary: '一句话', background: '', templateVersionId },
      operation()
    )
    const mineId = mine.status === 'done' ? mine.id : ''

    // 参与别人的一个。
    const other = await newProject('别人的店')
    await publishProject(database, other.owner, other.projectId, 'public', operation())
    await applyToJoin(database, person, other.projectId, '', operation())
    await reviewApplication(database, other.owner, other.projectId, person.acting.id, true, operation())

    // 关注再一个。
    const watched = await newProject('我关注的店')
    await publishProject(database, watched.owner, watched.projectId, 'public', operation())
    await followProject(database, person, watched.projectId, operation())

    const groups = await getBoard(database, person)
    const byKey = (key: string) => groups.find((group) => group.key === key)?.cards ?? []
    expect(byKey('initiated').map((card) => card.id)).toContain(mineId)
    expect(byKey('joined').map((card) => card.id)).toContain(other.projectId)
    expect(byKey('followed').map((card) => card.id)).toContain(watched.projectId)
  })

  it('看板上看得到自己的草稿', async () => {
    const { owner, projectId } = await newProject('草稿也在看板上')
    const groups = await getBoard(database, owner)
    const initiated = groups.find((group) => group.key === 'initiated')?.cards ?? []
    expect(initiated.map((card) => card.id)).toContain(projectId)
    expect(initiated.find((card) => card.id === projectId)?.stage).toBe('draft')
  })

  it('没参与任何项目的人，看板是空的', async () => {
    const nobody = await newPerson()
    const groups = await getBoard(database, nobody)
    expect(groups.every((group) => group.cards.length === 0)).toBe(true)
  })
})
