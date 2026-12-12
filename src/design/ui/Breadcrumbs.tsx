/**
 * 面包屑：当前页面在站内的位置，从上级到本页。最后一级是本页，不带链接。
 */

export type Crumb = {
  label: string
  /** 上级页面的网址。最后一级（本页）不写。 */
  href?: string
}

type BreadcrumbsProps = {
  items: Crumb[]
}

export function Breadcrumbs(props: BreadcrumbsProps) {
  return (
    <nav aria-label="当前位置" data-breadcrumbs>
      <ol class="flex flex-wrap items-center gap-2 text-xs text-ink-mute">
        {props.items.map((crumb, index) => (
          <li class="flex items-center gap-2">
            {index > 0 && (
              <span class="text-ink-faint" aria-hidden="true">
                /
              </span>
            )}
            {crumb.href !== undefined ? (
              <a href={crumb.href} class="transition-colors hover:text-ink">
                {crumb.label}
              </a>
            ) : (
              <span class="text-ink" aria-current="page">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
