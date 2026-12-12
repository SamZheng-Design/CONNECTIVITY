/**
 * 页头右侧的身份菜单。登录之后才出现。
 *
 * 负责：显示“我现在代表谁”；列出可以代表的全部身份并切换；去账户页、认证页；退出登录。
 *       运营人员另有一项“运营后台”。
 * 不负责：切换和退出怎样执行（见 src/features/auth）。这里只是把表单提交到 navigation.ts 里约定的网址。
 *
 * 用浏览器自带的 <details> 做展开和收起，不依赖脚本也能用。
 * 脚本（islands/menu.ts）只多做一件事：点菜单外面或按 Esc 时把它收起。
 */
import { ACCESS_LEVEL_LABELS } from '../domain/permissions/levels'
import { IDENTITY_SCOPE_LABELS } from '../domain/permissions/representation'
import { Mark } from '../design/ui/Mark'
import { cx } from '../design/ui/shared'
import { RETURN_TO_PARAMETER } from '../platform/return-to'
import { SUBJECT_KIND_LABELS } from '../platform/viewer'
import type { Viewer, ViewerSubject } from '../platform/viewer'
import { ACCOUNT_PATHS, ADMIN_ENTRY, VERIFY_ENTRY } from './navigation'

type IdentityMenuProps = {
  viewer: Viewer
  /** 当前页面的路径和参数。切换身份之后回到这一页。 */
  location: string
  /**
   * 陈列用：菜单保持展开，排在版面里而不是浮在上面，也不受“点外面收起”的脚本控制。
   * 页面上不要用；陈列页用它时外面要包一层不可操作的容器。
   */
  preview?: boolean
}

const ITEM = 'block w-full px-4 py-2.5 text-left text-sm text-ink-soft hover:bg-sunken hover:text-ink'

/** 一个身份的说明：种类、关系、认证级别。 */
function describe(subject: ViewerSubject): string {
  return [
    SUBJECT_KIND_LABELS[subject.kind],
    IDENTITY_SCOPE_LABELS[subject.scope],
    ACCESS_LEVEL_LABELS[subject.level]
  ].join(' · ')
}

export function IdentityMenu(props: IdentityMenuProps) {
  const { viewer } = props
  const preview = props.preview === true
  return (
    <details
      class="relative"
      open={preview}
      data-block="layouts/IdentityMenu"
      {...(preview ? {} : { 'data-menu': '' })}
    >
      <summary
        class="flex h-8 cursor-pointer list-none items-center gap-2 border border-line-strong bg-surface px-3 text-xs text-ink hover:border-ink [&::-webkit-details-marker]:hidden"
        data-identity-current={viewer.acting.id}
      >
        <span class="sr-only">当前身份：</span>
        <span class="max-w-[9rem] truncate font-medium">{viewer.acting.name}</span>
        <span class="text-ink-mute">{SUBJECT_KIND_LABELS[viewer.acting.kind]}</span>
        <svg class="h-3 w-3 shrink-0 text-ink-mute" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" class="fill-none stroke-current" stroke-width="1.3" />
        </svg>
      </summary>

      <div class={cx('w-72 border border-ink bg-surface', preview ? 'mt-2' : 'absolute right-0 z-40 mt-2')}>
        <form method="post" action={ACCOUNT_PATHS.identity}>
          <input type="hidden" name={RETURN_TO_PARAMETER} value={props.location} />
          <p class="px-4 pb-1 pt-3 text-xs tracking-label text-ink-mute">切换身份</p>
          <ul>
            {viewer.subjects.map((subject) => {
              const current = subject.id === viewer.acting.id
              return (
                <li>
                  <button
                    type="submit"
                    name="subject"
                    value={subject.id}
                    class="relative flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-sunken"
                    aria-current={current ? 'true' : undefined}
                    data-identity-option={subject.id}
                  >
                    <span class="mt-1">
                      <Mark shape={current ? 'solid' : 'hollow'} />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm text-ink">{subject.name}</span>
                      <span class="block text-xs text-ink-mute">{describe(subject)}</span>
                    </span>
                    {current && <span class="shrink-0 text-xs text-ink-mute">当前</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </form>

        <div class="border-t border-line">
          <a href={ACCOUNT_PATHS.account} class={ITEM}>
            账户与身份
          </a>
          {VERIFY_ENTRY.available && (
            <a href={VERIFY_ENTRY.href} class={ITEM} data-account-link="verify">
              {VERIFY_ENTRY.label}
            </a>
          )}
          {viewer.staff && (
            <a href={ADMIN_ENTRY.href} class={ITEM} data-account-link="admin">
              {ADMIN_ENTRY.label}
            </a>
          )}
          <form method="post" action={ACCOUNT_PATHS.logout}>
            <button type="submit" class={ITEM} data-sign-out>
              退出登录
            </button>
          </form>
        </div>

        <p class="border-t border-line px-4 py-2 font-mono text-xs text-ink-faint">
          <span class="sr-only">登录手机号：</span>
          {viewer.phoneMasked}
        </p>
      </div>
    </details>
  )
}
