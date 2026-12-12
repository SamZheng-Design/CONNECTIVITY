/**
 * 工程图各页共用的外框：页头、导航、面包屑、页脚。
 */
import type { Child } from 'hono/jsx'
import { Document } from '../../../layouts/Document'
import { BUILD_ID } from '../../../platform/build'

/** 导航里的四个入口。 */
export type BlueprintSection = 'overview' | 'flows' | 'rules' | 'bricks'

/** 面包屑里的一级。最后一级不带链接。 */
export type Crumb = {
  label: string
  href?: string
}

type BlueprintShellProps = {
  /** 浏览器标签页标题。 */
  title: string
  /** 当前所在的导航入口。 */
  section: BlueprintSection
  /** 面包屑。总览页不需要。 */
  trail?: Crumb[]
  /** 本页需要加载的交互块。 */
  scripts?: string[]
  children?: Child
}

const NAVIGATION: { section: BlueprintSection; label: string; href: string }[] = [
  { section: 'overview', label: '总览', href: '/blueprint' },
  { section: 'flows', label: '流程', href: '/blueprint/flows' },
  { section: 'rules', label: '规则', href: '/blueprint/rules' },
  { section: 'bricks', label: '积木', href: '/blueprint/bricks' }
]

export function BlueprintShell(props: BlueprintShellProps) {
  const trail = props.trail ?? []
  return (
    <Document title={props.title} scripts={props.scripts}>
      <div class="mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12">
        <header
          class="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-b border-ink py-5"
          data-block="blueprint/BlueprintShell"
        >
          <a href="/blueprint" class="flex items-baseline gap-3">
            <span class="text-[15px] font-medium tracking-tight">DeepConnect Connectivity</span>
            <span class="text-xs tracking-[0.14em] text-ink-mute">工程图</span>
          </a>
          <nav class="flex items-baseline gap-6 text-sm" aria-label="工程图导航">
            {NAVIGATION.map((item) => (
              <a
                href={item.href}
                class={
                  item.section === props.section
                    ? 'border-b border-ink pb-0.5 text-ink'
                    : 'border-b border-transparent pb-0.5 text-ink-mute transition-colors hover:text-ink'
                }
                aria-current={item.section === props.section ? 'page' : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </header>

        {trail.length > 0 && (
          <nav class="flex flex-wrap items-center gap-2 pt-5 text-xs text-ink-mute" aria-label="当前位置">
            {trail.map((crumb, index) => (
              <span class="flex items-center gap-2">
                {index > 0 && <span class="text-ink-faint">/</span>}
                {crumb.href !== undefined ? (
                  <a href={crumb.href} class="transition-colors hover:text-ink">
                    {crumb.label}
                  </a>
                ) : (
                  <span class="text-ink">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}

        <main class="pb-20 pt-8">{props.children}</main>

        <footer class="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-line py-6 text-xs text-ink-mute">
          <span>
            本图由代码里的登记表生成，登记表在 <span class="font-mono">src/features/blueprint/registry</span>
          </span>
          <span class="font-mono">构建 {BUILD_ID}</span>
        </footer>
      </div>
    </Document>
  )
}
