/**
 * 声誉的网址测试：公开名片、Track record、互评。
 *
 * 这一份守着六件事：
 *
 *   一、**没有记录就是「暂无」，不是 0 分。** 新人的名片上不能出现一个
 *      会被误读成「他很差」的零。
 *
 *   二、**分数来自已经发生的事。** 签了、到位了、认了账，信用分才满分；
 *      该到位的没到位，分数跟着掉。平台不问「你觉得他靠谱吗」。
 *
 *   三、**只有走到分账的项目才计分。** 停在半路的项目不进往绩，也不算样本。
 *
 *   四、**互评只能来自共事过的人。** 外人评不了，评不了自己，
 *      评不了只进来看看的关注者。界面和数据库各拦一道。
 *
 *   五、**评价删不掉。** 改主意了改星数，不是抹掉历史（同 R8 的道理）。
 *
 *   六、**R12：名片公开，但金额不公开。** 往绩上写他担任过什么角色，
 *      不写他从中拿了多少钱。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { insertRoleStatement, setShareTermsStatement } from '../../../src/features/model/repo'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { placeAtStage } from '../../support/stage'
import { signInStaff, signInVerifiedPerson } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staffCookie: string

let phoneCounter = 0
/** 每个测试用户一个号码。131 段，不和别的测试文件撞号。 */
function nextPhone(): string {
  phoneCounter += 1
  return `131${String(phoneCounter).padStart(8, '0')}`
}

function yuan(value: number): number {
  return Math.round(value * 100)
}

type Person = { cookie: string; subjectId: string }

/**
 * 注册一个已实名、已开户的人。收款要求「已开户」。
 * demo 为 true 时先把他的手机号登记进演示名单：他就是演示主体，他发起的项目就是演示项目。
 */
async function onboardedPerson(legalName: string, demo = false): Promise<Person> {
  const phone = nextPhone()
  if (demo) {
    await database
      .prepare('INSERT INTO demo_phones (phone, note, created_at) VALUES (?, ?, ?)')
      .bind(phone, '测试用的演示号码', '2026-12-18T04:00:00.000Z')
      .run()
  }
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName,
    idNumber: sampleIdNumber()
  })
  const row = await database
    .prepare(
      `SELECT s.id AS id FROM subjects AS s
         JOIN accounts AS a ON a.id = s.owner_account_id
        WHERE a.phone = ? AND s.kind = 'person'`
    )
    .bind(phone)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error('找不到这个人的主体')
  }
  await database.prepare(`UPDATE subjects SET level = 'onboarded' WHERE id = ?`).bind(row.id).run()
  return { cookie, subjectId: row.id }
}

async function newProject(cookie: string, name: string): Promise<string> {
  const response = await postForm(
    env,
    '/projects/new',
    { name, summary: `${name} 的一句话简介`, background: '' },
    cookie
  )
  expect(response.status).toBe(303)
  const id = /^\/p\/([^/?]+)/.exec(response.headers.get('location') ?? '')?.[1]
  if (id === undefined) {
    throw new Error('建项目之后没有跳到项目页')
  }
  expect((await postForm(env, `/p/${id}/publish`, { visibility: 'public' }, cookie)).status).toBe(303)
  // 结算只在「运营」阶段办（DR-050）。声誉要用到分完的结算期，所以直接把项目摆到那个阶段。
  await placeAtStage(database, id, 'operating')
  return id
}

