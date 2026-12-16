/**
 * 分数板：信用分、评级分、总分，以及分项能力分。
 *
 * 这个组件只做一件事，但那件事很要紧：**把「暂无」和「0 分」显示成两样东西。**
 *
 * 0 分的意思是「他失约过」，暂无的意思是「他还没开始」。
 * 在现实里这两件事差着十万八千里，所以在屏幕上也绝不能长得一样（R10）。
 * 没有分数时这里显示一个短横和一句话，不显示数字、不画进度条。
 *
 * 每个分数后面都跟着样本数：1 次满分和 100 次满分不是一回事，
 * 只给分数不给样本数，等于把这个差别藏起来。
 */
import { ROLE_CATEGORY_LABELS } from '../../../domain/reputation'
import type { Reputation, Score } from '../../../domain/reputation'

type ScoreBoardProps = {
  reputation: Reputation
}

/** 一个分数。没有分数时显示短横，不显示 0。 */
function ScoreCell(props: { label: string; score: Score | null; note: string; slug: string }) {
  return (
    <div class="flex flex-col" data-score={props.slug}>
      <dt class="order-2 mt-2 text-xs text-ink-mute">{props.label}</dt>
      <dd class="order-1 font-mono text-3xl leading-none text-ink tabular-nums">
        {props.score === null ? (
          <span class="text-ink-faint" data-score-empty="true">
            —
          </span>
        ) : (
          <span data-score-value={props.score.value}>{props.score.value}</span>
        )}
      </dd>
      <dd class="order-3 mt-1.5 text-xs leading-relaxed text-ink-faint">
        {props.score === null ? (
          // 这句话是这个组件存在的理由。
          <span data-score-note="empty">还没有记录，不是零分</span>
        ) : (
          <span data-score-samples={props.score.samples}>
            {props.score.samples} 条记录 · {props.note}
          </span>
        )}
      </dd>
    </div>
  )
}

export function ScoreBoard(props: ScoreBoardProps) {
  const { reputation } = props
  return (
    <div data-block="reputation/ScoreBoard">
      <div class="border border-line bg-surface px-5 py-5">
        <dl class="grid grid-cols-3 gap-x-6 gap-y-6" aria-label="各项积分">
          <ScoreCell label="总分" score={reputation.overall} note="履约与互评按 2:1 合成" slug="overall" />
          <ScoreCell label="信用分" score={reputation.credit} note="只看守约" slug="credit" />
          <ScoreCell label="评级分" score={reputation.rating} note="来自成员互评" slug="rating" />
        </dl>

        <p class="mt-5 border-t border-line pt-3 text-xs leading-relaxed text-ink-mute">
          信用分看的是<span class="text-ink">答应的事做没做</span>
          ——签没签、该到位的到没到、分账认没认。
          <span class="text-ink">经营不及预期不扣分</span>
          ：生意没做好是风险，不是失信。只有走到分账的项目才计分，共{' '}
          <span class="font-mono tabular-nums" data-projects-counted={reputation.projectsCounted}>
            {reputation.projectsCounted}
          </span>{' '}
          个。
        </p>
      </div>

      {reputation.abilities.length > 0 && (
        <div class="mt-4 border border-line bg-surface px-5 py-4" data-abilities="true">
          <h3 class="text-xs tracking-label text-ink-mute">分项能力</h3>
          <p class="mt-1.5 text-xs leading-relaxed text-ink-mute">
            出钱靠谱不代表出力也靠谱，所以分开看，不合成一个数。
          </p>
          <dl class="mt-4 space-y-3">
            {reputation.abilities.map((item) => (
              <div
                class="flex items-baseline justify-between gap-4"
                data-ability={item.category}
                key={item.category}
              >
                <dt class="text-sm text-ink">{ROLE_CATEGORY_LABELS[item.category]}</dt>
                <dd class="flex items-baseline gap-3">
                  <span class="text-xs text-ink-faint">{item.score.samples} 条</span>
                  <span class="font-mono text-base text-ink tabular-nums">{item.score.value}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  )
}
