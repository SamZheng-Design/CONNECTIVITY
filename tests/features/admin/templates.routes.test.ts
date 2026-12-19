/**
 * 运营后台 · 模板管理的网址测试：从应用入口发真实的请求，走真实的登录流程。
 *
 * 这一份管的是 service 测试管不到的那一层：只有运营人员进得来、表单填错时原页重显并写明原因、
 * 办成之后跳去哪并说哪句话，以及“模板版本只增不改”这条规矩在网址这一层的表现。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TEMPLATE_FAILURES } from '../../../src/features/admin/templates.notices'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'
import { signInStaff } from '../../support/verification'

let testDatabase: TestDatabase
let env: TestEnv
let staffCookie: string

const TEMPLATES = '/admin/templates'

let slugCounter = 0
function nextSlug(prefix: string): string {
  slugCounter += 1
  return `${prefix}-${slugCounter}`
}

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `138${String(phoneCounter).padStart(8, '0')}`
}

/** 一张目录表单共用的四项。 */
function directoryFields(name: string, slug: string): Record<string, string> {
  return { name, slug, summary: '一句话说明', position: '0' }
}

/**
 * 给名称加一个序号，保证全局唯一。
 * 不加的话「丢弃行业」是「发布后丢弃行业」的一部分，下面按名称找编号时会认错。
 */
function uniqueName(name: string): string {
  slugCounter += 1
  return `${name}#${slugCounter}`
}

/** 从模板管理首页的目录树上读出某一项的编号。名称要完整对上，不能只是包含。 */
async function idOfDirectory(field: string, name: string): Promise<string> {
  const page = await (await getPage(env, TEMPLATES, staffCookie)).text()
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // 业务和店型的选项上写的是整条路径（「行业 / 业务」），所以名称对上结尾就行，但必须到结尾为止。
  const pattern = new RegExp(`<option value="([0-9a-f-]{36})"[^>]*>[^<]*?${escaped}</option>`)
  const id = pattern.exec(page)?.[1]
  if (id === undefined) {
    throw new Error(`目录树上没有找到「${name}」（${field}）`)
  }
  return id
}

/** 建一个行业，返回它的编号。 */
async function createSector(name: string): Promise<string> {
  const full = uniqueName(name)
  const response = await postForm(
    env,
    `${TEMPLATES}/sectors`,
    directoryFields(full, nextSlug('sector')),
    staffCookie
  )
  expect(response.status).toBe(303)
  return idOfDirectory('sectorId', full)
}

/** 建一个业务，返回它的编号。 */
async function createBusinessUnit(sectorId: string, name: string): Promise<string> {
  const full = uniqueName(name)
  const response = await postForm(
    env,
    `${TEMPLATES}/business-units`,
    { sectorId, ...directoryFields(full, nextSlug('bu')) },
    staffCookie
  )
  expect(response.status).toBe(303)
  return idOfDirectory('buId', full)
}

/** 建一个店型，返回它的编号。 */
async function createSbu(buId: string, name: string): Promise<string> {
  const full = uniqueName(name)
  const response = await postForm(
    env,
    `${TEMPLATES}/sbus`,
    { buId, ...directoryFields(full, nextSlug('sbu')) },
    staffCookie
  )
  expect(response.status).toBe(303)
  return idOfDirectory('sbuId', full)
}

/** 建一个模板草稿，返回版本编号。 */
async function createDraft(sbuId: string, summary = '标准版'): Promise<string> {
  const response = await postForm(
    env,
    `${TEMPLATES}/drafts`,
    { sbuId, summary, note: '', settlementMode: 'recurring' },
    staffCookie
  )
  expect(response.status).toBe(303)
  const location = response.headers.get('location') ?? ''
  const id = new RegExp(`${TEMPLATES}/([0-9a-f-]{36})`).exec(location)?.[1]
  if (id === undefined) {
    throw new Error(`建草稿之后没有跳到版本页：${location}`)
  }
  return id
}

/** 一条完整的参数表单。 */
function parameterFields(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    label: '月租金',
    kind: 'money',
    value: '129600',
    unit: '元 / 月',
    source: 'fact',
    flow: 'cost',
    // 空着就是不随规模变。要跟着某个规模项变，得先把那个规模项加进这一版。
    driver: '',
    period: '',
    position: '0',
    ...overrides
  }
}

/** 一条完整的规模项表单。 */
function quantityFields(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    key: 'shows',
    label: '场次',
    unit: '场',
    value: '1',
    position: '0',
    ...overrides
  }
}

