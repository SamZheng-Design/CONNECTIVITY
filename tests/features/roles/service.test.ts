/**
 * 参与的实测：谁承担了哪个角色。数据库是 wrangler 在本机启动的真实 D1。
 *
 * 这一份守着三件事：
 *   R1  条款挂在角色上，人挂在参与上。所以角色可以先于人存在——
 *       线下谈好 → 管理人填条款出合同 → 对方再注册登录签字，这条路要走得通。
 *   R2  同一个角色由几方分担时按份数线性换算，各份之和严格等于总额。
 *   R3  一个主体兼几个角色，分开算、分开列行。房东同时当投资人是允许的，
 *       但不能合并成一行——合并了就看不出哪部分是租金、哪部分是投资回报。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertQuantityStatement, insertRoleStatement } from '../../../src/features/model/repo'
import { createProject } from '../../../src/features/projects'
import {
  addParticipation,
  getModelWithParticipations,
  getParticipations,
  removeParticipation,
  setParticipationUnits
} from '../../../src/features/roles'
import { newId } from '../../../src/platform/crypto'
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv

let tick = 0
function operation(): Operation {
  tick += 1
  return { requestId: `roles-req-${tick}`, now: new Date(Date.UTC(2026, 11, 19, 0, tick, 0)) }
}

let phoneCounter = 0
async function newPerson(): Promise<Viewer> {
  phoneCounter += 1
  return viewerFor(env, await signIn(env, `135${String(phoneCounter).padStart(8, '0')}`))
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

/** 建一个空项目，返回编号和发起方。 */
async function newProject(name: string): Promise<{ projectId: string; owner: Viewer }> {
  const owner = await newPerson()
  const result = await createProject(
    database,
    owner,
    { name, summary: `${name} 的一句话`, background: '' },
    operation()
  )
  expect(result.status).toBe('done')
  return { projectId: result.status === 'done' ? result.id : '', owner }
}

/** 往项目里加一个角色，返回角色编号。条款挂在角色上，这一步不涉及任何人。 */
async function addRole(
  projectId: string,
  role: {
    name: string
    stage: 'cost' | 'distribution'
    reward: 'fixed' | 'share_of_base' | 'residual'
    amountCents?: number | null
    perMille?: number | null
    base?: 'revenue' | 'profit' | 'distributable' | null
    weight?: number | null
    priority?: number
  }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: role.name,
      category: 'capital',
      stage: role.stage,
      reward: role.reward,
      amountCents: role.amountCents ?? null,
      perMille: role.perMille ?? null,
      base: role.base ?? null,
      weight: role.weight ?? null,
      priority: role.priority ?? 30,
      contribution: '',
      benefit: '',
      basis: '',
      origin: 'added',
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
    })
  ])
  const row = await database
    .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
    .bind(projectId, role.name)
    .first<{ id: string }>()
  return row?.id ?? ''
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('角色可以先于人存在（R1）', () => {
  it('角色建好、还没有人承担时，参与是空的，但参与账照样算得出来', async () => {
    const { projectId } = await newProject('条款先定')
    await addRole(projectId, { name: '房东', stage: 'cost', reward: 'fixed', amountCents: yuan(129_600) })

    expect(await getParticipations(database, projectId)).toEqual([])

    const model = (await getModelWithParticipations(database, projectId)).model
    // 账算得出来，只是这一行记着「还没有人承担」。
    expect(model.participation.unclaimedRoles).toEqual(['房东'])
    expect(model.participation.costStageCents).toBe(yuan(129_600))
  })

  it('人到了之后接上，同一个角色、同一笔钱，只是记到了名下', async () => {
    const { projectId, owner } = await newProject('人后到')
    const roleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(129_600)
    })
    const landlord = await newPerson()

    const result = await addParticipation(
      database,
      owner,
      projectId,
      {
        roleId,
        subjectId: landlord.acting.id,
        subjectName: landlord.acting.name,
        roleName: '房东',
        units: 1,
        note: '线下谈定'
      },
      operation()
    )
    expect(result.status).toBe('done')

    const model = (await getModelWithParticipations(database, projectId)).model
    expect(model.participation.unclaimedRoles).toEqual([])
    const line = model.participation.lines.find((item) => item.roleName === '房东')
    expect(line?.subjectId).toBe(landlord.acting.id)
    expect(line?.amountCents).toBe(yuan(129_600))
  })
})