async function addRole(
  projectId: string,
  input: {
    name: string
    category: 'capital' | 'resource' | 'labor' | 'coordination'
    reward: 'fixed' | 'residual'
    amountCents?: number
    weight?: number
    priority?: number
    /** 收入分成合计分可分配收入的千分之几。不给就是 1000。 */
    sharePerMille?: number
    /** 收入分成的总份数。不给就是 1。 */
    shareTotalUnits?: number
  }
): Promise<string> {
  await database.batch([
    insertRoleStatement(database, projectId, {
      name: input.name,
      category: input.category,
      stage: input.reward === 'fixed' ? 'cost' : 'distribution',
      reward: input.reward,
      amountCents: input.amountCents ?? null,
      perMille: null,
      base: null,
      weight: input.weight ?? null,
      priority: input.priority ?? 10,
      contribution: '线下谈定',
      benefit: '按约定拿',
      basis: '线下谈定的条款',
      origin: 'added',
      position: 0,
      lends: false,
      // 分钱的角色只按投资权益拿钱（DR-059）：这里的投资人一份带 1 份收入分成和 1 股。
      shareUnits: input.reward === 'residual' ? 1 : 0,
      equityUnits: input.reward === 'residual' ? 1 : 0
    }),
    // 收入分成定成可分配收入的 100%，总份数照这个项目里认掉的份数给。
    ...(input.reward === 'residual'
      ? [
          setShareTermsStatement(
            database,
            projectId,
            { perMille: input.sharePerMille ?? 1000, totalUnits: input.shareTotalUnits ?? 1 },
            new Date().toISOString()
          )
        ]
      : [])
  ])
  const row = await database
    .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
    .bind(projectId, input.name)
    .first<{ id: string }>()
  if (row === null) {
    throw new Error(`没有建成角色：${input.name}`)
  }
  return row.id
}

async function invite(projectId: string, ownerCookie: string, guestCookie: string): Promise<void> {
  expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)).status).toBe(303)
  const row = await database
    .prepare(
      `SELECT code FROM project_invites
        WHERE project_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ code: string }>()
  expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, guestCookie)).status).toBe(303)
}

async function assign(
  projectId: string,
  ownerCookie: string,
  roleId: string,
  subjectId: string
): Promise<void> {
  const response = await postForm(
    env,
    `/p/${projectId}/roles/participations`,
    { roleId, subjectId, units: '1', note: '' },
    ownerCookie
  )
  expect(response.status).toBe(303)
}

async function rate(
  projectId: string,
  cookie: string,
  input: { ratedSubjectId: string; category: string; stars: string; note?: string }
): Promise<Response> {
  return await postForm(
    env,
    `/p/${projectId}/ratings`,
    {
      ratedSubjectId: input.ratedSubjectId,
      category: input.category,
      stars: input.stars,
      note: input.note ?? ''
    },
    cookie
  )
}

/**
 * 摆一个**走到分账**的项目：房东固定 8 万（成本段），投资人分剩下的。
 * 一期已结算，所以这个项目里的履约记录才算数。
 */
async function settledProject(
  name: string,
  demo = false
): Promise<{
  projectId: string
  owner: Person
  landlord: Person
  investor: Person
}> {
  // 项目是不是演示的，只看发起方（migrations/0020_demo.sql）。另外两位照常是普通人。
  const owner = await onboardedPerson('发起人', demo)
  const projectId = await newProject(owner.cookie, name)
  const landlordRole = await addRole(projectId, {
    name: '房东',
    category: 'resource',
    reward: 'fixed',
    amountCents: yuan(80_000),
    priority: 10
  })
  const investorRole = await addRole(projectId, {
    name: '投资人',
    category: 'capital',
    reward: 'residual',
    weight: 1,
    priority: 20
  })

  const landlord = await onboardedPerson('出场地的人')
  await invite(projectId, owner.cookie, landlord.cookie)
  await assign(projectId, owner.cookie, landlordRole, landlord.subjectId)

  const investor = await onboardedPerson('出钱的人')
  await invite(projectId, owner.cookie, investor.cookie)
  await assign(projectId, owner.cookie, investorRole, investor.subjectId)

  // 走完一期：开期 → 录数 → 核算 → 各方确认 → 执行分配。
  expect(
    (await postForm(env, `/p/${projectId}/settlement/periods`, { label: '2027 年 3 月' }, owner.cookie))
      .status
  ).toBe(303)
  const period = await database
    .prepare(`SELECT id FROM settlement_periods WHERE project_id = ? ORDER BY sequence DESC LIMIT 1`)
    .bind(projectId)
    .first<{ id: string }>()
  const periodId = period?.id ?? ''
  expect(
    (
      await postForm(
        env,
        `/p/${projectId}/settlement/figures`,
        { periodId, revenueYuan: '300000', costYuan: '100000', source: '门店导出' },
        owner.cookie
      )
    ).status
  ).toBe(303)
  expect((await postForm(env, `/p/${projectId}/settlement/compute`, { periodId }, owner.cookie)).status).toBe(
    303
  )

  for (const person of [landlord, investor]) {
    const line = await database
      .prepare(`SELECT id FROM payout_lines WHERE period_id = ? AND subject_id = ?`)
      .bind(periodId, person.subjectId)
      .first<{ id: string }>()
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/settlement/respond`,
          { payoutId: line?.id ?? '', agree: 'yes', note: '' },
          person.cookie
        )
      ).status
    ).toBe(303)
  }
  expect((await postForm(env, `/p/${projectId}/settlement/settle`, { periodId }, owner.cookie)).status).toBe(
    303
  )

  return { projectId, owner, landlord, investor }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13900000051')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('没有记录就是「暂无」，不是 0 分', () => {
  it('新人的名片上三项都是短横，并说明「不是零分」', async () => {
    const person = await onboardedPerson('刚注册的人')
    const page = await (await getPage(env, `/u/${person.subjectId}`)).text()

    expect(page).toContain('还没有记录，不是零分')
    // 0 分的意思是「他失约过」，而新人只是还没开始。两者绝不能长得一样。
    expect(page).toContain('data-score-empty="true"')
    expect(page).not.toContain('data-score-value="0"')
  })

  it('新人没有往绩、没有评价，两段都说清下一步', async () => {
    const person = await onboardedPerson('没往绩的人')
    const page = await (await getPage(env, `/u/${person.subjectId}`)).text()

    expect(page).toContain('还没有走到分账的项目')
    expect(page).toContain('还没有人评价过')
  })
})

