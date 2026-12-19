/**
 * 生意库数据表的实测：三层目录的约束、模板版本“只增不改”这条规矩是不是真的钉死在数据库里。
 * 数据库是 wrangler 在本机启动的真实 D1，触发器和约束都是真的。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newId } from '../../../src/platform/crypto'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'

let testDatabase: TestDatabase
let database: D1Database
let accountId: string

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  database = testDatabase.database
  accountId = newId()
  await database
    .prepare('INSERT INTO accounts (id, phone, created_at) VALUES (?, ?, ?)')
    .bind(accountId, '13900000000', new Date().toISOString())
    .run()
})

afterAll(async () => {
  await testDatabase.dispose()
})

const AT = '2026-12-13T00:00:00.000Z'

/** 建一条三层目录，返回最底下那个店型的编号。 */
async function makeSbu(suffix: string): Promise<string> {
  const sectorId = newId()
  const buId = newId()
  const sbuId = newId()
  await database
    .prepare(
      'INSERT INTO sectors (id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
    )
    .bind(sectorId, `sector-${suffix}`, `行业${suffix}`, '说明', AT, AT)
    .run()
  await database
    .prepare(
      'INSERT INTO business_units (id, sector_id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
    )
    .bind(buId, sectorId, `bu-${suffix}`, `业务${suffix}`, '说明', AT, AT)
    .run()
  await database
    .prepare(
      'INSERT INTO sbus (id, bu_id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
    )
    .bind(sbuId, buId, `sbu-${suffix}`, `店型${suffix}`, '说明', AT, AT)
    .run()
  return sbuId
}

/** 给一个店型建一份草稿。 */
async function makeDraft(sbuId: string, version: number): Promise<string> {
  const id = newId()
  await database
    .prepare(
      `INSERT INTO template_versions
         (id, sbu_id, version, status, summary, note, created_by_account_id, created_at)
       VALUES (?, ?, ?, 'draft', ?, '', ?, ?)`
    )
    .bind(id, sbuId, version, `第 ${version} 版`, accountId, AT)
    .run()
  return id
}

/** 往一个版本里加一个角色。 */
async function addRole(versionId: string, name: string): Promise<string> {
  const id = newId()
  await database
    .prepare(
      `INSERT INTO template_roles
         (id, template_version_id, position, name, category, reward, contribution, benefit)
       VALUES (?, ?, 0, ?, 'labor', 'fixed', '出力', '拿固定报酬')`
    )
    .bind(id, versionId, name)
    .run()
  return id
}

describe('三层目录', () => {
  it('同一个 Sector 下的网址片段不能重复，不同 Sector 下可以同名', async () => {
    const first = await makeSbu('dup-a')
    const row = await database
      .prepare('SELECT bu_id FROM sbus WHERE id = ?')
      .bind(first)
      .first<{ bu_id: string }>()
    const buId = row?.bu_id ?? ''
    await database
      .prepare(
        'INSERT INTO sbus (id, bu_id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
      )
      .bind(newId(), buId, 'repeat', '店型甲', '说明', AT, AT)
      .run()
    await expect(
      database
        .prepare(
          'INSERT INTO sbus (id, bu_id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
        )
        .bind(newId(), buId, 'repeat', '店型乙', '说明', AT, AT)
        .run()
    ).rejects.toThrow()

    // 另一个 BU 下用同一个片段是可以的。
    const other = await makeSbu('dup-b')
    const otherRow = await database
      .prepare('SELECT bu_id FROM sbus WHERE id = ?')
      .bind(other)
      .first<{ bu_id: string }>()
    await expect(
      database
        .prepare(
          'INSERT INTO sbus (id, bu_id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
        )
        .bind(newId(), otherRow?.bu_id ?? '', 'repeat', '店型丙', '说明', AT, AT)
        .run()
    ).resolves.toBeTruthy()
  })

  it('网址片段只收小写字母、数字和连字符', async () => {
    await expect(
      database
        .prepare(
          'INSERT INTO sectors (id, slug, name, summary, position, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
        )
        .bind(newId(), 'Bad Slug', '行业', '说明', AT, AT)
        .run()
    ).rejects.toThrow()
  })
})

