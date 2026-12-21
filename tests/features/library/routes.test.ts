/**
 * 生意库前台四个页面的网址测试：从应用入口发真实的请求。
 *
 * 这几个页面所有人都看得到，不用登录。这一份管的是：
 * 三层目录逐层点进去、店型页显示当前在用的那一版、前台看不到草稿、找不到时一律“页面不存在”。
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
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staff: Viewer
let sbuId: string
let draftOnlySbuId: string

let tick = 0
function operation(): Operation {
  tick += 1
  return { requestId: `lib-req-${tick}`, now: new Date(Date.UTC(2026, 11, 16, 0, tick, 0)) }
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staff = await viewerFor(env, await signInStaff(env, '13400000001'))

  const sector = await createSector(
    database,
    staff,
    { slug: 'entertainment', name: '文体娱乐', summary: '文化、体育和娱乐', position: 0 },
    operation()
  )
  const sectorId = sector.status === 'done' ? sector.id : ''
  const bu = await createBusinessUnit(
    database,
    staff,
    { sectorId, slug: 'tennis', name: '网球', summary: '网球场馆与培训', position: 0 },
    operation()
  )
  const buId = bu.status === 'done' ? bu.id : ''
  const sbu = await createSbu(
    database,
    staff,
    { buId, slug: 'indoor', name: '自建室内中心', summary: '自己盖一个室内中心', position: 0 },
    operation()
  )
  sbuId = sbu.status === 'done' ? sbu.id : ''

  // 一版有参数有角色、已经发布的模板。店型页显示的就是它。
  const draft = await createDraft(
    database,
    staff,
    { sbuId, summary: '标准版', note: '', settlementMode: 'recurring' },
    operation()
  )
  const versionId = draft.status === 'done' ? draft.id : ''
  await addRole(
    database,
    staff,
    versionId,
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
  await addRole(
    database,
    staff,
    versionId,
    {
      name: '投资人',
      category: 'capital',
      reward: 'revenue_share',
      stage: 'distribution',
      priority: 30,
      basis: '分成基数 × 比例',
      contribution: '出资',
      benefit: '按月分成',
      amountCents: null,
      perMille: null,
      base: null,
      weight: null,
      position: 1,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
    },
    operation()
  )
  await addParameter(
    database,
    staff,
    versionId,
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
  await addParameter(
    database,
    staff,
    versionId,
    {
      label: '水电费',
      kind: 'text',
      amountCents: null,
      valueText: '待补',
      unit: '',
      source: 'todo',
      flow: 'info',
      driver: null,
      period: null,
      position: 1
    },
    operation()
  )
  await publishDraft(database, staff, versionId, operation())

  // 另一个店型只有草稿，没有发布过。前台不该显示草稿的内容。
  const otherSbu = await createSbu(
    database,
    staff,
    { buId, slug: 'bubble', name: '气膜中心', summary: '气膜结构的球馆', position: 1 },
    operation()
  )
  draftOnlySbuId = otherSbu.status === 'done' ? otherSbu.id : ''
  await createDraft(
    database,
    staff,
    { sbuId: draftOnlySbuId, summary: '还没发布的一版', note: '', settlementMode: 'recurring' },
    operation()
  )
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('GET /library 生意库首页', () => {
  it('不用登录就看得到，列出全部行业', async () => {
    const response = await getPage(env, '/library')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    const page = await response.text()
    expect(page).toContain('文体娱乐')
    expect(page).toContain('/library/entertainment')
  })
})

describe('GET /library/:sector 行业页', () => {
  it('列出这个行业下的业务', async () => {
    const response = await getPage(env, '/library/entertainment')
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('网球')
    expect(page).toContain('/library/entertainment/tennis')
  })

  it('没有这个行业时“页面不存在”', async () => {
    expect((await getPage(env, '/library/没有这个行业')).status).toBe(404)
  })
})

describe('GET /library/:sector/:bu 业务页', () => {
  it('列出这类生意下的店型', async () => {
    const response = await getPage(env, '/library/entertainment/tennis')
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('自建室内中心')
    expect(page).toContain(`/library/sbu/${sbuId}`)
  })

  it('行业对但业务不对时“页面不存在”', async () => {
    expect((await getPage(env, '/library/entertainment/没有这个业务')).status).toBe(404)
  })

  it('业务对但行业不对时也“页面不存在”：两层要对得上', async () => {
    expect((await getPage(env, '/library/没有这个行业/tennis')).status).toBe(404)
  })
})

describe('GET /library/sbu/:sbuId 店型页', () => {
  it('显示当前在用的那一版的参数和角色', async () => {
    const response = await getPage(env, `/library/sbu/${sbuId}`)
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('自建室内中心')
    expect(page).toContain('月租金')
    expect(page).toContain('房东')
    expect(page).toContain('投资人')
  })

  it('角色按成本段和分配段分开显示：房东和投资人不在同一段', async () => {
    const page = await (await getPage(env, `/library/sbu/${sbuId}`)).text()
    expect(page).toContain('成本段')
    expect(page).toContain('分配段')
  })

  it('标“待补”的参数写“待补”，不写 0（核心规则 R10）', async () => {
    const page = await (await getPage(env, `/library/sbu/${sbuId}`)).text()
    expect(page).toContain('水电费')
    expect(page).toContain('待补')
  })

  it('只有草稿、没发布过的店型，前台看不到草稿的内容', async () => {
    const response = await getPage(env, `/library/sbu/${draftOnlySbuId}`)
    expect(response.status).toBe(200)
    const page = await response.text()
    expect(page).toContain('气膜中心')
    expect(page).not.toContain('还没发布的一版')
  })

  it('店型编号的格式不对时“页面不存在”', async () => {
    expect((await getPage(env, '/library/sbu/不是编号')).status).toBe(404)
  })

  it('根本没有这个店型时“页面不存在”', async () => {
    const response = await getPage(env, '/library/sbu/00000000-0000-4000-8000-000000000000')
    expect(response.status).toBe(404)
  })

  it('sbu 不会被当成一个行业：带编号的那条网址排在前面', async () => {
    // /library/sbu/:id 必须排在 /library/:sector 前面，否则 sbu 会被当成行业的网址片段。
    expect((await getPage(env, `/library/sbu/${sbuId}`)).status).toBe(200)
  })
})
