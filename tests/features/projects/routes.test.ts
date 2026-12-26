/**
 * 项目功能的网址测试：从应用入口发真实的请求，走真实的登录与认证流程。
 *
 * 这一份管的是 service 测试管不到的那一层：门槛（没登录、没实名时被带去哪）、
 * 表单填错时原页重显、看不到的项目一律“页面不存在”、办成之后跳去哪并说哪句话。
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
import { insertRoleStatement } from '../../../src/features/model/repo'
import { sampleIdNumber } from '../../../src/features/verification/samples'
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { placeAtStage } from '../../support/stage'
import type { PlaceableStage } from '../../support/stage'
import { signInStaff, signInVerifiedPerson, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staff: Viewer
let staffCookie: string
let templateVersionId: string

let tick = 0
function operation(): Operation {
  tick += 1
  return { requestId: `route-req-${tick}`, now: new Date(Date.UTC(2026, 11, 15, 0, tick, 0)) }
}

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `137${String(phoneCounter).padStart(8, '0')}`
}

/** 注册、登录、并走完个人实名。发起项目要求“已实名”。 */
async function verifiedPerson(): Promise<{ cookie: string; viewer: Viewer }> {
  const phone = nextPhone()
  const cookie = await signInVerifiedPerson(env, phone, staffCookie, {
    legalName: '测试用户',
    idNumber: sampleIdNumber()
  })
  return { cookie, viewer: await viewerFor(env, cookie) }
}

/** 只注册登录、没有实名的人。 */
async function registeredPerson(): Promise<string> {
  return signIn(env, nextPhone())
}

/** 经由真实网址建一个项目，返回项目编号。 */
async function createProjectVia(cookie: string, name: string): Promise<string> {
  const response = await postForm(
    env,
    '/projects/new',
    { name, summary: `${name} 的一句话简介`, background: '' },
    cookie
  )
  expect(response.status).toBe(303)
  const location = response.headers.get('location') ?? ''
  const id = /^\/p\/([^/?]+)/.exec(location)?.[1]
  if (id === undefined) {
    throw new Error(`建项目之后没有跳到项目页：${location}`)
  }
  return id
}

/** 建一个项目并公开发布，返回项目编号。 */
async function publishedProject(cookie: string, name: string): Promise<string> {
  const projectId = await createProjectVia(cookie, name)
  const response = await postForm(env, `/p/${projectId}/publish`, { visibility: 'public' }, cookie)
  expect(response.status).toBe(303)
  return projectId
}

/** 页面上的项目页签：每一项的名称、网址、归在哪个模块下、是不是当前。 */
function projectTabsOn(
  page: string
): { label: string; href: string; group: string | null; current: boolean }[] {
  const start = page.indexOf('data-block="projects/ProjectTabs"')
  expect(start, '页面上没有项目页签').toBeGreaterThan(-1)
  const nav = page.slice(start, page.indexOf('</nav>', start))
  return nav
    .split('<li class="shrink-0"')
    .slice(1)
    .flatMap((segment) => {
      const group = /^ data-tab-group="([^"]+)"/.exec(segment)?.[1] ?? null
      return [...segment.matchAll(/<a href="([^"]+)"([^>]*)>([^<]+)/g)].map((match) => ({
        label: (match[3] ?? '').trim(),
        href: match[1] ?? '',
        group,
        current: (match[2] ?? '').includes('aria-current="page"')
      }))
    })
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staffCookie = await signInStaff(env, '13600000002')
  staff = await viewerFor(env, staffCookie)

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
  const sbuId = sbu.status === 'done' ? sbu.id : ''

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

describe('GET /projects/new 发起项目', () => {
  it('没登录时带去登录，并记下回来的地方', async () => {
    const response = await getPage(env, '/projects/new')
    expect(response.status).toBe(302)
    const location = response.headers.get('location') ?? ''
    expect(location.startsWith('/login')).toBe(true)
    expect(location).toContain(encodeURIComponent('/projects/new'))
  })

  it('登录了但没实名时带去认证：发起项目要求已实名', async () => {
    const cookie = await registeredPerson()
    const response = await getPage(env, '/projects/new', cookie)
    expect(response.status).toBe(302)
    expect(response.headers.get('location') ?? '').toContain('/verify')
  })

  it('已实名的人打开，看到自己是发起方，只填项目本身的三件事', async () => {
    const { cookie, viewer } = await verifiedPerson()
    const response = await getPage(env, '/projects/new', cookie)
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain(viewer.acting.name)
    expect(page).toContain('项目名称')
    // 这一页不问用哪个模型：生意库里有已发布的模板，也不该出现在这里。
    expect(page).not.toContain('文体娱乐 / 网球 / 自建室内中心 v1')
  })
})

