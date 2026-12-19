/**
 * 生意库业务流程的实测：建目录、建草稿、改草稿、发布、停用、丢弃，以及前台四个页面取到的内容。
 * 数据库是 wrangler 在本机启动的真实 D1；运营人员经由真实的登录流程登录。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addParameter,
  addRole,
  createBusinessUnit,
  createDraft,
  createSbu,
  createSector,
  discardDraft,
  getBusinessUnit,
  getLibraryHome,
  getSbu,
  getSector,
  getTemplateAdmin,
  getTemplateDetail,
  getTree,
  publishDraft,
  removeParameter,
  removeRole,
  retireVersion
} from '../../../src/features/library'
import type { Operation } from '../../../src/platform/operation'
import type { Viewer } from '../../../src/platform/viewer'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import type { TestEnv } from '../../support/session'
import { signInStaff, viewerFor } from '../../support/verification'

let testDatabase: TestDatabase
let database: D1Database
let env: TestEnv
let staff: Viewer

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  env = { DB: database }
  staff = await viewerFor(env, await signInStaff(env, '13700000001'))
})

afterAll(async () => {
  await testDatabase.dispose()
})

let tick = 0
/** 每次调用给一个新的操作环境，时间依次往后走。 */
function operation(): Operation {
  tick += 1
  return { requestId: `req-${tick}`, now: new Date(Date.UTC(2026, 11, 13, 0, tick, 0)) }
}

/** 建一条完整的三层目录，返回各层的编号。 */
async function makeTree(suffix: string): Promise<{ sectorId: string; buId: string; sbuId: string }> {
  const sector = await createSector(
    database,
    staff,
    { slug: `s-${suffix}`, name: `行业${suffix}`, summary: '一句话', position: 0 },
    operation()
  )
  expect(sector.status).toBe('done')
  const sectorId = sector.status === 'done' ? sector.id : ''

  const bu = await createBusinessUnit(
    database,
    staff,
    { sectorId, slug: `b-${suffix}`, name: `业务${suffix}`, summary: '一句话', position: 0 },
    operation()
  )
  expect(bu.status).toBe('done')
  const buId = bu.status === 'done' ? bu.id : ''

  const sbu = await createSbu(
    database,
    staff,
    { buId, slug: `u-${suffix}`, name: `店型${suffix}`, summary: '一句话', position: 0 },
    operation()
  )
  expect(sbu.status).toBe('done')
  return { sectorId, buId, sbuId: sbu.status === 'done' ? sbu.id : '' }
}

/** 给一个店型建一份带一个角色的草稿，返回版本编号。 */
async function makeDraftWithRole(sbuId: string): Promise<string> {
  const draft = await createDraft(
    database,
    staff,
    { sbuId, summary: '第一版', note: '', settlementMode: 'recurring' },
    operation()
  )
  expect(draft.status).toBe('done')
  const versionId = draft.status === 'done' ? draft.id : ''
  const role = await addRole(
    database,
    staff,
    versionId,
    {
      name: '店长',
      category: 'labor',
      reward: 'fixed',
      stage: 'cost',
      priority: 10,
      basis: '每月固定 15,000 元',
      contribution: '全职驻店',
      benefit: '每月固定报酬',
      amountCents: null,
      perMille: null,
      base: null,
      weight: null,
      position: 0
    },
    operation()
  )
  expect(role.status).toBe('done')
  return versionId
}

describe('建三层目录', () => {
  it('建完之后，三个前台页面都能取到它', async () => {
    const { sbuId } = await makeTree('basic')

    const home = await getLibraryHome(database)
    expect(home.sectors.some((entry) => entry.name === '行业basic')).toBe(true)

    const sector = await getSector(database, 's-basic')
    expect(sector?.units.map((unit) => unit.name)).toContain('业务basic')

    const unit = await getBusinessUnit(database, 's-basic', 'b-basic')
    expect(unit?.sbus.map((item) => item.name)).toContain('店型basic')

    const sbu = await getSbu(database, sbuId)
    expect(sbu?.sbu.name).toBe('店型basic')
    // 还没有发布过模板，所以当前版本是空的。
    expect(sbu?.current).toBeNull()
  })

  it('同一层里网址片段重复时，说明是重复，不是崩掉', async () => {
    const { sectorId } = await makeTree('dup')
    const again = await createBusinessUnit(
      database,
      staff,
      { sectorId, slug: 'b-dup', name: '另一个业务', summary: '一句话', position: 1 },
      operation()
    )
    expect(again.status).toBe('duplicate')
  })

  it('上级不存在时建不出来', async () => {
    const orphan = await createSbu(
      database,
      staff,
      {
        buId: '00000000-0000-4000-8000-000000000000',
        slug: 'orphan',
        name: '没处挂的店型',
        summary: '一句话',
        position: 0
      },
      operation()
    )
    expect(orphan.status).toBe('not_found')
  })

  it('找不到的目录返回 null，不是报错', async () => {
    expect(await getSector(database, 'no-such-sector')).toBeNull()
    expect(await getBusinessUnit(database, 'no-such-sector', 'no-such-bu')).toBeNull()
    expect(await getSbu(database, '00000000-0000-4000-8000-000000000000')).toBeNull()
  })
})