/** 建一条三层目录，再在最底下建一份空草稿，返回版本编号。 */
async function emptyDraft(name: string): Promise<string> {
  const sectorId = await createSector(`${name}行业`)
  const buId = await createBusinessUnit(sectorId, `${name}业务`)
  const sbuId = await createSbu(buId, `${name}店型`)
  return await createDraft(sbuId)
}

/** 版本页上某个规模项那一行里的编号。删规模项要用。 */
async function quantityIdOf(versionId: string): Promise<string> {
  const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
  const id = /name="quantityId" value="([0-9a-f-]{36})"/.exec(page)?.[1]
  if (id === undefined) {
    throw new Error('版本页上没找到规模项的删除表单')
  }
  return id
}

/** 一条完整的角色表单。 */
function roleFields(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    name: '房东',
    category: 'resource',
    reward: 'fixed',
    stage: 'cost',
    priority: '10',
    basis: '每月固定 129,600 元',
    contribution: '提供场地',
    benefit: '每月收租',
    position: '0',
    ...overrides
  }
}

/** 建一个带着一个角色的草稿，这样它可以发布（发布要求至少有一个角色）。 */
async function draftReadyToPublish(name: string): Promise<string> {
  const sectorId = await createSector(`${name}行业`)
  const buId = await createBusinessUnit(sectorId, `${name}业务`)
  const sbuId = await createSbu(buId, `${name}店型`)
  const versionId = await createDraft(sbuId)
  expect((await postForm(env, `${TEMPLATES}/${versionId}/roles`, roleFields(), staffCookie)).status).toBe(303)
  return versionId
}

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
  staffCookie = await signInStaff(env, '13500000001')
})

afterAll(async () => {
  await testDatabase.dispose()
})

describe('谁进得来', () => {
  it('没登录时带去登录，并记下回来的地方', async () => {
    const response = await getPage(env, TEMPLATES)
    expect(response.status).toBe(302)
    const location = response.headers.get('location') ?? ''
    expect(location).toContain('/login')
    expect(location).toContain(encodeURIComponent(TEMPLATES))
  })

  it('登录了但不是运营人员时进不来', async () => {
    const cookie = await signIn(env, nextPhone())
    const response = await getPage(env, TEMPLATES, cookie)
    expect(response.status).not.toBe(200)
  })

  it('运营人员打开模板管理首页，看得到版本列表和目录树', async () => {
    const response = await getPage(env, TEMPLATES, staffCookie)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('模板管理')
  })

  it('不是运营人员时，建行业的表单也提交不了', async () => {
    const cookie = await signIn(env, nextPhone())
    const response = await postForm(
      env,
      `${TEMPLATES}/sectors`,
      directoryFields('偷偷建的行业', nextSlug('sneak')),
      cookie
    )
    expect(response.status).not.toBe(303)
  })
})