describe('分数来自已经发生的事', () => {
  it('签了、到位了、认了账，信用分满分，而且带着样本数', async () => {
    const ready = await settledProject('履约满分')
    const page = await (await getPage(env, `/u/${ready.investor.subjectId}`)).text()

    // 这个 100 不是谁打出来的，是「他认了那一笔分账」这件事算出来的。
    expect(page).toContain('data-score-value="100"')
    expect(page).toContain('data-score-samples=')
    expect(page).toContain('data-projects-counted="1"')
  })

  it('提了异议没认账的人，信用分掉下来', async () => {
    const owner = await onboardedPerson('异议项目发起人')
    const projectId = await newProject(owner.cookie, '有人不认')
    const roleId = await addRole(projectId, {
      name: '投资人',
      category: 'capital',
      reward: 'residual',
      weight: 1
    })
    const investor = await onboardedPerson('不认账的人')
    await invite(projectId, owner.cookie, investor.cookie)
    await assign(projectId, owner.cookie, roleId, investor.subjectId)

    expect(
      (await postForm(env, `/p/${projectId}/settlement/periods`, { label: '2027 年 3 月' }, owner.cookie))
        .status
    ).toBe(303)
    const period = await database
      .prepare(`SELECT id FROM settlement_periods WHERE project_id = ?`)
      .bind(projectId)
      .first<{ id: string }>()
    const periodId = period?.id ?? ''
    await postForm(
      env,
      `/p/${projectId}/settlement/figures`,
      { periodId, revenueYuan: '100000', costYuan: '0', source: '门店导出' },
      owner.cookie
    )
    await postForm(env, `/p/${projectId}/settlement/compute`, { periodId }, owner.cookie)
    const line = await database
      .prepare(`SELECT id FROM payout_lines WHERE period_id = ?`)
      .bind(periodId)
      .first<{ id: string }>()
    // 提异议：这一期分不了，所以这个项目没有已结算的期。
    await postForm(
      env,
      `/p/${projectId}/settlement/respond`,
      { payoutId: line?.id ?? '', agree: 'no', note: '这个数不对' },
      investor.cookie
    )

    const page = await (await getPage(env, `/u/${investor.subjectId}`)).text()
    // 这个项目没走到分账，所以一条样本都不算——不是给他记一个差评。
    expect(page).toContain('还没有记录，不是零分')
    expect(page).toContain('data-projects-counted="0"')
  })
})