describe('模板草稿', () => {
  it('同一个店型同一时间只能有一份草稿', async () => {
    const { sbuId } = await makeTree('one-draft')
    const first = await createDraft(
      database,
      staff,
      { sbuId, summary: '第一版', note: '', settlementMode: 'recurring' },
      operation()
    )
    expect(first.status).toBe('done')
    const second = await createDraft(
      database,
      staff,
      { sbuId, summary: '又一版', note: '', settlementMode: 'recurring' },
      operation()
    )
    expect(second.status).toBe('draft_exists')
  })

  it('版本号从 1 开始，发布一版之后下一版是 2', async () => {
    const { sbuId } = await makeTree('versions')
    const first = await makeDraftWithRole(sbuId)
    const firstDetail = await getTemplateDetail(database, first)
    expect(firstDetail?.content.version).toBe(1)

    expect((await publishDraft(database, staff, first, operation())).status).toBe('done')

    const second = await createDraft(
      database,
      staff,
      { sbuId, summary: '第二版', note: '', settlementMode: 'recurring' },
      operation()
    )
    expect(second.status).toBe('done')
    const secondId = second.status === 'done' ? second.id : ''
    expect((await getTemplateDetail(database, secondId))?.content.version).toBe(2)
  })

  it('草稿里能加减参数和角色', async () => {
    const { sbuId } = await makeTree('edit')
    const versionId = await makeDraftWithRole(sbuId)

    const parameter = await addParameter(
      database,
      staff,
      versionId,
      {
        label: '月租金',
        kind: 'money',
        amountCents: 1_000_000,
        valueText: null,
        unit: '元 / 月',
        source: 'reference',
        flow: 'cost',
        driver: null,
        period: null,
        position: 0
      },
      operation()
    )
    expect(parameter.status).toBe('done')

    const afterAdd = await getTemplateDetail(database, versionId)
    expect(afterAdd?.content.parameters).toHaveLength(1)
    // 金额按整数“分”存：一万元是 1000000 分。
    expect(afterAdd?.content.parameters[0]?.amountCents).toBe(1_000_000)

    const parameterId = afterAdd?.content.parameters[0]?.id ?? ''
    expect((await removeParameter(database, staff, versionId, parameterId, operation())).status).toBe('done')
    expect((await getTemplateDetail(database, versionId))?.content.parameters).toHaveLength(0)
  })

  it('一个角色都没有时不能发布', async () => {
    const { sbuId } = await makeTree('no-roles')
    const draft = await createDraft(
      database,
      staff,
      { sbuId, summary: '空的', note: '', settlementMode: 'recurring' },
      operation()
    )
    const versionId = draft.status === 'done' ? draft.id : ''
    expect((await publishDraft(database, staff, versionId, operation())).status).toBe('no_roles')
  })

  it('草稿可以丢弃，丢弃之后就不在了', async () => {
    const { sbuId } = await makeTree('discard')
    const versionId = await makeDraftWithRole(sbuId)
    expect((await discardDraft(database, staff, versionId, operation())).status).toBe('done')
    expect(await getTemplateDetail(database, versionId)).toBeNull()
  })
})

