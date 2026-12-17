/**
 * 平台页面的整页骨架：页头、正文、页脚。所有平台页面都套在它里面。
 *
 * 负责：把三部分按固定的位置排好；内容不满一屏时页脚仍在底部；提供“跳到正文”的键盘入口。
 * 不负责：正文里的版式（用 src/design/ui/Page.tsx 里的 PageHeading 和 Section）。
 *
 * 工程图是内部工具，用自己的外框（src/features/blueprint/components/BlueprintShell.tsx），不用这个。
 */
import type { Child } from 'hono/jsx'
import { Container } from '../design/ui/Page'
import type { Visit } from '../platform/viewer'
import { Document } from './Document'
import type { SiteSection } from './navigation'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

type SiteShellProps = {
  /** 浏览器标签页上的标题。 */
  title: string
  /** 这次访问：谁在看、他在哪一页。由路由用 visitOf 取出后传进来。 */
  visit: Visit
  /** 当前页面属于哪个栏目，页头据此标出当前位置。 */
  current?: SiteSection
  /** 本页需要加载的交互块，写相对 /static/ 的路径。 */
  scripts?: string[]
  children?: Child
}

/** 页头菜单的交互块：点菜单外面或按 Esc 时把它收起。只有登录之后才有菜单，所以只在登录后加载。 */
export const MENU_SCRIPT = 'islands/layouts/menu.js'

export function SiteShell(props: SiteShellProps) {
  const scripts = [...(props.scripts ?? []), ...(props.visit.viewer === null ? [] : [MENU_SCRIPT])]
  return (
    <Document title={props.title} scripts={scripts}>
      <div class="flex min-h-screen flex-col">
        <a
          href="#main"
          class="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:border focus:border-ink focus:bg-surface focus:px-3 focus:py-2 focus:text-sm"
        >
          跳到正文
        </a>
        <SiteHeader
          current={props.current}
          viewer={props.visit.viewer}
          location={props.visit.location}
          unreadCount={props.visit.unreadCount}
        />
        <main id="main" class="flex-1 pb-20 pt-10">
          <Container>{props.children}</Container>
        </main>
        <SiteFooter />
      </div>
    </Document>
  )
}