describe('模板版本：同一个店型同一时间只有一份草稿', () => {
  it('第二份草稿建不出来', async () => {
    const sbuId = await makeSbu('one-draft')
    await makeDraft(sbuId, 1)
    await expect(makeDraft(sbuId, 2)).rejects.toThrow()
  })

  it('同一个店型的版本号不能重复', async () => {
    const sbuId = await makeSbu('dup-version')
    const draft = await makeDraft(sbuId, 1)
    await addRole(draft, '店长')
    await database
      .prepare(`UPDATE template_versions SET status = 'published', published_at = ? WHERE id = ?`)
      .bind(AT, draft)
      .run()
    await expect(makeDraft(sbuId, 1)).rejects.toThrow()
  })
})

describe('模板版本：发布之后只增不改', () => {
  /** 建一份已发布的版本，返回它的编号和它里面那个角色的编号。 */
  async function makePublished(suffix: string): Promise<{ versionId: string; roleId: string }> {
    const sbuId = await makeSbu(suffix)
    const versionId = await makeDraft(sbuId, 1)
    const roleId = await addRole(versionId, '店长')
    await database
      .prepare(`UPDATE template_versions SET status = 'published', published_at = ? WHERE id = ?`)
      .bind(AT, versionId)
      .run()
    return { versionId, roleId }
  }

  it('改不动内容', async () => {
    const { versionId } = await makePublished('frozen')
    await expect(
      database.prepare(`UPDATE template_versions SET summary = '改一下' WHERE id = ?`).bind(versionId).run()
    ).rejects.toThrow()
  })

  it('加不进新的参数和角色', async () => {
    const { versionId } = await makePublished('no-add')
    await expect(
      database
        .prepare(
          `INSERT INTO template_parameters
             (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source, flow)
           VALUES (?, ?, 0, '房租', 'money', 100, NULL, '元 / 月', 'assumption', 'cost')`
        )
        .bind(newId(), versionId)
        .run()
    ).rejects.toThrow()
    await expect(addRole(versionId, '运营')).rejects.toThrow()
  })

  it('删不掉已有的角色', async () => {
    const { versionId, roleId } = await makePublished('no-remove')
    await expect(
      database.prepare('DELETE FROM template_roles WHERE id = ?').bind(roleId).run()
    ).rejects.toThrow()
    // 版本本身也删不掉：老项目引用着它。
    await expect(
      database.prepare('DELETE FROM template_versions WHERE id = ?').bind(versionId).run()
    ).rejects.toThrow()
  })

  it('发布之后退不回草稿；停用之后复活不了', async () => {
    const { versionId } = await makePublished('forward-only')
    await expect(
      database.prepare(`UPDATE template_versions SET status = 'draft' WHERE id = ?`).bind(versionId).run()
    ).rejects.toThrow()

    await database
      .prepare(`UPDATE template_versions SET status = 'retired', retired_at = ? WHERE id = ?`)
      .bind(AT, versionId)
      .run()
    await expect(
      database.prepare(`UPDATE template_versions SET status = 'published' WHERE id = ?`).bind(versionId).run()
    ).rejects.toThrow()
  })

  it('草稿可以随便改、随便删', async () => {
    const sbuId = await makeSbu('draft-free')
    const versionId = await makeDraft(sbuId, 1)
    const roleId = await addRole(versionId, '店长')
    await expect(
      database.prepare(`UPDATE template_versions SET summary = '改过了' WHERE id = ?`).bind(versionId).run()
    ).resolves.toBeTruthy()
    await expect(
      database.prepare('DELETE FROM template_roles WHERE id = ?').bind(roleId).run()
    ).resolves.toBeTruthy()
    await expect(
      database.prepare('DELETE FROM template_versions WHERE id = ?').bind(versionId).run()
    ).resolves.toBeTruthy()
  })
})

