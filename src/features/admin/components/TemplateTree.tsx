/**
 * 目录树：行业 → 业务 → 店型三层，缩进排列。
 * 运营人员建草稿前先在这里看一眼有哪些店型；每个店型后面带一个它的编号，建草稿时要用。
 */
import { EmptyState } from '../../../design/ui/EmptyState'
import { LIBRARY_PATHS } from '../../library'
import type { SectorNode } from '../../library'

type TemplateTreeProps = {
  tree: SectorNode[]
}

export function TemplateTree(props: TemplateTreeProps) {
  if (props.tree.length === 0) {
    return (
      <EmptyState
        title="生意库还是空的。"
        description="先建一个行业，再在它下面建业务和店型，然后才能给店型建模板草稿。"
      />
    )
  }
  return (
    <ul class="space-y-5 text-sm" data-block="admin/TemplateTree">
      {props.tree.map((sector) => (
        <li data-tree-sector={sector.id}>
          <div class="flex flex-wrap items-baseline gap-x-3">
            <a
              href={LIBRARY_PATHS.sector(sector.slug)}
              class="text-ink underline underline-offset-4 hover:text-ink-soft"
            >
              {sector.name}
            </a>
            <span class="font-mono text-xs text-ink-faint">{sector.slug}</span>
          </div>
          {sector.units.length === 0 ? (
            <p class="mt-1 pl-5 text-xs text-ink-mute">这个行业下还没有业务。</p>
          ) : (
            <ul class="mt-2 space-y-3 border-l border-line pl-5">
              {sector.units.map((unit) => (
                <li data-tree-unit={unit.id}>
                  <div class="flex flex-wrap items-baseline gap-x-3">
                    <a
                      href={LIBRARY_PATHS.businessUnit(sector.slug, unit.slug)}
                      class="text-ink-soft underline underline-offset-4 hover:text-ink"
                    >
                      {unit.name}
                    </a>
                    <span class="font-mono text-xs text-ink-faint">{unit.slug}</span>
                  </div>
                  {unit.sbus.length === 0 ? (
                    <p class="mt-1 pl-5 text-xs text-ink-mute">这类生意下还没有店型。</p>
                  ) : (
                    <ul class="mt-1.5 space-y-1.5 border-l border-line pl-5">
                      {unit.sbus.map((sbu) => (
                        <li class="flex flex-wrap items-baseline gap-x-3" data-tree-sbu={sbu.id}>
                          <a
                            href={LIBRARY_PATHS.sbu(sbu.id)}
                            class="text-xs text-ink-soft underline underline-offset-4 hover:text-ink"
                          >
                            {sbu.name}
                          </a>
                          <span class="font-mono text-[0.68rem] text-ink-faint">{sbu.id}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}
