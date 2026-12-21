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
  retireVersion,
  setTemplateDebtTerms,
  setTemplateShareTerms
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
      position: 0,
      lends: false,
      shareUnits: 0,
      equityUnits: 0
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

describe('模板带上三类投资权益（DR-055 到 DR-057）', () => {
  const NO_EQUITY = '还没有哪个角色持股：项目的资产和剩余利益没有归属。'
  const DEBT = { annualRateBp: 800, periodsPerYear: 12, periods: 24, method: 'equal_principal' } as const

  /** 给草稿加一个分配段的角色，一份带什么由调用的人定。 */
  async function addCapitalRole(
    versionId: string,
    name: string,
    rights: { lends: boolean; shareUnits: number; equityUnits: number }
  ): Promise<Awaited<ReturnType<typeof addRole>>> {
    return await addRole(
      database,
      staff,
      versionId,
      {
        name,
        category: 'capital',
        reward: 'equity',
        stage: 'distribution',
        priority: 40,
        basis: '按出资',
        contribution: '出资',
        benefit: '照权益拿钱',
        amountCents: null,
        perMille: null,
        base: null,
        weight: null,
        position: 1,
        ...rights
      },
      operation()
    )
  }

  /** 库里这一版的条款那一行；没有就是 null。 */
  async function termsRow(versionId: string): Promise<Record<string, unknown> | null> {
    return await database
      .prepare(`SELECT * FROM template_capital_terms WHERE template_version_id = ?`)
      .bind(versionId)
      .first<Record<string, unknown>>()
  }

  it('一个角色都没给权益时，两组条款是空的，并且提醒还没有人持股', async () => {
    const { sbuId } = await makeTree('cap-empty')
    const versionId = await makeDraftWithRole(sbuId)

    const detail = await getTemplateDetail(database, versionId)
    expect(detail?.content.roles[0]).toMatchObject({ lends: false, shareUnits: 0, equityUnits: 0 })
    expect(detail?.content.capital).toEqual({ debt: null, share: null, blockers: [NO_EQUITY] })
    // 没定过条款，库里就没有这一行。
    expect(await termsRow(versionId)).toBeNull()
  })

  it('角色的一份带收入分成和股权，存进去再取出来是原样；条款没定时说得出差什么', async () => {
    const { sbuId } = await makeTree('cap-rights')
    const versionId = await makeDraftWithRole(sbuId)
    expect(
      (await addCapitalRole(versionId, '投资人', { lends: false, shareUnits: 1, equityUnits: 2 })).status
    ).toBe('done')

    const before = await getTemplateDetail(database, versionId)
    const investor = before?.content.roles.find((role) => role.name === '投资人')
    expect(investor).toMatchObject({ lends: false, shareUnits: 1, equityUnits: 2 })
    // 有人持股了，只差收入分成的条款。
    expect(before?.content.capital.blockers).toEqual([
      '「投资人」带收入分成，但项目还没有定收入分成的条款（合计比例、总份数）。'
    ])

    expect(
      (
        await setTemplateShareTerms(
          database,
          staff,
          versionId,
          { perMille: 262, totalUnits: 100 },
          operation()
        )
      ).status
    ).toBe('done')
    const after = await getTemplateDetail(database, versionId)
    expect(after?.content.capital).toEqual({
      debt: null,
      share: { perMille: 262, totalUnits: 100 },
      blockers: []
    })
  })

  it('借款的角色要等债权条款定下来才说得通', async () => {
    const { sbuId } = await makeTree('cap-lender')
    const versionId = await makeDraftWithRole(sbuId)
    expect(
      (await addCapitalRole(versionId, '出借人', { lends: true, shareUnits: 0, equityUnits: 0 })).status
    ).toBe('done')
    expect(
      (await addCapitalRole(versionId, '股东', { lends: false, shareUnits: 0, equityUnits: 1 })).status
    ).toBe('done')

    const before = await getTemplateDetail(database, versionId)
    expect(before?.content.roles.find((role) => role.name === '出借人')?.lends).toBe(true)
    expect(before?.content.capital.blockers).toEqual([
      '「出借人」是债权，但项目还没有定债权的条款（利率、期数、还法）。'
    ])

    expect((await setTemplateDebtTerms(database, staff, versionId, DEBT, operation())).status).toBe('done')
    const after = await getTemplateDetail(database, versionId)
    expect(after?.content.capital).toEqual({ debt: DEBT, share: null, blockers: [] })
  })

  it('债权不能和收入分成、股权合在同一份里：说明原因，角色没有加进去', async () => {
    const { sbuId } = await makeTree('cap-conflict')
    const versionId = await makeDraftWithRole(sbuId)

    expect(
      (await addCapitalRole(versionId, '又借又分', { lends: true, shareUnits: 1, equityUnits: 0 })).status
    ).toBe('rights_conflict')
    expect(
      (await addCapitalRole(versionId, '又借又持股', { lends: true, shareUnits: 0, equityUnits: 1 })).status
    ).toBe('rights_conflict')
    const detail = await getTemplateDetail(database, versionId)
    expect(detail?.content.roles.map((role) => role.name)).toEqual(['店长'])
  })

  it('绕过业务层直接往库里写一份又借又持股的角色，数据库也不收', async () => {
    const { sbuId } = await makeTree('cap-conflict-db')
    const versionId = await makeDraftWithRole(sbuId)
    await expect(
      database
        .prepare(`UPDATE template_roles SET lends = 1, equity_units = 1 WHERE template_version_id = ?`)
        .bind(versionId)
        .run()
    ).rejects.toThrow()
  })

  it('两组条款各自能定、能改、能清空，互不影响', async () => {
    const { sbuId } = await makeTree('cap-terms')
    const versionId = await makeDraftWithRole(sbuId)

    expect((await setTemplateDebtTerms(database, staff, versionId, DEBT, operation())).status).toBe('done')
    expect(
      (
        await setTemplateShareTerms(
          database,
          staff,
          versionId,
          { perMille: 288, totalUnits: 50 },
          operation()
        )
      ).status
    ).toBe('done')
    expect((await getTemplateDetail(database, versionId))?.content.capital).toMatchObject({
      debt: DEBT,
      share: { perMille: 288, totalUnits: 50 }
    })

    // 改债权，收入分成不动。
    const changed = { annualRateBp: 650, periodsPerYear: 4, periods: 8, method: 'bullet' } as const
    expect((await setTemplateDebtTerms(database, staff, versionId, changed, operation())).status).toBe('done')
    expect((await getTemplateDetail(database, versionId))?.content.capital).toMatchObject({
      debt: changed,
      share: { perMille: 288, totalUnits: 50 }
    })

    // 清空债权，收入分成还在。
    expect((await setTemplateDebtTerms(database, staff, versionId, null, operation())).status).toBe('done')
    expect((await getTemplateDetail(database, versionId))?.content.capital).toMatchObject({
      debt: null,
      share: { perMille: 288, totalUnits: 50 }
    })

    // 再清空收入分成，两类都没有了。
    expect((await setTemplateShareTerms(database, staff, versionId, null, operation())).status).toBe('done')
    expect((await getTemplateDetail(database, versionId))?.content.capital).toMatchObject({
      debt: null,
      share: null
    })
  })

  it('债权的四项只填一半、收入分成只填一项，数据库不收', async () => {
    const { sbuId } = await makeTree('cap-half')
    const versionId = await makeDraftWithRole(sbuId)
    await expect(
      database
        .prepare(`INSERT INTO template_capital_terms (template_version_id, debt_rate_bp) VALUES (?, 800)`)
        .bind(versionId)
        .run()
    ).rejects.toThrow()
    await expect(
      database
        .prepare(`INSERT INTO template_capital_terms (template_version_id, share_per_mille) VALUES (?, 100)`)
        .bind(versionId)
        .run()
    ).rejects.toThrow()
    expect(await termsRow(versionId)).toBeNull()
  })

  it('版本不存在时说找不到', async () => {
    const missing = '00000000-0000-4000-8000-000000000000'
    expect((await setTemplateDebtTerms(database, staff, missing, DEBT, operation())).status).toBe('not_found')
    expect(
      (await setTemplateShareTerms(database, staff, missing, { perMille: 100, totalUnits: 10 }, operation()))
        .status
    ).toBe('not_found')
  })

  it('发布之后条款改不动、清不掉，前台的店型页看得到它', async () => {
    const { sbuId } = await makeTree('cap-frozen')
    const versionId = await makeDraftWithRole(sbuId)
    await addCapitalRole(versionId, '投资人', { lends: false, shareUnits: 1, equityUnits: 1 })
    await setTemplateShareTerms(database, staff, versionId, { perMille: 262, totalUnits: 100 }, operation())
    expect((await publishDraft(database, staff, versionId, operation())).status).toBe('done')

    expect((await setTemplateDebtTerms(database, staff, versionId, DEBT, operation())).status).toBe(
      'not_draft'
    )
    expect((await setTemplateShareTerms(database, staff, versionId, null, operation())).status).toBe(
      'not_draft'
    )
    expect(
      (await addCapitalRole(versionId, '事后加的', { lends: false, shareUnits: 0, equityUnits: 1 })).status
    ).toBe('not_draft')

    const view = await getSbu(database, sbuId)
    expect(view?.current?.capital).toEqual({
      debt: null,
      share: { perMille: 262, totalUnits: 100 },
      blockers: []
    })
    expect(view?.current?.roles.find((role) => role.name === '投资人')).toMatchObject({
      shareUnits: 1,
      equityUnits: 1
    })
  })

  it('绕过业务层直接改、删、补已发布版本的条款，数据库也不让', async () => {
    const { sbuId } = await makeTree('cap-frozen-db')
    const withTerms = await makeDraftWithRole(sbuId)
    await setTemplateShareTerms(database, staff, withTerms, { perMille: 262, totalUnits: 100 }, operation())
    await publishDraft(database, staff, withTerms, operation())

    await expect(
      database
        .prepare(`UPDATE template_capital_terms SET share_per_mille = 900 WHERE template_version_id = ?`)
        .bind(withTerms)
        .run()
    ).rejects.toThrow(/template content changes only while draft/)
    await expect(
      database
        .prepare(`DELETE FROM template_capital_terms WHERE template_version_id = ?`)
        .bind(withTerms)
        .run()
    ).rejects.toThrow(/template content changes only while draft/)
    expect(await termsRow(withTerms)).toMatchObject({ share_per_mille: 262, share_total_units: 100 })

    // 发布时没有条款的版本，事后也补不进去。
    const other = await makeTree('cap-frozen-db2')
    const withoutTerms = await makeDraftWithRole(other.sbuId)
    await publishDraft(database, staff, withoutTerms, operation())
    await expect(
      database
        .prepare(
          `INSERT INTO template_capital_terms (template_version_id, share_per_mille, share_total_units)
           VALUES (?, 100, 10)`
        )
        .bind(withoutTerms)
        .run()
    ).rejects.toThrow(/template content changes only while draft/)
    expect(await termsRow(withoutTerms)).toBeNull()
  })

  it('丢弃草稿时，条款跟着一起没了', async () => {
    const { sbuId } = await makeTree('cap-discard')
    const versionId = await makeDraftWithRole(sbuId)
    await setTemplateDebtTerms(database, staff, versionId, DEBT, operation())
    expect(await termsRow(versionId)).not.toBeNull()

    expect((await discardDraft(database, staff, versionId, operation())).status).toBe('done')
    expect(await getTemplateDetail(database, versionId)).toBeNull()
    expect(await termsRow(versionId)).toBeNull()
  })

  it('定条款、清条款各留一条操作记录，写得清定成了什么', async () => {
    const { sbuId } = await makeTree('cap-audit')
    const versionId = await makeDraftWithRole(sbuId)
    await setTemplateDebtTerms(database, staff, versionId, DEBT, operation())
    await setTemplateShareTerms(database, staff, versionId, { perMille: 262, totalUnits: 100 }, operation())
    await setTemplateShareTerms(database, staff, versionId, null, operation())

    const rows = await database
      .prepare(
        `SELECT action, detail FROM audit_logs
          WHERE target_id = ? AND action LIKE 'library.capital.%' ORDER BY occurred_at`
      )
      .bind(versionId)
      .all<{ action: string; detail: string }>()
    expect(rows.results.map((row) => row.action)).toEqual([
      'library.capital.debt',
      'library.capital.share',
      'library.capital.share'
    ])
    expect(JSON.parse(rows.results[0]?.detail ?? '{}')).toEqual({
      set: true,
      annualRateBp: 800,
      periodsPerYear: 12,
      periods: 24,
      method: 'equal_principal'
    })
    expect(JSON.parse(rows.results[1]?.detail ?? '{}')).toEqual({ set: true, perMille: 262, totalUnits: 100 })
    expect(JSON.parse(rows.results[2]?.detail ?? '{}')).toEqual({
      set: false,
      perMille: null,
      totalUnits: null
    })
  })
})