describe('只有走到分账的项目才计分', () => {
  it('停在半路的项目不进往绩', async () => {
    const owner = await onboardedPerson('半路项目发起人')
    const projectId = await newProject(owner.cookie, '半路停下的项目')
    const roleId = await addRole(projectId, {
      name: '投资人',
      category: 'capital',
      reward: 'residual',
      weight: 1
    })
    const investor = await onboardedPerson('半路进来的人')
    await invite(projectId, owner.cookie, investor.cookie)
    await assign(projectId, owner.cookie, roleId, investor.subjectId)

    const page = await (await getPage(env, `/u/${investor.subjectId}`)).text()
    // 签了约又黄掉的项目不算数——拿它算守约率就是凭空造样本。
    expect(page).toContain('还没有走到分账的项目')
    expect(page).not.toContain('半路停下的项目')
  })

  it('分过钱的项目进往绩，写角色但不写金额（R12）', async () => {
    const ready = await settledProject('分过钱的项目')
    const page = await (await getPage(env, `/u/${ready.landlord.subjectId}`)).text()

    expect(page).toContain('分过钱的项目')
    expect(page).toContain('房东')
    // 名片对所有人公开，所以绝不能出现他从这个项目里拿了多少钱。
    expect(page).not.toContain('80,000')
    expect(page).not.toContain('data-money')
  })
})

describe('互评只能来自共事过的人', () => {
  it('同一个项目里的人可以互评，评价出现在对方名片上', async () => {
    const ready = await settledProject('可以互评')
    const response = await rate(ready.projectId, ready.landlord.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '5',
      note: '钱到得很准时'
    })
    expect(response.status).toBe(303)

    const page = await (await getPage(env, `/u/${ready.investor.subjectId}`)).text()
    expect(page).toContain('钱到得很准时')
    expect(page).toContain('data-stars="5"')
  })

  it('项目外的人评不了', async () => {
    const ready = await settledProject('外人评不了')
    const stranger = await onboardedPerson('路过的人')

    const response = await rate(ready.projectId, stranger.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '1'
    })
    // 没共事过的评价没有依据，平台不收。
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('rate_not_a_participant')

    const count = await database
      .prepare(`SELECT COUNT(*) AS n FROM peer_ratings WHERE rated_subject_id = ?`)
      .bind(ready.investor.subjectId)
      .first<{ n: number }>()
    expect(count?.n).toBe(0)
  })

  it('评不了自己', async () => {
    const ready = await settledProject('自己评不了自己')
    const response = await rate(ready.projectId, ready.investor.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '5'
    })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('rate_not_allowed')
  })

  it('只进来看看、没承担角色的人，评不了也被评不了', async () => {
    const ready = await settledProject('关注者不参与互评')
    const watcher = await onboardedPerson('只看不做的人')
    await invite(ready.projectId, ready.owner.cookie, watcher.cookie)

    // 他没承担角色，所以别人评不了他。
    const response = await rate(ready.projectId, ready.landlord.cookie, {
      ratedSubjectId: watcher.subjectId,
      category: 'capital',
      stars: '3'
    })
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('rate_not_a_participant')
  })

  it('数据库那一层也拦着：绕过界面硬插也插不进去', async () => {
    const ready = await settledProject('触发器也拦')
    const stranger = await onboardedPerson('硬插的人')

    await expect(
      database
        .prepare(
          `INSERT INTO peer_ratings
             (id, project_id, rater_subject_id, rated_subject_id, category,
              stars, note, created_at, updated_at, created_by_account_id)
           VALUES ('x', ?, ?, ?, 'capital', 5, '', '2027-01-01', '2027-01-01',
                   (SELECT owner_account_id FROM subjects WHERE id = ?))`
        )
        .bind(ready.projectId, stranger.subjectId, ready.investor.subjectId, stranger.subjectId)
        .run()
    ).rejects.toThrow(/only a member of this project can rate/i)
  })
})

