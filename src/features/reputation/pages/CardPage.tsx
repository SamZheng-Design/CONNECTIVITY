/**
 * 公开名片：一个主体做过什么、守没守约、别人怎么评价他。
 *
 * **这一页对所有人公开**，不登录也看得到——声誉的意义正在于
 * 没共事过的人也能查。但公开的只有「做过什么、分数多少」，
 * 绝不包括任何一个项目里的金额：那是项目内部的事（R12）。
 *
 * 所以往绩那一段只写「在哪个项目担任过什么角色」，不写他从中拿了多少钱。
 * 想知道金额，得是那个项目里的人。
 */
import { EmptyState } from '../../../design/ui/EmptyState'
import { DemoTag } from '../../../design/ui/Demo'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Tag } from '../../../design/ui/Tag'
import { ROLE_CATEGORY_LABELS } from '../../../domain/reputation'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ScoreBoard } from '../components/ScoreBoard'
import type { CardView } from '../service'

type CardPageProps = {
  visit: Visit
  card: CardView
}

/** 五颗星里亮几颗。用实心和空心区分，不靠颜色。 */
function Stars(props: { value: number }) {
  return (
    <span class="font-mono text-xs tracking-widest text-ink" data-stars={props.value}>
      {'★'.repeat(props.value)}
      <span class="text-ink-faint">{'☆'.repeat(5 - props.value)}</span>
    </span>
  )
}

export function CardPage(props: CardPageProps) {
  const { card } = props
  return (
    <SiteShell title={`${card.name} · 名片`} visit={props.visit}>
      <div data-block="reputation/Card">
        <PageHeading
          eyebrow={card.kind === 'company' ? '企业' : '个人'}
          title={card.name}
          lead="这张名片上的分数全部来自已经发生的事：签没签、该到位的到没到、分账认没认。平台不问「你觉得他靠谱吗」，只看他做过什么。"
          aside={
            <span class="flex flex-wrap items-center gap-2">
              {card.demo && <DemoTag />}
              {card.verified ? <Tag variant="soft">已认证</Tag> : <Tag>未认证</Tag>}
            </span>
          }
        />
      </div>

      <div class="mt-10">
        <Section title="积分" description="每个分数都带着样本数。">
          <ScoreBoard reputation={card.reputation} />
        </Section>

        <Section title="往绩" description="只列走到分账的项目——签了约又黄掉的项目不算数。">
          {card.track.length === 0 ? (
            <EmptyState
              title="还没有走到分账的项目。"
              description="一个项目要走到真的把钱分下去，才会出现在这里。谈到一半、签了约还没分过钱的，都不算。"
            />
          ) : (
            <div class="space-y-3" data-track="true">
              {card.track.map((line) => (
                <div
                  class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border border-line bg-surface px-5 py-4"
                  data-track-line={line.projectId}
                  key={`${line.projectId}-${line.roleName}`}
                >
                  <div class="min-w-0">
                    <a
                      href={`/p/${line.projectId}`}
                      class="text-sm font-medium text-ink underline-offset-4 hover:underline"
                    >
                      {line.projectName}
                    </a>
                    <p class="mt-1 font-mono text-xs text-ink-mute">{line.projectCode}</p>
                  </div>
                  <div class="flex items-center gap-3">
                    <span class="text-sm text-ink">{line.roleName}</span>
                    <Tag variant="soft">{ROLE_CATEGORY_LABELS[line.category]}</Tag>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p class="mt-4 text-xs leading-relaxed text-ink-mute">
            这里不写他从这些项目里拿了多少钱。
            <span class="text-ink">金额是项目内部的事</span>
            ——项目里的人看得到全部，外面的人看不到（R12）。
          </p>
        </Section>

        <Section title="评价" description="同一个项目里共事过的人给的。">
          {card.ratings.length === 0 ? (
            <EmptyState
              title="还没有人评价过。"
              description="评价只能来自同一个项目里共事过的人——没共事过的评价没有依据，平台不收。"
            />
          ) : (
            <div class="space-y-3" data-ratings="true">
              {card.ratings.map((item) => (
                <div class="border border-line bg-surface px-5 py-4" data-rating={item.id} key={item.id}>
                  <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span class="text-sm text-ink">{item.raterName}</span>
                      <Tag variant="soft">{ROLE_CATEGORY_LABELS[item.category]}</Tag>
                      <span class="text-xs text-ink-mute">{item.projectName}</span>
                    </div>
                    <Stars value={item.stars} />
                  </div>
                  {item.note !== '' && (
                    <p class="mt-3 border-l-2 border-ink-faint pl-3 text-xs leading-relaxed text-ink-soft">
                      {item.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>
    </SiteShell>
  )
}
