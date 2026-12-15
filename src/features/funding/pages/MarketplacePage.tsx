/**
 * Marketplace：正在募资的项目，按还差多少排。
 *
 * 和首页项目流的分工：首页列的是**全部**公开项目，不管在哪一步；
 * 这一页只列**还在募资、还收得进钱**的那些。来这里的人目的很单一——
 * 找一个可以投的项目，所以别的项目在这里只是干扰。
 *
 * 排序按「募得最少的在前」：快募满的已经不缺人了，差得多的排前面，
 * 钱才流得到需要它的项目上。
 *
 * 列表所有人可见，详情要实名（PRE-SETTING 第 3.3 节）——所以这一页
 * 只给摘要和进度，点进去才是项目页，那里自有门槛。
 */
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ProjectCardGrid } from '../../projects'
import type { ProjectCardData } from '../../projects'
import type { MarketplaceEntry } from '../service'

type MarketplacePageProps = {
  visit: Visit
  /** 正在募资的项目，募得最少的在前。和 entries 一一对应、同序。 */
  cards: ProjectCardData[]
  entries: MarketplaceEntry[]
  /** 访问者够不够格看详情（已实名）。不够的话给一句说明，不拦列表。 */
  canViewDetail: boolean
}

export function MarketplacePage(props: MarketplacePageProps) {
  const totalTarget = props.entries.reduce((sum, item) => sum + item.targetCents, 0)
  const totalTaken = props.entries.reduce((sum, item) => sum + item.takenCents, 0)

  return (
    <SiteShell title="Marketplace" visit={props.visit}>
      <div data-block="funding/Marketplace">
        <PageHeading
          eyebrow="Marketplace"
          title="正在募资的项目"
          lead="只列还收得进钱的项目，还差得多的排在前面。每个项目的条件写在它的角色条款里——认购只选份数，条件不另议。"
        />
      </div>

      {props.entries.length > 0 && (
        <Section title="总览" description="这一页上的项目加起来。">
          <div class="border border-line bg-surface px-5 py-4" data-marketplace-total={totalTaken}>
            <ProgressBar
              label="已认金额"
              value={totalTaken}
              max={Math.max(1, totalTarget)}
              figure={`${props.entries.length} 个项目在募`}
            />
            <p class="mt-2 text-xs text-ink-mute">
              已认 <Money cents={totalTaken} size="sm" />
              ，目标 <Money cents={totalTarget} size="sm" muted />
              。先到先得：剩余份数随时会被别人认走。
            </p>
          </div>
        </Section>
      )}

      {!props.canViewDetail && props.entries.length > 0 && (
        <div class="mt-8">
          <Notice tone="info" title="看条件和认购需要先实名。">
            这一页的列表谁都看得到。点进项目看具体条款、或者要认购的话，
            得先完成个人实名或企业认证——钱的事要对得上人。
          </Notice>
        </div>
      )}

      <Section title="项目" description="按还差多少排：快募满的已经不缺人了，差得多的排前面。">
        {props.entries.length === 0 ? (
          <EmptyState
            title="现在没有项目在募资。"
            description="项目走到募资那一步、并且把出钱的角色开放认购之后，会出现在这里。要看全部公开项目，回首页。"
          />
        ) : (
          <div class="space-y-6">
            <ProjectCardGrid cards={props.cards} />
            <ul class="space-y-2" data-marketplace-progress="true">
              {props.entries.map((entry, index) => (
                <li
                  class="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line py-2 text-xs"
                  key={entry.projectId}
                  data-marketplace-entry={entry.projectId}
                >
                  <span class="text-ink-soft">{props.cards[index]?.name ?? ''}</span>
                  <span class="text-ink-mute tabular-nums">
                    <Money cents={entry.takenCents} size="sm" /> /{' '}
                    <Money cents={entry.targetCents} size="sm" muted /> · {entry.percent}% ·{' '}
                    {entry.openOffers} 个角色在募
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </SiteShell>
  )
}