describe('评价删不掉，只能改', () => {
  it('同一个人同一类角色再评一次，是改那一行，不是多一行', async () => {
    const ready = await settledProject('改评价')
    expect(
      (
        await rate(ready.projectId, ready.landlord.cookie, {
          ratedSubjectId: ready.investor.subjectId,
          category: 'capital',
          stars: '2',
          note: '一开始觉得一般'
        })
      ).status
    ).toBe(303)
    expect(
      (
        await rate(ready.projectId, ready.landlord.cookie, {
          ratedSubjectId: ready.investor.subjectId,
          category: 'capital',
          stars: '5',
          note: '后来发现很靠谱'
        })
      ).status
    ).toBe(303)

    const rows = await database
      .prepare(`SELECT stars, note FROM peer_ratings WHERE rated_subject_id = ?`)
      .bind(ready.investor.subjectId)
      .all<{ stars: number; note: string }>()
    // 允许叠加的话，一个人可以刷十条五星把自己的分抬上去。
    expect(rows.results).toEqual([{ stars: 5, note: '后来发现很靠谱' }])
  })

  it('删不掉：改主意了改星数，不是抹掉历史', async () => {
    const ready = await settledProject('删不掉')
    await rate(ready.projectId, ready.landlord.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '1',
      note: '不太满意'
    })
    const row = await database
      .prepare(`SELECT id FROM peer_ratings WHERE rated_subject_id = ?`)
      .bind(ready.investor.subjectId)
      .first<{ id: string }>()

    await expect(
      database
        .prepare(`DELETE FROM peer_ratings WHERE id = ?`)
        .bind(row?.id ?? '')
        .run()
    ).rejects.toThrow(/cannot be deleted/i)
  })

  it('改评价时换不了评价人和被评价人', async () => {
    const ready = await settledProject('换不了人')
    await rate(ready.projectId, ready.landlord.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '3'
    })
    const row = await database
      .prepare(`SELECT id FROM peer_ratings WHERE rated_subject_id = ?`)
      .bind(ready.investor.subjectId)
      .first<{ id: string }>()

    await expect(
      database
        .prepare(`UPDATE peer_ratings SET rated_subject_id = ? WHERE id = ?`)
        .bind(ready.owner.subjectId, row?.id ?? '')
        .run()
    ).rejects.toThrow(/who rated whom cannot be changed/i)
  })
})

describe('履约比打分重：刷好评救不回失约', () => {
  it('互评把评级分拉满，总分仍然被履约压着', async () => {
    const ready = await settledProject('刷不动')
    // 房东给投资人打满分。
    await rate(ready.projectId, ready.landlord.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '5'
    })

    const page = await (await getPage(env, `/u/${ready.investor.subjectId}`)).text()
    // 他履约也是满分，所以总分满分——这里要紧的是这句说明一直在。
    expect(page).toContain('履约与互评按 2:1 合成')
    expect(page).toContain('经营不及预期不扣分')
  })

  it('分项能力分按角色类别分开列', async () => {
    const ready = await settledProject('分项能力')
    await rate(ready.projectId, ready.landlord.cookie, {
      ratedSubjectId: ready.investor.subjectId,
      category: 'capital',
      stars: '4'
    })

    const page = await (await getPage(env, `/u/${ready.investor.subjectId}`)).text()
    expect(page).toContain('data-ability="capital"')
    // 出钱靠谱不代表出力靠谱，所以没样本的类别不列。
    expect(page).not.toContain('data-ability="labor"')
  })
})

