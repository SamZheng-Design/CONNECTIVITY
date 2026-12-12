/**
 * 身份菜单里的“运营后台”：只有运营人员才看得到。
 */
import { describe, expect, it } from 'vitest'
import { IdentityMenu } from '../../src/layouts/IdentityMenu'
import { ADMIN_ENTRY } from '../../src/layouts/navigation'
import type { Viewer, ViewerSubject } from '../../src/platform/viewer'
import { render } from '../support/render'

const PERSON: ViewerSubject = {
  id: 'person-1',
  kind: 'person',
  name: '甲',
  level: 'registered',
  scope: 'owner'
}

function viewer(staff: boolean): Viewer {
  return {
    accountId: 'account-1',
    sessionId: 'session-1',
    phoneMasked: '138****0000',
    sessionExpiresAt: '2027-01-11T13:30:00.000Z',
    staff,
    acting: PERSON,
    subjects: [PERSON]
  }
}

describe('IdentityMenu · 运营后台入口', () => {
  it('入口的名称和网址', () => {
    expect(ADMIN_ENTRY).toEqual({ label: '运营后台', href: '/admin' })
  })

  it('运营人员：菜单里多一项“运营后台”', async () => {
    const page = await render(IdentityMenu({ viewer: viewer(true), location: '/' }))
    expect(page).toMatch(/<a href="\/admin"[^>]*data-account-link="admin"[^>]*>运营后台<\/a>/)
  })

  it('不是运营人员：没有这一项，页面里也不出现后台的网址', async () => {
    const page = await render(IdentityMenu({ viewer: viewer(false), location: '/' }))
    expect(page).not.toContain('data-account-link="admin"')
    expect(page).not.toContain(ADMIN_ENTRY.href)
    expect(page).not.toContain(ADMIN_ENTRY.label)
  })
})