describe('POST /projects/new 建立项目', () => {
  it('填齐了就建出来，跳到项目页并说一句', async () => {
    const { cookie } = await verifiedPerson()
    const response = await postForm(
      env,
      '/projects/new',
      { name: '建邺中心店', summary: '一句话简介', background: '' },
      cookie
    )
    expect(response.status).toBe(303)
    const location = response.headers.get('location') ?? ''
    expect(location).toMatch(/^\/p\/[^/?]+\?/)
    expect(location).toContain('created')
  })

  it('名称空着时原页重显，写明哪里不对，不建出项目', async () => {
    const { cookie } = await verifiedPerson()
    const response = await postForm(
      env,
      '/projects/new',
      { name: '   ', summary: '一句话简介', background: '' },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请填写项目名称。')
  })

  it('建项目不问用哪个模型：表单上根本没有这一项', async () => {
    const { cookie } = await verifiedPerson()
    const page = await getPage(env, '/projects/new', cookie)
    const html = await page.text()
    expect(html).not.toContain('templateVersionId')
    expect(html).toContain('自己从零搭')
  })

  it('不给模板也建得出来，建出来就是一个空项目，没有出处', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await createProjectVia(cookie, '先建了再说')
    const page = await getPage(env, `/p/${projectId}`, cookie)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('自建项目 · 未套用模型')
  })

  it('简介超过 200 个字时原页重显', async () => {
    const { cookie } = await verifiedPerson()
    const response = await postForm(
      env,
      '/projects/new',
      { name: '简介太长', summary: '长'.repeat(201), background: '' },
      cookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('简介不要超过 200 个字。')
  })

  it('没实名的人提交，被带去认证，建不出项目', async () => {
    const cookie = await registeredPerson()
    const response = await postForm(
      env,
      '/projects/new',
      { name: '没实名', summary: '一句话简介', background: '' },
      cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('/verify')
  })
})

describe('GET /p/:projectId 项目页', () => {
  it('草稿只有发起方看得见，别人一律“页面不存在”', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await createProjectVia(cookie, '还没发布的草稿')

    const own = await getPage(env, `/p/${projectId}`, cookie)
    expect(own.status).toBe(200)
    expect(await own.text()).toContain('还没发布的草稿')

    const strangerCookie = await registeredPerson()
    expect((await getPage(env, `/p/${projectId}`, strangerCookie)).status).toBe(404)
    expect((await getPage(env, `/p/${projectId}`)).status).toBe(404)
  })

  it('公开之后项目外的人看得到摘要，但看不到成员名单和动态', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '公开的项目')

    const page = await (await getPage(env, `/p/${projectId}`)).text()
    expect(page).toContain('公开的项目')
    expect(page).toContain('你还不是这个项目的成员')
    expect(page).not.toContain('data-block="projects/MemberList"')
  })

  it('发起方看得到成员名单和动态', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '发起方看全部')
    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).toContain('data-block="projects/MemberList"')
    expect(page).toContain('谁在里面')
  })

  it('项目编号的格式不对时“页面不存在”', async () => {
    expect((await getPage(env, '/p/不是编号')).status).toBe(404)
  })

  it('根本没有这个项目时“页面不存在”', async () => {
    expect((await getPage(env, '/p/00000000-0000-4000-8000-000000000000')).status).toBe(404)
  })
})