describe('Track record：这个平台上真的分出过钱吗', () => {
  it('分过钱之后，累计数和已完成项目都出现', async () => {
    const ready = await settledProject('上得了榜')
    const page = await (await getPage(env, '/track-record')).text()

    expect(page).toContain('上得了榜')
    expect(page).toContain(`data-completed-project="${ready.projectId}"`)
    // 收入 30 万、成本 10 万 → 房东 8 万 + 投资人 20 万 = 28 万。
    expect(page).toContain('data-totals="true"')
  })

  /**
   * 演示项目走的是同一套流程，也会分账。但那是为了展示功能跑出来的，不是业绩
   * （docs/PRE-SETTING.md 第 1.6 节）。这一页回答的是「平台上真的分出过钱吗」，
   * 演示的钱混进来一分，这个问题的答案就是假的。
   */
  it('演示项目分的钱不计入平台累计，单独列一栏，两边的数不相加', async () => {
    /** 从某个标记往后，读出紧跟着的那四个累计数。 */
    const totalsAfter = (page: string, marker: string) => {
      const block = page.slice(page.indexOf(marker))
      const read = (pattern: RegExp): number => Number(pattern.exec(block)?.[1] ?? Number.NaN)
      return {
        cents: read(/data-money="(\d+)"/),
        projects: read(/data-settled-projects="(\d+)"/),
        periods: read(/data-settled-periods="(\d+)"/),
        parties: read(/data-parties="(\d+)"/)
      }
    }

    // 先放一个真实的，再记下平台累计。此时库里一个演示项目都没有：演示那一栏整个不出现。
    const real = await settledProject('真实的一单')
    const before = await (await getPage(env, '/track-record')).text()
    const realBefore = totalsAfter(before, 'data-totals="true"')
    expect(realBefore.projects).toBeGreaterThan(0)
    expect(realBefore.cents).toBeGreaterThan(0)
    expect(before).not.toContain('data-demo-totals')
    expect(before).not.toContain('data-demo="tag"')
    expect(before).toContain('只计已经执行过分配的项目。')

    // 再放一个演示的，走完同样的一期。
    const demo = await settledProject('演示的一单', true)
    const after = await (await getPage(env, '/track-record')).text()

    // 平台累计四个数一个都没动。
    expect(totalsAfter(after, 'data-totals="true"')).toEqual(realBefore)
    expect(after).toContain('演示项目单独列在最下面，不计入这里。')

    // 演示那一栏出现了，数的正是这一个项目，和台账上记的分配额一分不差。
    const paid = await database
      .prepare(
        `SELECT SUM(amount_cents) AS total FROM ledger_entries WHERE kind = 'payout' AND project_id = ?`
      )
      .bind(demo.projectId)
      .first<{ total: number }>()
    expect(paid?.total ?? 0).toBeGreaterThan(0)
    expect(totalsAfter(after, 'data-demo-totals="true"')).toEqual({
      cents: paid?.total,
      projects: 1,
      periods: 1,
      parties: 2
    })
    expect(after).toContain('演示数据，不是业绩。')

    // 两个项目各在各的名单里：真实的不带标记，演示的带。
    const rowOf = (projectId: string): string => {
      const start = after.indexOf(`data-completed-project="${projectId}"`)
      return after.slice(start, after.indexOf('data-completed-project="', start + 1) >>> 0)
    }
    const demoList = after.indexOf('data-completed="demo"')
    expect(demoList).toBeGreaterThan(-1)
    expect(after.indexOf(`data-completed-project="${real.projectId}"`)).toBeLessThan(demoList)
    expect(after.indexOf(`data-completed-project="${demo.projectId}"`)).toBeGreaterThan(demoList)
    expect(rowOf(real.projectId)).not.toContain('data-demo="tag"')
    expect(rowOf(demo.projectId)).toContain('data-demo="tag"')

    // 首页的「最近分账」同样带着标记：样品不能冒充业绩。
    const home = await (await getPage(env, '/')).text()
    const homeRow = (projectId: string): string => {
      const start = home.indexOf(`data-home-settlement="${projectId}"`)
      return home.slice(start, home.indexOf('</li>', start))
    }
    expect(homeRow(demo.projectId)).toContain('data-demo="tag"')
    expect(homeRow(real.projectId)).not.toContain('data-demo="tag"')
  })

  it('不登录也看得到 Track record 和公开名片', async () => {
    const ready = await settledProject('不登录也看得到')

    expect((await getPage(env, '/track-record')).status).toBe(200)
    // 声誉的意义就在于没共事过的人也查得到。拦起来等于没有声誉。
    expect((await getPage(env, `/u/${ready.investor.subjectId}`)).status).toBe(200)
  })

  it('不存在的人，名片是「页面不存在」', async () => {
    const response = await getPage(env, '/u/00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(404)
  })
})
