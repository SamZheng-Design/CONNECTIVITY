/**
 * 两件与认证级别、运营人员有关的事，都落在账户功能里：
 *   1. 运营人员按手机号登记在名单里，认访问者时顺带查出来；只有运营人员的身份菜单里有“运营后台”。
 *   2. 个人身份实名之后，称呼以认证的姓名为准，不能自己改。
 * 从应用入口发真实的请求，数据库是 wrangler 在本机启动的真实 D1。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createMigratedDatabase } from '../../support/database'
import type { TestDatabase } from '../../support/database'
import { getPage, postForm, signIn } from '../../support/session'
import type { TestEnv } from '../../support/session'

let testDatabase: TestDatabase
let env: TestEnv

beforeAll(async () => {
  testDatabase = await createMigratedDatabase()
  env = { DB: testDatabase.database }
})

afterAll(async () => {
  await testDatabase.dispose()
})

let phoneCounter = 0
function nextPhone(): string {
  phoneCounter += 1
  return `137${String(phoneCounter).padStart(8, '0')}`
}

async function addStaff(phone: string): Promise<void> {
  await env.DB.prepare('INSERT INTO staff (phone, note, created_at) VALUES (?, ?, ?)')
    .bind(phone, '测试用', '2026-12-12T13:30:00.000Z')
    .run()
}

async function homePage(cookie: string): Promise<string> {
  const response = await getPage(env, '/', cookie)
  expect(response.status).toBe(200)
  return response.text()
}

async function personName(phone: string): Promise<string | undefined> {
  const row = await env.DB.prepare(
    `SELECT subjects.name AS name FROM subjects
       JOIN accounts ON accounts.id = subjects.owner_account_id
      WHERE subjects.kind = 'person' AND accounts.phone = ?`
  )
    .bind(phone)
    .first<{ name: string }>()
  return row?.name
}

async function countRenames(): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'subject.renamed'"
  ).first<{ total: number }>()
  return row?.total ?? -1
}

describe('运营人员', () => {
  it('不在名单里：身份菜单里没有“运营后台”', async () => {
    const page = await homePage(await signIn(env, nextPhone()))
    expect(page).toContain('data-block="layouts/IdentityMenu"')
    expect(page).not.toContain('data-account-link="admin"')
    expect(page).not.toContain('href="/admin"')
  })

  it('在名单里：身份菜单里有“运营后台”，指向 /admin', async () => {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    await addStaff(phone)
    const page = await homePage(cookie)
    expect(page).toMatch(/<a href="\/admin"[^>]*data-account-link="admin"/)
    expect(page).toContain('运营后台')
  })

  it('名单按手机号登记，所以可以先登记、后注册', async () => {
    const phone = nextPhone()
    await addStaff(phone)
    expect(await homePage(await signIn(env, phone))).toContain('data-account-link="admin"')
  })

  it('从名单里拿掉之后，下一个请求起就不是运营人员了，不用等他重新登录', async () => {
    const phone = nextPhone()
    await addStaff(phone)
    const cookie = await signIn(env, phone)
    expect(await homePage(cookie)).toContain('data-account-link="admin"')
    await env.DB.prepare('DELETE FROM staff WHERE phone = ?').bind(phone).run()
    expect(await homePage(cookie)).not.toContain('data-account-link="admin"')
  })

  it('名单里只收 11 位的手机号，同一个号码不能登记两次', async () => {
    const insert = (phone: string): Promise<unknown> =>
      env.DB.prepare('INSERT INTO staff (phone, note, created_at) VALUES (?, ?, ?)')
        .bind(phone, '测试用', '2026-12-12T13:30:00.000Z')
        .run()
    await expect(insert('1380000')).rejects.toThrow()
    const phone = nextPhone()
    await insert(phone)
    await expect(insert(phone)).rejects.toThrow()
  })
})

describe('实名之后称呼不能自己改', () => {
  async function verifiedPerson(): Promise<{ phone: string; cookie: string }> {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    await env.DB.prepare(
      `UPDATE subjects SET level = 'verified', name = '张三'
        WHERE kind = 'person' AND owner_account_id = (SELECT id FROM accounts WHERE phone = ?)`
    )
      .bind(phone)
      .run()
    return { phone, cookie }
  }

  it('账户页不再显示改称呼的表单，写明以认证的姓名为准', async () => {
    const { cookie } = await verifiedPerson()
    const page = await (await getPage(env, '/me/account', cookie)).text()
    expect(page).toContain('data-block="auth/NameLocked"')
    expect(page).toContain('称呼：张三')
    expect(page).toContain('以认证的姓名为准')
    expect(page).not.toContain('data-block="auth/RenameForm"')
  })

  it('绕过页面直接提交：不执行，说明原因，称呼没变，也没有留下“改了称呼”的操作记录', async () => {
    const { phone, cookie } = await verifiedPerson()
    const before = await countRenames()
    const response = await postForm(env, '/me/account/name', { name: '李四' }, cookie)
    expect(response.status).toBe(422)
    const page = await response.text()
    expect(page).toContain('这个身份已经实名，称呼以认证的姓名为准，不能修改。')
    expect(page).toContain('data-block="auth/RenameForm"')
    expect(await personName(phone)).toBe('张三')
    expect(await countRenames()).toBe(before)
  })

  it('还没实名的照常可以改', async () => {
    const phone = nextPhone()
    const cookie = await signIn(env, phone)
    const response = await postForm(env, '/me/account/name', { name: '王五' }, cookie)
    expect(response.status).toBe(303)
    expect(await personName(phone)).toBe('王五')
    const page = await (await getPage(env, '/me/account', cookie)).text()
    expect(page).toContain('data-block="auth/RenameForm"')
    expect(page).not.toContain('data-block="auth/NameLocked"')
  })
})