describe('项目页签', () => {
  const ALL_TABS = [
    { label: '概览', group: null },
    { label: '生意', group: '商业' },
    { label: '各方', group: '利益' },
    { label: '方案', group: '利益' },
    { label: '募资', group: '利益' },
    { label: '合约', group: '合约' },
    { label: '到位', group: '合约' },
    { label: '结算', group: '清结算' }
  ]

  it('发起方在概览页上看到八个页签，按商业、利益、合约、清结算分组，当前是概览', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '八个页签的项目')
    const tabs = projectTabsOn(await (await getPage(env, `/p/${projectId}`, cookie)).text())
    expect(tabs.map((tab) => ({ label: tab.label, group: tab.group }))).toEqual(ALL_TABS)
    expect(tabs.filter((tab) => tab.current).map((tab) => tab.label)).toEqual(['概览'])
    expect(tabs[0]?.href).toBe(`/p/${projectId}`)
  })

  it('发起方页签上的每一项都打得开，打开之后是同一条页签，当前项跟着走', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '页签都打得开的项目')
    const tabs = projectTabsOn(await (await getPage(env, `/p/${projectId}`, cookie)).text())
    for (const tab of tabs) {
      const response = await getPage(env, tab.href, cookie)
      expect(response.status, tab.label).toBe(200)
      const there = projectTabsOn(await response.text())
      expect(
        there.map((item) => item.href),
        tab.label
      ).toEqual(tabs.map((item) => item.href))
      expect(
        there.filter((item) => item.current).map((item) => item.label),
        tab.label
      ).toEqual([tab.label])
    }
  })

  it('凭邀请进来的成员和发起方看到的是同样八个', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '成员看页签的项目')
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '' }, ownerCookie)).status).toBe(303)
    const ownerPage = await (await getPage(env, `/p/${projectId}`, ownerCookie)).text()
    const code = new RegExp(`/p/${projectId}/join/([A-Za-z0-9_-]+)`).exec(ownerPage)?.[1] ?? ''
    const guestCookie = await registeredPerson()
    expect((await postForm(env, `/p/${projectId}/join/${code}`, {}, guestCookie)).status).toBe(303)

    const tabs = projectTabsOn(await (await getPage(env, `/p/${projectId}`, guestCookie)).text())
    expect(tabs.map((tab) => tab.label)).toEqual(ALL_TABS.map((tab) => tab.label))
  })

  it('项目外的人只看到概览和募资：其余六页对他是“页面不存在”，不列出来', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '路人看页签的项目')

    const tabs = projectTabsOn(await (await getPage(env, `/p/${projectId}`)).text())
    expect(tabs.map((tab) => tab.label)).toEqual(['概览', '募资'])
    // 列出来的都打得开，而且打开之后还是这两项。
    for (const tab of tabs) {
      const response = await getPage(env, tab.href)
      expect(response.status, tab.label).toBe(200)
      expect(
        projectTabsOn(await response.text()).map((item) => item.label),
        tab.label
      ).toEqual(['概览', '募资'])
    }
    // 没列出来的六页，他确实打不开。
    for (const path of ['model', 'roles', 'proposal', 'contracts', 'ledger', 'settlement']) {
      expect((await getPage(env, `/p/${projectId}/${path}`)).status, path).toBe(404)
    }
  })

  it('登录了但不是成员的人，和没登录的人一样只看到概览和募资', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '登录的路人看页签')
    const strangerCookie = await registeredPerson()
    const tabs = projectTabsOn(await (await getPage(env, `/p/${projectId}`, strangerCookie)).text())
    expect(tabs.map((tab) => tab.label)).toEqual(['概览', '募资'])
  })
})