describe('参数的两种形式', () => {
  it('金额必须填 amount_cents，其余形式必须填 value_text', async () => {
    const sbuId = await makeSbu('param-shape')
    const versionId = await makeDraft(sbuId, 1)
    // 金额却没给分数：拒绝。
    await expect(
      database
        .prepare(
          `INSERT INTO template_parameters
             (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source, flow)
           VALUES (?, ?, 0, '房租', 'money', NULL, '一万', '元 / 月', 'assumption', 'cost')`
        )
        .bind(newId(), versionId)
        .run()
    ).rejects.toThrow()
    // 金额给了分数：可以。
    await expect(
      database
        .prepare(
          `INSERT INTO template_parameters
             (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source, flow)
           VALUES (?, ?, 0, '房租', 'money', 1000000, NULL, '元 / 月', 'assumption', 'cost')`
        )
        .bind(newId(), versionId)
        .run()
    ).resolves.toBeTruthy()
  })
})

describe('模板带上规模项、归类和角色的数（DR-049）', () => {
  /** 往一个版本里加一个规模项。 */
  async function addQuantity(versionId: string, key: string): Promise<string> {
    const id = newId()
    await database
      .prepare(
        `INSERT INTO template_quantities (id, template_version_id, position, key, label, unit, value)
         VALUES (?, ?, 0, ?, '场次', '场', 1)`
      )
      .bind(id, versionId, key)
      .run()
    return id
  }

  /** 往一个版本里加一条金额参数，可以指明它跟着哪个规模项变。 */
  async function addParameter(versionId: string, driver: string | null): Promise<string> {
    const id = newId()
    await database
      .prepare(
        `INSERT INTO template_parameters
           (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source,
            flow, driver, period)
         VALUES (?, ?, 0, '票房收入', 'money', 300000000, NULL, '元 / 场', 'assumption', 'revenue', ?, NULL)`
      )
      .bind(id, versionId, driver)
      .run()
    return id
  }

  it('规模项的标识由填的人定：演唱会的 shows 和网球的 courts 都放得进去', async () => {
    const sbuId = await makeSbu('quantity-free')
    const versionId = await makeDraft(sbuId, 1)
    await expect(addQuantity(versionId, 'shows')).resolves.toBeTruthy()
    await expect(addQuantity(versionId, 'courts')).resolves.toBeTruthy()
  })

  it('同一版里标识不能重复；标识只收小写字母开头的小写字母和数字', async () => {
    const sbuId = await makeSbu('quantity-key')
    const versionId = await makeDraft(sbuId, 1)
    await addQuantity(versionId, 'shows')
    await expect(addQuantity(versionId, 'shows')).rejects.toThrow()
    await expect(addQuantity(versionId, 'Shows')).rejects.toThrow()
    await expect(addQuantity(versionId, '1shows')).rejects.toThrow()
    await expect(addQuantity(versionId, 'a')).rejects.toThrow()
  })

  it('参数只能跟着这一版里有的规模项变', async () => {
    const sbuId = await makeSbu('driver-exists')
    const versionId = await makeDraft(sbuId, 1)
    // 这一版里还没有 shows：指过去就拒绝。
    await expect(addParameter(versionId, 'shows')).rejects.toThrow()
    await addQuantity(versionId, 'shows')
    await expect(addParameter(versionId, 'shows')).resolves.toBeTruthy()
    // 不随规模变的不受这一条管。
    await expect(addParameter(versionId, null)).resolves.toBeTruthy()
  })

  it('别的版本里的规模项不算数', async () => {
    const otherVersionId = await makeDraft(await makeSbu('driver-other-a'), 1)
    await addQuantity(otherVersionId, 'shows')
    const versionId = await makeDraft(await makeSbu('driver-other-b'), 1)
    await expect(addParameter(versionId, 'shows')).rejects.toThrow()
  })

  it('还有参数跟着它变的规模项删不掉；参数删了之后才删得掉', async () => {
    const sbuId = await makeSbu('quantity-in-use')
    const versionId = await makeDraft(sbuId, 1)
    const quantityId = await addQuantity(versionId, 'shows')
    const parameterId = await addParameter(versionId, 'shows')
    await expect(
      database.prepare('DELETE FROM template_quantities WHERE id = ?').bind(quantityId).run()
    ).rejects.toThrow()
    await database.prepare('DELETE FROM template_parameters WHERE id = ?').bind(parameterId).run()
    await expect(
      database.prepare('DELETE FROM template_quantities WHERE id = ?').bind(quantityId).run()
    ).resolves.toBeTruthy()
  })

  it('只有金额能算进账里：百分比、数量、文字只能是备注', async () => {
    const sbuId = await makeSbu('flow-money-only')
    const versionId = await makeDraft(sbuId, 1)
    const insert = (flow: string) =>
      database
        .prepare(
          `INSERT INTO template_parameters
             (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source, flow)
           VALUES (?, ?, 0, '上座率', 'percent', NULL, '85%', '', 'assumption', ?)`
        )
        .bind(newId(), versionId, flow)
        .run()
    await expect(insert('revenue')).rejects.toThrow()
    await expect(insert('info')).resolves.toBeTruthy()
    // 归类只有四个词，别的写不进去。
    await expect(insert('income')).rejects.toThrow()
  })

  it('角色的数有范围：比例不超过 100%，金额和权重不为负，基数只有三个词', async () => {
    const sbuId = await makeSbu('role-numbers')
    const versionId = await makeDraft(sbuId, 1)
    const roleId = await addRole(versionId, '投资人')
    const set = (column: string, value: number | string) =>
      database.prepare(`UPDATE template_roles SET ${column} = ? WHERE id = ?`).bind(value, roleId).run()
    await expect(set('per_mille', 1001)).rejects.toThrow()
    await expect(set('per_mille', 125)).resolves.toBeTruthy()
    await expect(set('amount_cents', -1)).rejects.toThrow()
    await expect(set('amount_cents', 12_960_000)).resolves.toBeTruthy()
    await expect(set('weight', -1)).rejects.toThrow()
    await expect(set('weight', 3)).resolves.toBeTruthy()
    await expect(set('base', 'gmv')).rejects.toThrow()
    await expect(set('base', 'distributable')).resolves.toBeTruthy()
  })

  it('发布之后，规模项、参数和角色上的数一个都改不动', async () => {
    const sbuId = await makeSbu('frozen-numbers')
    const versionId = await makeDraft(sbuId, 1)
    const roleId = await addRole(versionId, '房东')
    const quantityId = await addQuantity(versionId, 'shows')
    const parameterId = await addParameter(versionId, 'shows')
    await database
      .prepare(`UPDATE template_versions SET status = 'published', published_at = ? WHERE id = ?`)
      .bind(AT, versionId)
      .run()

    // 改：三张表都拦。模板带着金额和比例，发布后被改掉一个数，照它发起的项目就对不上出处了。
    await expect(
      database.prepare('UPDATE template_quantities SET value = 2 WHERE id = ?').bind(quantityId).run()
    ).rejects.toThrow()
    await expect(
      database.prepare('UPDATE template_parameters SET amount_cents = 1 WHERE id = ?').bind(parameterId).run()
    ).rejects.toThrow()
    await expect(
      database.prepare('UPDATE template_roles SET amount_cents = 1 WHERE id = ?').bind(roleId).run()
    ).rejects.toThrow()
    // 增和删：规模项和参数也拦。
    await expect(addQuantity(versionId, 'courts')).rejects.toThrow()
    await expect(
      database.prepare('DELETE FROM template_parameters WHERE id = ?').bind(parameterId).run()
    ).rejects.toThrow()
    await expect(
      database.prepare('DELETE FROM template_quantities WHERE id = ?').bind(quantityId).run()
    ).rejects.toThrow()
  })
})