describe('同一个角色由几方分担，按份数线性换算（R2）', () => {
  it('两方各担一半，各拿一半', async () => {
    const { projectId, owner } = await newProject('两方平分')
    const roleId = await addRole(projectId, {
      name: '投资人',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(100_000)
    })
    for (const name of ['甲', '乙']) {
      const subject = await newPerson()
      expect(
        (
          await addParticipation(
            database,
            owner,
            projectId,
            {
              roleId,
              subjectId: subject.acting.id,
              subjectName: `${name}方`,
              roleName: '投资人',
              units: 1,
              note: ''
            },
            operation()
          )
        ).status
      ).toBe('done')
    }

    const model = (await getModelWithParticipations(database, projectId)).model
    const lines = model.participation.lines.filter((item) => item.roleName === '投资人')
    expect(lines).toHaveLength(2)
    expect(lines.map((item) => item.amountCents)).toEqual([yuan(50_000), yuan(50_000)])
  })

  it('按出资额分份数：投 20 万和投 60 万，单位条件完全一样', async () => {
    const { projectId, owner } = await newProject('按出资额')
    const roleId = await addRole(projectId, {
      name: '投资人',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(80_000)
    })
    for (const [name, units] of [
      ['小股东', 20],
      ['大股东', 60]
    ] as const) {
      const subject = await newPerson()
      expect(
        (
          await addParticipation(
            database,
            owner,
            projectId,
            { roleId, subjectId: subject.acting.id, subjectName: name, roleName: '投资人', units, note: '' },
            operation()
          )
        ).status
      ).toBe('done')
    }

    const model = (await getModelWithParticipations(database, projectId)).model
    const lines = model.participation.lines.filter((item) => item.roleName === '投资人')
    // 20 : 60 = 1 : 3，所以是 2 万和 6 万。单位条件一样，不因为谁出得多就另给条件。
    expect(lines.map((item) => item.amountCents)).toEqual([yuan(20_000), yuan(60_000)])
  })

  it('分不尽的时候各份之和仍然严格等于总额（R7）', async () => {
    const { projectId, owner } = await newProject('分不尽')
    const roleId = await addRole(projectId, {
      name: '合伙人',
      stage: 'cost',
      reward: 'fixed',
      amountCents: 100
    })
    for (let index = 0; index < 3; index += 1) {
      const subject = await newPerson()
      expect(
        (
          await addParticipation(
            database,
            owner,
            projectId,
            {
              roleId,
              subjectId: subject.acting.id,
              subjectName: `第${index + 1}位`,
              roleName: '合伙人',
              units: 1,
              note: ''
            },
            operation()
          )
        ).status
      ).toBe('done')
    }

    const model = (await getModelWithParticipations(database, projectId)).model
    const lines = model.participation.lines.filter((item) => item.roleName === '合伙人')
    expect(lines.map((item) => item.amountCents)).toEqual([34, 33, 33])
    expect(lines.reduce((sum, item) => sum + item.amountCents, 0)).toBe(100)
  })

  it('同一个人在同一个角色上只占一行，重复加会被挡住', async () => {
    const { projectId, owner } = await newProject('不许占两行')
    const roleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    const landlord = await newPerson()
    const input = {
      roleId,
      subjectId: landlord.acting.id,
      subjectName: landlord.acting.name,
      roleName: '房东',
      units: 1,
      note: ''
    }
    expect((await addParticipation(database, owner, projectId, input, operation())).status).toBe('done')
    // 第二次撞唯一约束，返回 duplicate，而不是悄悄多一行、也不是覆盖掉原来那行。
    expect((await addParticipation(database, owner, projectId, input, operation())).status).toBe('duplicate')
    expect(await getParticipations(database, projectId)).toHaveLength(1)
  })
})