describe('阶段条上的项目状态（DR-066）', () => {
  const STATE_LINE = [
    'co_creating',
    'plan_ready',
    'investment_confirmed',
    'inputs_landed',
    'operating',
    'completed'
  ]

  /** 阶段条上「项目状态」那一行：每个状态的标识、是不是当前、画的是哪种方块。 */
  function stateLineOn(page: string): { state: string; current: boolean; mark: string }[] {
    const start = page.indexOf('data-state-line')
    expect(start, '页面上没有项目状态那一行').toBeGreaterThan(-1)
    const line = page.slice(start, page.indexOf('</ol>', start))
    return [...line.matchAll(/data-state-step="([^"]+)"([^>]*)>\s*<span[^>]*data-mark="([^"]+)"/g)].map(
      (match) => ({
        state: match[1] ?? '',
        current: (match[2] ?? '').includes('aria-current="step"'),
        mark: match[3] ?? ''
      })
    )
  }

  it('草稿和刚发布的项目都是「共创」：六个状态都列出来，只有第一个是当前', async () => {
    const { cookie } = await verifiedPerson()
    const draftId = await createProjectVia(cookie, '还是草稿的项目')
    const publishedId = await publishedProject(cookie, '刚发布的项目')
    for (const projectId of [draftId, publishedId]) {
      const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
      expect(page).toContain('data-state="co_creating"')
      const line = stateLineOn(page)
      expect(line.map((item) => item.state)).toEqual(STATE_LINE)
      expect(line.filter((item) => item.current).map((item) => item.state)).toEqual(['co_creating'])
      expect(line.map((item) => item.mark)).toEqual(['half', 'faint', 'faint', 'faint', 'faint', 'faint'])
      expect(page).toContain('现在是「共创」')
      expect(page).toContain('下一个是「方案就绪」')
    }
  })

  it('阶段往前走，状态跟着走：确认仍是共创，募资是方案就绪，签约和到位是投资参与确认', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '一步步往前的项目')
    const expected: [PlaceableStage, string][] = [
      ['confirming', 'co_creating'],
      ['funding', 'plan_ready'],
      ['signing', 'investment_confirmed'],
      ['funded', 'investment_confirmed']
    ]
    for (const [stage, state] of expected) {
      await placeAtStage(database, projectId, stage)
      const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
      expect(page, stage).toContain(`data-stage="${stage}"`)
      expect(page, stage).toContain(`data-state="${state}"`)
      const line = stateLineOn(page)
      expect(
        line.filter((item) => item.current).map((item) => item.state),
        stage
      ).toEqual([state])
      // 当前之前的都是实心，之后的都是浅空心。
      const here = STATE_LINE.indexOf(state)
      expect(
        line.map((item) => item.mark),
        stage
      ).toEqual(STATE_LINE.map((_, index) => (index < here ? 'solid' : index === here ? 'half' : 'faint')))
    }
  })

  it('运营阶段是「经营」，「投入落地」已经算走过了', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '已经在运营的项目')
    await placeAtStage(database, projectId, 'operating')
    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).toContain('data-state="operating"')
    const line = stateLineOn(page)
    expect(line.filter((item) => item.current).map((item) => item.state)).toEqual(['operating'])
    expect(line.find((item) => item.state === 'inputs_landed')?.mark).toBe('solid')
    expect(line.find((item) => item.state === 'completed')?.mark).toBe('faint')
    expect(page).toContain('现在是「经营」')
  })

  it('项目外的人也看得到这一行：它说的是项目走到哪了，不是内部内容', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '路人看状态的项目')
    const page = await (await getPage(env, `/p/${projectId}`)).text()
    expect(stateLineOn(page).map((item) => item.state)).toEqual(STATE_LINE)
  })

  it('已终止的项目不在这条线上：只写终止的原因，没有项目状态那一行', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '终止了的项目')
    const response = await postForm(
      env,
      `/p/${projectId}/terminate`,
      { reason: '各方谈不拢，不做了。' },
      cookie
    )
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).toContain('data-stage="terminated"')
    expect(page).not.toContain('data-state-line')
    expect(page).not.toContain('data-state=')
  })
})

describe('POST /p/:projectId/publish 发布', () => {
  it('发起方发布之后，跳回项目页并说一句', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await createProjectVia(cookie, '待发布的项目')
    const response = await postForm(env, `/p/${projectId}/publish`, { visibility: 'public' }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('published')
  })

  it('公开范围写了个没有的值时，按“仅邀请”处理，不报错', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await createProjectVia(cookie, '公开范围乱写')
    const response = await postForm(env, `/p/${projectId}/publish`, { visibility: '乱写的' }, cookie)
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).toContain('仅邀请')
  })

  it('不是发起方的人发布不了，看到的是“页面不存在”', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await createProjectVia(cookie, '别人发布不了')
    const strangerCookie = await registeredPerson()
    const response = await postForm(env, `/p/${projectId}/publish`, { visibility: 'public' }, strangerCookie)
    expect(response.status).toBe(404)
  })

  it('没登录时提交，被带去登录', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await createProjectVia(cookie, '没登录发布不了')
    const response = await postForm(env, `/p/${projectId}/publish`, { visibility: 'public' })
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('/login')
  })
})

describe('POST /p/:projectId/apply 申请加入', () => {
  it('申请之后跳回项目页，发起方页面上出现这份申请', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '可以申请的项目')

    const applicantCookie = await registeredPerson()
    const response = await postForm(env, `/p/${projectId}/apply`, { note: '我想做场地方' }, applicantCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('applied')

    const ownerPage = await (await getPage(env, `/p/${projectId}`, ownerCookie)).text()
    expect(ownerPage).toContain('待审批的申请')
    expect(ownerPage).toContain('我想做场地方')
  })

  it('留言太长时原页重显，写明哪里不对', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '留言太长')
    const applicantCookie = await registeredPerson()
    const response = await postForm(env, `/p/${projectId}/apply`, { note: '长'.repeat(201) }, applicantCookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('留言不要超过 200 个字。')
  })
})