describe('建目录：行业、业务、店型', () => {
  it('三层依次建出来，首页上都看得到', async () => {
    const sectorId = await createSector('文体娱乐')
    const buId = await createBusinessUnit(sectorId, '网球')
    await createSbu(buId, '自建室内中心')

    const page = await (await getPage(env, TEMPLATES, staffCookie)).text()
    expect(page).toContain('文体娱乐')
    expect(page).toContain('网球')
    expect(page).toContain('自建室内中心')
  })

  it('名称空着时原页重显，写明哪里不对', async () => {
    const response = await postForm(
      env,
      `${TEMPLATES}/sectors`,
      { name: '   ', slug: nextSlug('blank'), summary: '一句话说明', position: '0' },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请填写名称。')
  })

  it('网址片段带大写和空格时，写明只能用小写字母数字和连字符', async () => {
    const response = await postForm(
      env,
      `${TEMPLATES}/sectors`,
      { name: '片段不合规', slug: 'Bad Slug!', summary: '一句话说明', position: '0' },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('网址片段只能用小写字母、数字和连字符')
  })

  it('同一层里网址片段重复时，说明已经有一个了', async () => {
    const slug = nextSlug('dup')
    expect(
      (await postForm(env, `${TEMPLATES}/sectors`, directoryFields('先建的', slug), staffCookie)).status
    ).toBe(303)
    const response = await postForm(env, `${TEMPLATES}/sectors`, directoryFields('后建的', slug), staffCookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('名称或网址片段已经被占用。')
  })

  it('建业务时没选行业，写明要选一个', async () => {
    const response = await postForm(
      env,
      `${TEMPLATES}/business-units`,
      { sectorId: '', ...directoryFields('没选行业的业务', nextSlug('nosector')) },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择所属行业。')
  })

  it('建店型时没选业务，写明要选一个', async () => {
    const response = await postForm(
      env,
      `${TEMPLATES}/sbus`,
      { buId: '', ...directoryFields('没选业务的店型', nextSlug('nobu')) },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择所属业务。')
  })
})

describe('建模板草稿', () => {
  it('建出来之后跳到版本页，说明它现在是草稿', async () => {
    const sectorId = await createSector('草稿行业')
    const buId = await createBusinessUnit(sectorId, '草稿业务')
    const sbuId = await createSbu(buId, '草稿店型')

    const response = await postForm(
      env,
      `${TEMPLATES}/drafts`,
      { sbuId, summary: '第一版', note: '先放个架子', settlementMode: 'recurring' },
      staffCookie
    )
    expect(response.status).toBe(303)
    const location = response.headers.get('location') ?? ''
    expect(location).toContain('draft_created')

    const page = await (await getPage(env, location.split('?')[0] ?? '', staffCookie)).text()
    expect(page).toContain('第一版')
  })

  it('没选店型时原页重显，写明要选一个', async () => {
    const response = await postForm(
      env,
      `${TEMPLATES}/drafts`,
      { sbuId: '', summary: '没选店型', note: '', settlementMode: 'recurring' },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择一个店型。')
  })

  it('同一个店型同时只能有一份草稿', async () => {
    const sectorId = await createSector('一份草稿行业')
    const buId = await createBusinessUnit(sectorId, '一份草稿业务')
    const sbuId = await createSbu(buId, '一份草稿店型')
    await createDraft(sbuId, '已经有的草稿')

    const response = await postForm(
      env,
      `${TEMPLATES}/drafts`,
      { sbuId, summary: '再来一份', note: '', settlementMode: 'recurring' },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('草稿')
  })

  it('版本编号的格式不对时“页面不存在”', async () => {
    expect((await getPage(env, `${TEMPLATES}/不是编号`, staffCookie)).status).toBe(404)
  })

  it('根本没有这一版时“页面不存在”', async () => {
    const response = await getPage(env, `${TEMPLATES}/00000000-0000-4000-8000-000000000000`, staffCookie)
    expect(response.status).toBe(404)
  })
})

describe('往草稿里加规模项', () => {
  it('加一个规模项，版本页上看得到它', async () => {
    const versionId = await emptyDraft('规模项')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities`,
      quantityFields({ key: 'courts', label: '场地数', unit: '片', value: '4' }),
      staffCookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('quantity_added')

    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('场地数')
    expect(page).toContain('courts')
  })

  it('标识带大写或汉字时原页重显，填过的内容还在', async () => {
    const versionId = await emptyDraft('标识不对')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities`,
      quantityFields({ key: '场次', label: '演出场次' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('演出场次')
  })

  it('五栏都填错时，五栏各自写明哪里不对', async () => {
    const versionId = await emptyDraft('全填错')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities`,
      { key: '', label: '', unit: '一二三四五六七八九十一二三四五六七八九十', value: '很多', position: '-1' },
      staffCookie
    )
    expect(response.status).toBe(422)
    const page = await response.text()
    // 五栏的输入框都标成了「填错」。
    expect(page.match(/aria-invalid="true"/g)?.length ?? 0).toBeGreaterThanOrEqual(5)
  })

  it('同一版里标识不能重复', async () => {
    const versionId = await emptyDraft('标识重复')
    expect(
      (await postForm(env, `${TEMPLATES}/${versionId}/quantities`, quantityFields(), staffCookie)).status
    ).toBe(303)
    const again = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities`,
      quantityFields({ label: '另一个场次' }),
      staffCookie
    )
    expect(again.status).toBe(422)
    expect(await again.text()).toContain(TEMPLATE_FAILURES.duplicate_key.title)
  })

  it('没有参数跟着它变的规模项可以删', async () => {
    const versionId = await emptyDraft('删规模项')
    await postForm(env, `${TEMPLATES}/${versionId}/quantities`, quantityFields(), staffCookie)
    const quantityId = await quantityIdOf(versionId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities/remove`,
      { quantityId },
      staffCookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('quantity_removed')
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('还没有规模项。')
  })

  it('还有参数跟着它变的规模项删不掉，说明先处理那些参数', async () => {
    const versionId = await emptyDraft('删不掉的规模项')
    await postForm(env, `${TEMPLATES}/${versionId}/quantities`, quantityFields(), staffCookie)
    await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ label: '票房收入', flow: 'revenue', driver: 'shows' }),
      staffCookie
    )
    const quantityId = await quantityIdOf(versionId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities/remove`,
      { quantityId },
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain(TEMPLATE_FAILURES.quantity_in_use.title)
  })

  it('要删的规模项不在这一版里时，说明找不到', async () => {
    const versionId = await emptyDraft('删别人的规模项')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities/remove`,
      { quantityId: '00000000-0000-4000-8000-000000000000' },
      staffCookie
    )
    expect(response.status).toBe(422)
  })

  it('规模项编号的格式不对时“页面不存在”', async () => {
    const versionId = await emptyDraft('规模项编号不对')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities/remove`,
      { quantityId: '不是编号' },
      staffCookie
    )
    expect(response.status).toBe(404)
  })

  it('不是运营人员时，规模项加不了也删不了', async () => {
    const versionId = await emptyDraft('外人加规模项')
    const cookie = await signIn(env, nextPhone())
    expect(
      (await postForm(env, `${TEMPLATES}/${versionId}/quantities`, quantityFields(), cookie)).status
    ).not.toBe(303)
    expect(
      (
        await postForm(
          env,
          `${TEMPLATES}/${versionId}/quantities/remove`,
          { quantityId: '00000000-0000-4000-8000-000000000000' },
          cookie
        )
      ).status
    ).not.toBe(303)
  })

  it('发布之后规模项加不进去：模板版本只增不改', async () => {
    const versionId = await draftReadyToPublish('发布后加规模项')
    expect((await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)).status).toBe(303)
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/quantities`,
      quantityFields(),
      staffCookie
    )
    expect(response.status).toBe(422)
  })
})

describe('往草稿里加参数', () => {
  it('加一条金额参数，版本页上看得到它', async () => {
    const sectorId = await createSector('参数行业')
    const buId = await createBusinessUnit(sectorId, '参数业务')
    const sbuId = await createSbu(buId, '参数店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields(),
      staffCookie
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('parameter_added')

    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('月租金')
  })

  it('金额填了字母时原页重显，写明金额该怎么填', async () => {
    const sectorId = await createSector('金额不对行业')
    const buId = await createBusinessUnit(sectorId, '金额不对业务')
    const sbuId = await createSbu(buId, '金额不对店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ value: '一万二' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('金额请填数字')
  })

  it('来源是“待补”时可以不填数值，页面上写“待补”而不是 0（核心规则 R10）', async () => {
    const sectorId = await createSector('待补行业')
    const buId = await createBusinessUnit(sectorId, '待补业务')
    const sbuId = await createSbu(buId, '待补店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ label: '水电费', kind: 'text', value: '', source: 'todo', flow: 'info' }),
      staffCookie
    )
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('待补')
  })

  it('数值形式没选时原页重显，写明要选', async () => {
    const sectorId = await createSector('没选形式行业')
    const buId = await createBusinessUnit(sectorId, '没选形式业务')
    const sbuId = await createSbu(buId, '没选形式店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ kind: '' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择数值形式。')
  })

  it('跟着一个这一版里没有的规模项时原页重显，写明先把它加上', async () => {
    const versionId = await emptyDraft('没有规模项')

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ driver: 'shows' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('这个规模项不在这一版里。')
  })

  it('规模项叫什么由填的人定：演唱会的「场次」填得进去，参数可以跟着它变', async () => {
    // 这一条守的是 PRE-SETTING 第 1.1.1 节：业务词汇是数据，不是代码。
    // 原先「跟着什么变」是写死的网球词汇，演唱会的场次填不进去（DR-049）。
    const versionId = await emptyDraft('演唱会')
    expect(
      (await postForm(env, `${TEMPLATES}/${versionId}/quantities`, quantityFields(), staffCookie)).status
    ).toBe(303)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({
        label: '票房收入',
        flow: 'revenue',
        value: '3000000',
        unit: '元 / 场',
        driver: 'shows'
      }),
      staffCookie
    )
    expect(response.status).toBe(303)

    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('票房收入')
    expect(page).toContain('收入')
    expect(page).toContain('场次')
  })

  it('没选算在哪时原页重显，写明要选', async () => {
    const versionId = await emptyDraft('没选归类')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ flow: '' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择这一项算在哪。')
  })

  it('数值形式不是金额却要算进账里时拦住：一段文字不能被当成 0 元', async () => {
    const versionId = await emptyDraft('文字进账')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ kind: 'text', value: '按合同', flow: 'cost' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('只有金额能算进账里。')
  })

  it('一次性的投入可以写明发生在第几期；期数填得不对时原页重显', async () => {
    const versionId = await emptyDraft('期数')
    const good = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ label: '装修', flow: 'investment', value: '800000', unit: '元', period: '0' }),
      staffCookie
    )
    expect(good.status).toBe(303)
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('一次性投入')

    const bad = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields({ period: '第一期' }),
      staffCookie
    )
    expect(bad.status).toBe(422)
    expect(await bad.text()).toContain('期数')
  })

  it('参数编号的格式不对时“页面不存在”', async () => {
    const sectorId = await createSector('删参数行业')
    const buId = await createBusinessUnit(sectorId, '删参数业务')
    const sbuId = await createSbu(buId, '删参数店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters/remove`,
      { parameterId: '不是编号' },
      staffCookie
    )
    expect(response.status).toBe(404)
  })
})

describe('往草稿里加角色', () => {
  it('加一个成本段的角色，版本页上按段分开显示', async () => {
    const sectorId = await createSector('角色行业')
    const buId = await createBusinessUnit(sectorId, '角色业务')
    const sbuId = await createSbu(buId, '角色店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(env, `${TEMPLATES}/${versionId}/roles`, roleFields(), staffCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('role_added')

    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('房东')
    expect(page).toContain('成本段')
  })

  it('加一个分配段的角色：投资人从可分配收入里分', async () => {
    const sectorId = await createSector('分配段行业')
    const buId = await createBusinessUnit(sectorId, '分配段业务')
    const sbuId = await createSbu(buId, '分配段店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({
        name: '投资人',
        category: 'capital',
        reward: 'revenue_share',
        stage: 'distribution',
        priority: '',
        basis: '分成基数 × 比例',
        contribution: '出资',
        benefit: '按月分成'
      }),
      staffCookie
    )
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('投资人')
    expect(page).toContain('分配段')
  })

  it('没选在哪一段结算时原页重显', async () => {
    const sectorId = await createSector('没选段行业')
    const buId = await createBusinessUnit(sectorId, '没选段业务')
    const sbuId = await createSbu(buId, '没选段店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ stage: '' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择在哪一段结算。')
  })

  it('没选收益形式时原页重显', async () => {
    const sectorId = await createSector('没选收益行业')
    const buId = await createBusinessUnit(sectorId, '没选收益业务')
    const sbuId = await createSbu(buId, '没选收益店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ reward: '' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请选择收益形式。')
  })

  it('贡献条款空着时原页重显', async () => {
    const sectorId = await createSector('没写条款行业')
    const buId = await createBusinessUnit(sectorId, '没写条款业务')
    const sbuId = await createSbu(buId, '没写条款店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ contribution: '  ' }),
      staffCookie
    )
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('请填写条款。')
  })

  it('模板可以给角色一个默认的数：固定报酬给金额，版本页上看得到', async () => {
    // 原先模板的角色只有一句文字，套用到项目里固定报酬是 0 元（DR-049）。
    const versionId = await emptyDraft('角色带数')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ amount: '129600' }),
      staffCookie
    )
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('129,600')
  })

  it('收入分成给比例和基数；只填比例不选基数时原页重显', async () => {
    const versionId = await emptyDraft('分成带数')
    const share = { name: '投资人', category: 'capital', reward: 'revenue_share', stage: 'distribution' }

    const missingBase = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ ...share, percent: '12.5' }),
      staffCookie
    )
    expect(missingBase.status).toBe(422)
    expect(await missingBase.text()).toContain('请选择按哪个数分成。')

    const good = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ ...share, percent: '12.5', base: 'distributable' }),
      staffCookie
    )
    expect(good.status).toBe(303)
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('12.5%')
    expect(page).toContain('可分配现金')
  })

  it('股权给权重', async () => {
    const versionId = await emptyDraft('股权带数')
    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({
        name: '发起方',
        category: 'coordination',
        reward: 'equity',
        stage: 'distribution',
        weight: '3'
      }),
      staffCookie
    )
    expect(response.status).toBe(303)
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('发起方')
  })

  it('默认的数填得不对时原页重显：金额、比例、权重各说各的', async () => {
    const versionId = await emptyDraft('角色数填错')
    const amount = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ amount: '十万' }),
      staffCookie
    )
    expect(amount.status).toBe(422)
    expect(await amount.text()).toContain('金额请填数字')

    const percent = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ reward: 'revenue_share', stage: 'distribution', percent: '150', base: 'revenue' }),
      staffCookie
    )
    expect(percent.status).toBe(422)

    const weight = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles`,
      roleFields({ reward: 'equity', stage: 'distribution', weight: '一半' }),
      staffCookie
    )
    expect(weight.status).toBe(422)
  })

  it('不给默认的数也行：页面上写明由发起方定，而不是显示 0', async () => {
    const versionId = await emptyDraft('角色不带数')
    expect((await postForm(env, `${TEMPLATES}/${versionId}/roles`, roleFields(), staffCookie)).status).toBe(
      303
    )
    const page = await (await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).text()
    expect(page).toContain('data-role-default="none"')
  })

  it('角色编号的格式不对时“页面不存在”', async () => {
    const sectorId = await createSector('删角色行业')
    const buId = await createBusinessUnit(sectorId, '删角色业务')
    const sbuId = await createSbu(buId, '删角色店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/roles/remove`,
      { roleId: '不是编号' },
      staffCookie
    )
    expect(response.status).toBe(404)
  })
})