describe('一个主体兼几个角色，分开算、分开列行（R3）', () => {
  it('房东同时当投资人：两条参与，分账单上两行，钱也分得开', async () => {
    const { projectId, owner } = await newProject('房东也是投资人')

    // 这正是 Sam 举的那个情景：固定租金谈成「固定 8 万 + 营收分成」，
    // 相当于房东把降下来的那部分当成投资，换一份分成。
    await database.batch([
      insertQuantityStatement(database, projectId, {
        key: 'courts',
        label: '场地数',
        unit: '片',
        baseValue: 4,
        currentValue: 4,
        position: 0
      })
    ])
    const rentRoleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(80_000),
      priority: 10
    })
    const investorRoleId = await addRole(projectId, {
      name: '投资人',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(30_000),
      priority: 20
    })

    const landlord = await newPerson()
    for (const [roleId, roleName] of [
      [rentRoleId, '房东'],
      [investorRoleId, '投资人']
    ] as const) {
      expect(
        (
          await addParticipation(
            database,
            owner,
            projectId,
            {
              roleId,
              subjectId: landlord.acting.id,
              subjectName: '建邺物业',
              roleName,
              units: 1,
              note: ''
            },
            operation()
          )
        ).status
      ).toBe('done')
    }

    const model = (await getModelWithParticipations(database, projectId)).model
    const mine = model.participation.lines.filter((item) => item.subjectId === landlord.acting.id)
    // 同一个主体，两行，**不合并**：合并了就看不出哪部分是租金、哪部分是投资回报，
    // 签约时也说不清签的是哪一份。
    expect(mine).toHaveLength(2)
    expect(mine.map((item) => item.roleName)).toEqual(['房东', '投资人'])
    expect(mine.map((item) => item.amountCents)).toEqual([yuan(80_000), yuan(30_000)])
  })

  it('兼任是允许的：唯一约束管的是「同一角色」，不是「同一项目」', async () => {
    const { projectId, owner } = await newProject('兼任是允许的')
    const first = await addRole(projectId, {
      name: '教练',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000),
      priority: 10
    })
    const second = await addRole(projectId, {
      name: '运营',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(2000),
      priority: 20
    })
    const person = await newPerson()
    for (const [roleId, roleName] of [
      [first, '教练'],
      [second, '运营']
    ] as const) {
      expect(
        (
          await addParticipation(
            database,
            owner,
            projectId,
            { roleId, subjectId: person.acting.id, subjectName: '王教练', roleName, units: 1, note: '' },
            operation()
          )
        ).status
      ).toBe('done')
    }
    expect(await getParticipations(database, projectId)).toHaveLength(2)
  })
})

describe('改份数和去掉人', () => {
  it('改了份数，参与账跟着变', async () => {
    const { projectId, owner } = await newProject('改份数')
    const roleId = await addRole(projectId, {
      name: '投资人',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(90_000)
    })
    const ids: string[] = []
    for (const name of ['甲', '乙']) {
      const subject = await newPerson()
      await addParticipation(
        database,
        owner,
        projectId,
        { roleId, subjectId: subject.acting.id, subjectName: name, roleName: '投资人', units: 1, note: '' },
        operation()
      )
    }
    const before = await getParticipations(database, projectId)
    ids.push(...before.map((item) => item.id))
    expect(
      (await getModelWithParticipations(database, projectId)).model.participation.lines[0]?.amountCents
    ).toBe(yuan(45_000))

    // 甲追加到 2 份：2 : 1，所以 6 万和 3 万。
    expect(
      (await setParticipationUnits(database, owner, projectId, ids[0] ?? '', 2, operation())).status
    ).toBe('done')
    const after = (await getModelWithParticipations(database, projectId)).model
    expect(after.participation.lines.map((item) => item.amountCents)).toEqual([yuan(60_000), yuan(30_000)])
  })

  it('把人去掉之后角色还在，只是又变成「还没有人承担」', async () => {
    const { projectId, owner } = await newProject('去掉人')
    const roleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    const landlord = await newPerson()
    await addParticipation(
      database,
      owner,
      projectId,
      {
        roleId,
        subjectId: landlord.acting.id,
        subjectName: '建邺物业',
        roleName: '房东',
        units: 1,
        note: ''
      },
      operation()
    )
    const [participation] = await getParticipations(database, projectId)
    expect(
      (await removeParticipation(database, owner, projectId, participation?.id ?? '', operation())).status
    ).toBe('done')

    expect(await getParticipations(database, projectId)).toEqual([])
    const model = (await getModelWithParticipations(database, projectId)).model
    // 角色没被删掉，条款还在，只是没人承担。
    expect(model.roles.map((item) => item.name)).toEqual(['房东'])
    expect(model.participation.unclaimedRoles).toEqual(['房东'])
  })
})