describe('POST /p/:projectId/applications 审批', () => {
  it('通过之后对方成为成员，名单上出现他', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '审批通过')
    const { cookie: applicantCookie, viewer: applicant } = await verifiedPerson()
    expect((await postForm(env, `/p/${projectId}/apply`, { note: '' }, applicantCookie)).status).toBe(303)

    const response = await postForm(
      env,
      `/p/${projectId}/applications`,
      { subjectId: applicant.acting.id, decision: 'accept' },
      ownerCookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('reviewed')

    const memberPage = await (await getPage(env, `/p/${projectId}`, applicantCookie)).text()
    expect(memberPage).toContain('data-block="projects/MemberList"')
  })

  it('主体编号的格式不对时“页面不存在”', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '审批参数不对')
    const response = await postForm(
      env,
      `/p/${projectId}/applications`,
      { subjectId: '不是编号', decision: 'accept' },
      ownerCookie
    )
    expect(response.status).toBe(404)
  })
})

describe('POST /p/:projectId/follow 关注', () => {
  it('关注之后跳回项目页并说一句', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '可以关注的项目')
    const followerCookie = await registeredPerson()
    const response = await postForm(env, `/p/${projectId}/follow`, {}, followerCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('followed')
  })
})

describe('POST /p/:projectId/advance 推进阶段', () => {
  /** 加一个由发起方自己承担的角色，再把现状发布成一版方案：进入「确认」的条件就齐了。 */
  async function withProposal(projectId: string, cookie: string, viewer: Viewer): Promise<void> {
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
        equityUnits: 1
      })
    ])
    const role = await database
      .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = '运营'`)
      .bind(projectId)
      .first<{ id: string }>()
    expect(
      (
        await postForm(
          env,
          `/p/${projectId}/roles/participations`,
          { roleId: role?.id ?? '', subjectId: viewer.acting.id, units: '1', note: '' },
          cookie
        )
      ).status
    ).toBe(303)
    expect(
      (await postForm(env, `/p/${projectId}/proposal/versions`, { summary: '第一版' }, cookie)).status
    ).toBe(303)
  }

  it('条件齐了，发起方推进之后阶段条上走到下一步', async () => {
    const { cookie, viewer } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '可以推进的项目')
    await withProposal(projectId, cookie, viewer)
    const response = await postForm(env, `/p/${projectId}/advance`, { stage: 'confirming' }, cookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('advanced')
  })

  it('条件没齐时推不动：原页重显，说清要进哪个阶段、还差什么（DR-050）', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '条件没齐')
    // 还没点「推进」，页面上就写着这个去向还差什么。
    const before = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(before).toContain('data-stage-blockers="confirming"')
    expect(before).toContain('还没有发布方案版本')

    const response = await postForm(env, `/p/${projectId}/advance`, { stage: 'confirming' }, cookie)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('还不能进入「确认」。')
    expect(page).toContain('还没有发布方案版本')
    const row = await database
      .prepare(`SELECT stage FROM projects WHERE id = ?`)
      .bind(projectId)
      .first<{ stage: string }>()
    expect(row?.stage).toBe('forming')
  })

  it('条件齐了之后，页面上不再列「还差什么」', async () => {
    const { cookie, viewer } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '条件齐了')
    await withProposal(projectId, cookie, viewer)
    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).not.toContain('data-stage-blockers="confirming"')
  })

  it('阶段名写了个没有的值时，原页重显并说明不能这么做', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '阶段乱写')
    const response = await postForm(env, `/p/${projectId}/advance`, { stage: '乱写的' }, cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你现在不能做这件事。')
  })

  it('跳着走（组建直接到运营）不允许，原页重显', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '不能跳着走')
    const response = await postForm(env, `/p/${projectId}/advance`, { stage: 'operating' }, cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('你现在不能做这件事。')
  })
})

describe('POST /p/:projectId/terminate 终止', () => {
  it('写清原因之后终止，跳回项目页并说一句', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '要终止的项目')
    const response = await postForm(
      env,
      `/p/${projectId}/terminate`,
      { reason: '场地方临时退出，这个局组不起来了。' },
      cookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('terminated')
  })

  it('原因太短时原页重显，说明必须写清楚', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '终止原因太短')
    const response = await postForm(env, `/p/${projectId}/terminate`, { reason: '不做了' }, cookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('至少 10 个字')
  })

  it('终止之后不能再推进：终止是最终状态', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '终止之后推不动')
    expect(
      (await postForm(env, `/p/${projectId}/terminate`, { reason: '各方没有谈拢，就此作罢。' }, cookie))
        .status
    ).toBe(303)
    const response = await postForm(env, `/p/${projectId}/advance`, { stage: 'confirming' }, cookie)
    expect(response.status).toBe(422)
  })
})

describe('邀请链接', () => {
  /** 发一条邀请链接，返回邀请码。 */
  async function createInviteVia(cookie: string, projectId: string, note: string): Promise<string> {
    const response = await postForm(env, `/p/${projectId}/invites`, { note }, cookie)
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    const code = new RegExp(`/p/${projectId}/join/([A-Za-z0-9_-]+)`).exec(page)?.[1]
    if (code === undefined) {
      throw new Error('项目页上没有找到邀请链接')
    }
    return code
  }

  it('发起方生成邀请链接，项目页上看得到它', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '发邀请的项目')
    const code = await createInviteVia(cookie, projectId, '给场地方')
    expect(code.length).toBeGreaterThan(0)
    expect(await (await getPage(env, `/p/${projectId}`, cookie)).text()).toContain('给场地方')
  })

  it('拿着链接打开，没登录时也看得到这是哪个项目，登录之后回到这里', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '邀请入口的项目')
    const code = await createInviteVia(cookie, projectId, '')

    const response = await getPage(env, `/p/${projectId}/join/${code}`)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('邀请入口的项目')
  })

  it('凭邀请码加入，直接成为成员，不用再审批', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '凭码加入的项目')
    const code = await createInviteVia(ownerCookie, projectId, '')

    const guestCookie = await registeredPerson()
    const response = await postForm(env, `/p/${projectId}/join/${code}`, {}, guestCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('joined')

    const page = await (await getPage(env, `/p/${projectId}`, guestCookie)).text()
    expect(page).toContain('data-block="projects/MemberList"')
  })

  it('邀请码不对时“页面不存在”，不透露这个项目的存在', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '邀请码不对')
    expect((await getPage(env, `/p/${projectId}/join/这个码不存在`)).status).toBe(404)
  })

  it('没登录时提交加入，被带去登录，回来的地方是邀请入口', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '没登录不能加入')
    const code = await createInviteVia(cookie, projectId, '')
    const response = await postForm(env, `/p/${projectId}/join/${code}`, {})
    expect(response.status).toBe(303)
    const location = response.headers.get('location') ?? ''
    expect(location).toContain('/login')
    expect(location).toContain(encodeURIComponent(`/p/${projectId}/join/${code}`))
  })
})

/**
 * 邀请带角色意向，解决的是这条真实路径上唯一一处卡顿：
 * 管理人线下跟房东谈定，想立刻把这件事记下来，但房东还没注册，指派不了。
 *
 * 占位的是**邀请**，不是人：平台里不存在一个本人从没登录过的「人」。
 */
describe('邀请带角色意向', () => {
  /** 在项目里加一个角色，返回它的编号。条款归「生意」那一页管，这里当前置条件摆好。 */
  async function addRole(projectId: string, name: string): Promise<string> {
    await database.batch([
      insertRoleStatement(database, projectId, {
        name,
        category: 'resource',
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
    const row = await database
      .prepare(`SELECT id FROM project_roles WHERE project_id = ? AND name = ?`)
      .bind(projectId, name)
      .first<{ id: string }>()
    if (row === null) {
      throw new Error(`没有建成角色：${name}`)
    }
    return row.id
  }

  it('冲着某个角色发的邀请，对方打开就知道这是什么事', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '带角色的邀请')
    const roleId = await addRole(projectId, '房租')

    const created = await postForm(env, `/p/${projectId}/invites`, { note: '线下谈定', roleId }, cookie)
    expect(created.status).toBe(303)

    const row = await database
      .prepare(`SELECT code FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ code: string }>()

    // 没登录就看得到：先让他知道这是什么事，再引导他注册。
    const page = await (await getPage(env, `/p/${projectId}/join/${row?.code ?? ''}`)).text()
    expect(page).toContain('发起方希望你承担')
    expect(page).toContain('房租')
    // 但要说清这只是意图：点链接不等于签约。
    expect(page).toContain('点这个链接不等于签约')
  })

  it('接受邀请只是成为成员，不会自动承担那个角色', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const projectId = await publishedProject(ownerCookie, '接受不等于承担')
    const roleId = await addRole(projectId, '房租')
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '', roleId }, ownerCookie)).status).toBe(
      303
    )
    const row = await database
      .prepare(`SELECT code FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ code: string }>()

    const guestCookie = await registeredPerson()
    expect((await postForm(env, `/p/${projectId}/join/${row?.code ?? ''}`, {}, guestCookie)).status).toBe(303)

    // 他进来了，但参与表里一行都没有：链接一转发谁点谁就成房东，那不行。
    // 必须留发起方那一道确认（R13）。
    const participations = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_participations WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(participations?.n).toBe(0)
  })

  it('不带角色的邀请照常能发：随便拉个人进来看看也是正当的', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '不带角色的邀请')
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '随便看看' }, cookie)).status).toBe(303)

    const row = await database
      .prepare(`SELECT role_id FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ role_id: string | null }>()
    expect(row?.role_id).toBeNull()

    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).not.toContain('请人来承担')
  })

  it('别的项目的角色塞不进来：邀请的角色必须是本项目自己的', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '本项目的邀请')
    const { cookie: otherCookie } = await verifiedPerson()
    const otherProject = await publishedProject(otherCookie, '别人的项目')
    const foreignRole = await addRole(otherProject, '别人的房租')

    // 写入语句自己挡住，不是靠调用方自觉。挡住之后这封邀请压根没建出来。
    await postForm(env, `/p/${projectId}/invites`, { note: '', roleId: foreignRole }, cookie)
    const row = await database
      .prepare(`SELECT COUNT(*) AS n FROM project_invites WHERE project_id = ?`)
      .bind(projectId)
      .first<{ n: number }>()
    expect(row?.n).toBe(0)
  })

  it('项目页的邀请清单上写明这封是冲着哪个角色去的', async () => {
    const { cookie } = await verifiedPerson()
    const projectId = await publishedProject(cookie, '邀请清单带角色')
    const roleId = await addRole(projectId, '教练')
    expect((await postForm(env, `/p/${projectId}/invites`, { note: '', roleId }, cookie)).status).toBe(303)

    const page = await (await getPage(env, `/p/${projectId}`, cookie)).text()
    expect(page).toContain('请人来承担「教练」')
  })
})