describe('发布之后', () => {
  it('内容改不动，也丢不掉', async () => {
    const { sbuId } = await makeTree('frozen')
    const versionId = await makeDraftWithRole(sbuId)
    expect((await publishDraft(database, staff, versionId, operation())).status).toBe('done')

    const add = await addParameter(
      database,
      staff,
      versionId,
      {
        label: '事后加的',
        kind: 'text',
        amountCents: null,
        valueText: '不该加进去',
        unit: '',
        source: 'assumption',
        flow: 'info',
        driver: null,
        period: null,
        position: 0
      },
      operation()
    )
    expect(add.status).toBe('not_draft')

    const detail = await getTemplateDetail(database, versionId)
    const roleId = detail?.content.roles[0]?.id ?? ''
    expect((await removeRole(database, staff, versionId, roleId, operation())).status).toBe('not_draft')
    expect((await discardDraft(database, staff, versionId, operation())).status).toBe('not_draft')
  })

  it('前台的店型页显示它，并且看得到参数和角色', async () => {
    const { sbuId } = await makeTree('front')
    const versionId = await makeDraftWithRole(sbuId)
    await addParameter(
      database,
      staff,
      versionId,
      {
        label: '客单价',
        kind: 'money',
        amountCents: 12_000,
        valueText: null,
        unit: '元',
        source: 'assumption',
        flow: 'cost',
        driver: null,
        period: null,
        position: 0
      },
      operation()
    )
    await publishDraft(database, staff, versionId, operation())

    const view = await getSbu(database, sbuId)
    expect(view?.current?.status).toBe('published')
    expect(view?.current?.roles.map((role) => role.name)).toEqual(['店长'])
    expect(view?.current?.parameters.map((parameter) => parameter.label)).toEqual(['客单价'])
  })

  it('停用之后新项目选不到，但它仍然列在版本记录里', async () => {
    const { sbuId } = await makeTree('retire')
    const first = await makeDraftWithRole(sbuId)
    await publishDraft(database, staff, first, operation())
    expect((await retireVersion(database, staff, first, operation())).status).toBe('done')

    const view = await getSbu(database, sbuId)
    // 没有在用的版本了，但历史里还留着这一版。
    expect(view?.current).toBeNull()
    expect(view?.history.map((item) => item.status)).toEqual(['retired'])
  })

  it('草稿不能停用', async () => {
    const { sbuId } = await makeTree('retire-draft')
    const versionId = await makeDraftWithRole(sbuId)
    expect((await retireVersion(database, staff, versionId, operation())).status).toBe('not_published')
  })
})

describe('前台看不到草稿', () => {
  it('草稿不出现在店型页上，哪怕它是最新的一版', async () => {
    const { sbuId } = await makeTree('hide-draft')
    const published = await makeDraftWithRole(sbuId)
    await publishDraft(database, staff, published, operation())

    const draft = await createDraft(
      database,
      staff,
      { sbuId, summary: '下一版', note: '', settlementMode: 'recurring' },
      operation()
    )
    expect(draft.status).toBe('done')

    const view = await getSbu(database, sbuId)
    expect(view?.current?.id).toBe(published)
    expect(view?.history.map((item) => item.summary)).not.toContain('下一版')
  })
})

describe('后台的模板管理', () => {
  it('按状态分别列出，数目对得上', async () => {
    const view = await getTemplateAdmin(database, 'published')
    expect(view.status).toBe('published')
    expect(view.counts['published']).toBeGreaterThan(0)
    expect(view.versions.every((row) => row.status === 'published')).toBe(true)
  })

  it('目录树有三层', async () => {
    const tree = await getTree(database)
    const sector = tree.find((item) => item.slug === 's-basic')
    expect(sector?.units[0]?.slug).toBe('b-basic')
    expect(sector?.units[0]?.sbus[0]?.slug).toBe('u-basic')
  })
})

describe('操作记录', () => {
  it('每个写入动作都留下一条，内容说得清是什么', async () => {
    const { sbuId } = await makeTree('audit')
    const versionId = await makeDraftWithRole(sbuId)
    await publishDraft(database, staff, versionId, operation())

    const rows = await database
      .prepare(
        `SELECT action FROM audit_logs WHERE target_id = ? OR target_type IN ('sector','business_unit','sbu')
          ORDER BY occurred_at`
      )
      .bind(versionId)
      .all<{ action: string }>()
    const actions = rows.results.map((row) => row.action)
    expect(actions).toContain('library.template.draft')
    expect(actions).toContain('library.role.add')
    expect(actions).toContain('library.template.publish')
  })
})
