/**
 * 全站页头。所有平台页面一致：左边是标志（回首页），中间是主导航，右边是账户入口。
 *
 * 负责：按 navigation.ts 的条目输出导航；标出当前所在的栏目；标出尚未开放的入口；
 *       没登录时右侧是“登录”，登录后右侧是消息入口和身份菜单（见 IdentityMenu.tsx）。
 * 不负责：未读数怎么算出来的（见 src/features/notifications），这里只负责把它显示出来。
 *
 * 手机宽度下分两行：第一行是标志和账户入口，第二行是可以左右滑动的主导航。
 */
import { ButtonLink } from '../design/ui/Button'
import { Mark } from '../design/ui/Mark'
import { Container } from '../design/ui/Page'
import { cx } from '../design/ui/shared'
import { withReturnTo } from '../platform/return-to'
import type { Viewer } from '../platform/viewer'
import { IdentityMenu } from './IdentityMenu'
import { LOGIN_ENTRY, MESSAGES_ENTRY, SITE_NAVIGATION, UNAVAILABLE_TEXT } from './navigation'
import type { NavigationEntry, SiteSection } from './navigation'

type SiteHeaderProps = {
  /** 当前页面属于哪个栏目。不属于任何栏目时不传。 */
  current?: SiteSection
  /** 主导航的条目。不传时用 navigation.ts 里的全站导航；页面不需要传，自动测试用它检查各种开放状态。 */
  navigation?: NavigationEntry<SiteSection>[]
  /** 登录入口。不传时用 navigation.ts 里的登录入口。 */
  login?: NavigationEntry
  /** 当前登录的访问者。没登录时不传或传 null。 */
  viewer?: Viewer | null
  /** 当前页面的路径和参数。点“登录”时带上它，登录之后回到这一页。 */
  location?: string
  /** 还要办、而且没读过的通知有几条。没登录时不显示。 */
  unreadCount?: number
}

/**
 * 消息入口。登录之后才有。
 *
 * 有待办时数字写在入口上，没有时**不显示 0**：
 * 一个常年挂着的“0”会被眼睛自动忽略，真有事的那天那个“1”也就一起被忽略了。
 */
function MessagesEntry(props: { count: number }) {
  const hasUnread = props.count > 0
  return (
    <a
      href={MESSAGES_ENTRY.href}
      class="flex h-8 items-center gap-1.5 whitespace-nowrap px-3 text-xs text-ink-soft hover:text-ink"
      data-nav-entry={MESSAGES_ENTRY.key}
      data-nav-available="true"
      data-unread-count={String(props.count)}
    >
      <span>{MESSAGES_ENTRY.label}</span>
      {hasUnread && (
        <span
          class="inline-flex h-4 min-w-4 items-center justify-center border border-ink px-1 font-mono text-[10px] leading-none text-ink"
          data-unread-badge
        >
          {props.count}
          <span class="sr-only">条待办没看</span>
        </span>
      )}
    </a>
  )
}

/** 标志：一个 D 字和一个点，与网站图标一致。 */
function BrandMark() {
  return (
    <svg class="h-6 w-6 shrink-0" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" class="fill-ink" />
      <path d="M9 9h6.5a7 7 0 0 1 0 14H9z" class="fill-none stroke-inverse" stroke-width="2.2" />
      <circle cx="23" cy="16" r="2.2" class="fill-inverse" />
    </svg>
  )
}

/**
 * 尚未开放的入口：不是链接，前面有一个浅色空心方块。
 * 外层必须带 relative：里面那段只读给读屏软件的文字是绝对定位的，
 * 不加的话它会逃出可以左右滑动的导航，把整个页面撑宽。
 */
function UnavailableEntry(props: { entry: NavigationEntry }) {
  return (
    <span
      class="relative flex items-center gap-1.5 whitespace-nowrap text-ink-faint"
      aria-disabled="true"
      title={UNAVAILABLE_TEXT}
      data-nav-entry={props.entry.key}
      data-nav-available="false"
    >
      <Mark shape="faint" />
      <span>{props.entry.label}</span>
      <span class="sr-only">（{UNAVAILABLE_TEXT}）</span>
    </span>
  )
}

function NavigationItem(props: { entry: NavigationEntry; current: boolean }) {
  if (!props.entry.available) {
    return <UnavailableEntry entry={props.entry} />
  }
  return (
    <a
      href={props.entry.href}
      class={cx(
        'whitespace-nowrap border-b pb-0.5 transition-colors',
        props.current ? 'border-ink text-ink' : 'border-transparent text-ink-soft hover:text-ink'
      )}
      aria-current={props.current ? 'page' : undefined}
      data-nav-entry={props.entry.key}
      data-nav-available="true"
    >
      {props.entry.label}
    </a>
  )
}

export function SiteHeader(props: SiteHeaderProps) {
  const navigation = props.navigation ?? SITE_NAVIGATION
  const login = props.login ?? LOGIN_ENTRY
  const viewer = props.viewer ?? null
  const hasUnavailable = navigation.some((entry) => !entry.available) || (viewer === null && !login.available)
  // 已经在登录页上时不再带“回到原处”，否则登录之后会回到登录页。
  const loginHref =
    props.location === undefined || props.location.startsWith(login.href)
      ? login.href
      : withReturnTo(login.href, props.location)
  return (
    <header class="border-b border-ink" data-block="layouts/SiteHeader">
      <Container>
        <div class="flex flex-wrap items-center gap-x-10 lg:h-16 lg:flex-nowrap">
          <a href="/" class="order-1 flex items-center gap-2.5 py-4 lg:py-0" aria-label="DeepConnect 首页">
            <BrandMark />
            <span class="text-[15px] font-medium tracking-tight">DeepConnect</span>
          </a>

          <nav
            class="scrollbar-none order-3 w-full overflow-x-auto border-t border-line lg:order-2 lg:w-auto lg:flex-1 lg:border-t-0"
            aria-label="主导航"
          >
            <ul class="flex items-center gap-6 py-3 text-sm lg:py-0">
              {navigation.map((entry) => (
                <li>
                  <NavigationItem entry={entry} current={entry.key === props.current} />
                </li>
              ))}
              {hasUnavailable && (
                <li
                  class="flex items-center gap-1.5 whitespace-nowrap border-l border-line pl-6 text-xs text-ink-faint"
                  aria-hidden="true"
                  data-nav-legend
                >
                  <Mark shape="faint" />
                  <span>{UNAVAILABLE_TEXT}</span>
                </li>
              )}
            </ul>
          </nav>

          <div class="order-2 ml-auto flex items-center text-sm lg:order-3">
            {viewer !== null ? (
              <>
                <MessagesEntry count={props.unreadCount ?? 0} />
                <IdentityMenu viewer={viewer} location={props.location ?? '/'} />
              </>
            ) : login.available ? (
              <ButtonLink href={loginHref} size="sm" data-nav-entry={login.key} data-nav-available="true">
                {login.label}
              </ButtonLink>
            ) : (
              <UnavailableEntry entry={login} />
            )}
          </div>
        </div>
      </Container>
    </header>
  )
}