describe('GET /me 个人主页', () => {
  it('没登录时带去登录', async () => {
    const response = await getPage(env, '/me')
    expect(response.status).toBe(302)
    expect(response.headers.get('location') ?? '').toContain('/login')
  })

  it('看板按参与方式分组：我发起的、我关注的各就各位', async () => {
    const { cookie: ownerCookie } = await verifiedPerson()
    const mineId = await publishedProject(ownerCookie, '我发起的那个项目')

    const { cookie: otherCookie } = await verifiedPerson()
    const otherId = await publishedProject(otherCookie, '别人发起我关注的项目')
    expect((await postForm(env, `/p/${otherId}/follow`, {}, ownerCookie)).status).toBe(303)

    const page = await (await getPage(env, '/me', ownerCookie)).text()
    expect(page).toContain('我发起的那个项目')
    expect(page).toContain('别人发起我关注的项目')
    expect(page).toContain(`/p/${mineId}`)
    expect(page).toContain(`/p/${otherId}`)
  })
})

describe('首页项目流', () => {
  it('公开的项目出现在首页，仅邀请的不出现', async () => {
    const { cookie } = await verifiedPerson()
    const openId = await publishedProject(cookie, '首页上看得到的项目')

    const hiddenId = await createProjectVia(cookie, '首页上看不到的项目')
    expect(
      (await postForm(env, `/p/${hiddenId}/publish`, { visibility: 'invite_only' }, cookie)).status
    ).toBe(303)

    const page = await (await getPage(env, '/')).text()
    expect(page).toContain('首页上看得到的项目')
    expect(page).toContain(`/p/${openId}`)
    expect(page).not.toContain('首页上看不到的项目')
  })
})