describe('发布、停用、丢弃', () => {
  it('没有角色的草稿发布不了，说明至少要有一个角色', async () => {
    const sectorId = await createSector('没角色行业')
    const buId = await createBusinessUnit(sectorId, '没角色业务')
    const sbuId = await createSbu(buId, '没角色店型')
    const versionId = await createDraft(sbuId)

    const response = await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('角色')
  })

  it('有角色的草稿可以发布，之后版本页上不再是草稿', async () => {
    const versionId = await draftReadyToPublish('可发布')
    const response = await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('published')
  })

  it('发布之后不能再往里加参数：模板版本只增不改', async () => {
    const versionId = await draftReadyToPublish('发布后加参数')
    expect((await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)).status).toBe(303)

    const response = await postForm(
      env,
      `${TEMPLATES}/${versionId}/parameters`,
      parameterFields(),
      staffCookie
    )
    expect(response.status).toBe(422)
  })

  it('发布之后不能再丢弃：丢弃只对草稿有效', async () => {
    const versionId = await draftReadyToPublish('发布后丢弃')
    expect((await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)).status).toBe(303)

    const response = await postForm(env, `${TEMPLATES}/${versionId}/discard`, {}, staffCookie)
    expect(response.status).toBe(422)
  })

  it('草稿可以丢弃，丢掉之后回列表，版本页不存在了', async () => {
    const sectorId = await createSector('丢弃行业')
    const buId = await createBusinessUnit(sectorId, '丢弃业务')
    const sbuId = await createSbu(buId, '丢弃店型')
    const versionId = await createDraft(sbuId, '要丢掉的草稿')

    const response = await postForm(env, `${TEMPLATES}/${versionId}/discard`, {}, staffCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('discarded')
    expect((await getPage(env, `${TEMPLATES}/${versionId}`, staffCookie)).status).toBe(404)
  })

  it('已发布的版本可以停用', async () => {
    const versionId = await draftReadyToPublish('停用')
    expect((await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)).status).toBe(303)

    const response = await postForm(env, `${TEMPLATES}/${versionId}/retire`, {}, staffCookie)
    expect(response.status).toBe(303)
    expect(response.headers.get('location') ?? '').toContain('retired')
  })

  it('还是草稿的版本停用不了', async () => {
    const versionId = await draftReadyToPublish('草稿不能停用')
    const response = await postForm(env, `${TEMPLATES}/${versionId}/retire`, {}, staffCookie)
    expect(response.status).toBe(422)
  })
})

describe('按状态筛选版本列表', () => {
  it('列表可以按状态筛，筛出来的页面照常打开', async () => {
    const versionId = await draftReadyToPublish('筛选')
    expect((await postForm(env, `${TEMPLATES}/${versionId}/publish`, {}, staffCookie)).status).toBe(303)

    for (const status of ['draft', 'published', 'retired', '乱写的']) {
      const response = await getPage(env, `${TEMPLATES}?status=${encodeURIComponent(status)}`, staffCookie)
      expect(response.status).toBe(200)
    }
  })
})