describe('写不进去的几种情况', () => {
  const GONE = '00000000-0000-4000-8000-000000000000'

  it('角色不存在时报「找不到」，不会凭空写出一行', async () => {
    const { projectId, owner } = await newProject('角色不存在')
    const subject = await newPerson()
    const result = await addParticipation(
      database,
      owner,
      projectId,
      {
        roleId: GONE,
        subjectId: subject.acting.id,
        subjectName: '某方',
        roleName: '某角色',
        units: 1,
        note: ''
      },
      operation()
    )
    expect(result.status).toBe('not_found')
    expect(await getParticipations(database, projectId)).toEqual([])
  })

  it('拿别的项目的角色往这个项目里塞，塞不进去', async () => {
    const first = await newProject('甲项目')
    const second = await newProject('乙项目')
    const roleId = await addRole(first.projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    const subject = await newPerson()
    const result = await addParticipation(
      database,
      second.owner,
      second.projectId,
      { roleId, subjectId: subject.acting.id, subjectName: '某方', roleName: '房东', units: 1, note: '' },
      operation()
    )
    expect(result.status).toBe('not_found')
    expect(await getParticipations(database, second.projectId)).toEqual([])
  })

  it('主体不存在时报「找不到」', async () => {
    const { projectId, owner } = await newProject('主体不存在')
    const roleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    const result = await addParticipation(
      database,
      owner,
      projectId,
      { roleId, subjectId: GONE, subjectName: '查无此人', roleName: '房东', units: 1, note: '' },
      operation()
    )
    expect(result.status).toBe('not_found')
  })

  it('项目终止之后不能再添人、改份数、去掉人', async () => {
    const { projectId, owner } = await newProject('终止之后')
    const roleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    const landlord = await newPerson()
    await addParticipation(
      database,
      owner,
      projectId,
      {
        roleId,
        subjectId: landlord.acting.id,
        subjectName: '建邺物业',
        roleName: '房东',
        units: 1,
        note: ''
      },
      operation()
    )
    const [existing] = await getParticipations(database, projectId)

    // published_at 要一起给：建表的 CHECK 要求「只有草稿的 published_at 为空」。
    await database
      .prepare(
        `UPDATE projects
            SET stage = 'terminated', terminated_reason = '测试用', published_at = '2026-12-19T00:00:00.000Z'
          WHERE id = ?`
      )
      .bind(projectId)
      .run()

    const another = await newPerson()
    expect(
      (
        await addParticipation(
          database,
          owner,
          projectId,
          {
            roleId,
            subjectId: another.acting.id,
            subjectName: '另一方',
            roleName: '房东',
            units: 1,
            note: ''
          },
          operation()
        )
      ).status
    ).toBe('not_found')
    expect(
      (await setParticipationUnits(database, owner, projectId, existing?.id ?? '', 5, operation())).status
    ).toBe('not_found')
    expect(
      (await removeParticipation(database, owner, projectId, existing?.id ?? '', operation())).status
    ).toBe('not_found')

    // 原来那一行还在，没被动过。
    expect(await getParticipations(database, projectId)).toHaveLength(1)
  })

  it('改一条不存在的参与，报「找不到」', async () => {
    const { projectId, owner } = await newProject('改不存在的')
    expect((await setParticipationUnits(database, owner, projectId, newId(), 2, operation())).status).toBe(
      'not_found'
    )
    expect((await removeParticipation(database, owner, projectId, newId(), operation())).status).toBe(
      'not_found'
    )
  })
})

describe('留痕', () => {
  it('加人会写操作记录和项目动态：这是一次写入，不是只读', async () => {
    const { projectId, owner } = await newProject('留痕')
    const roleId = await addRole(projectId, {
      name: '房东',
      stage: 'cost',
      reward: 'fixed',
      amountCents: yuan(1000)
    })
    const landlord = await newPerson()
    await addParticipation(
      database,
      owner,
      projectId,
      {
        roleId,
        subjectId: landlord.acting.id,
        subjectName: '建邺物业',
        roleName: '房东',
        units: 1,
        note: '线下谈定'
      },
      operation()
    )

    const audit = await database
      .prepare(
        `SELECT COUNT(*) AS n FROM audit_logs WHERE target_id = ? AND action = 'project.participation.add'`
      )
      .bind(projectId)
      .first<{ n: number }>()
    expect(audit?.n).toBe(1)

    const event = await database
      .prepare(
        `SELECT summary FROM project_events WHERE project_id = ? AND kind = 'project.participation.added'`
      )
      .bind(projectId)
      .first<{ summary: string }>()
    expect(event?.summary).toContain('建邺物业')
    expect(event?.summary).toContain('房东')
  })
})
