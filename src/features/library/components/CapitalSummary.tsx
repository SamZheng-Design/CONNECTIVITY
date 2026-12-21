/**
 * 一版模板的三类投资权益：债权的条款、收入分成的条款，以及这一版没有定全的地方。
 * 前台的店型页和后台的模板详情页共用这一份，只读。
 *
 * 模板可以只给一部分。没给全的地方不算错——套用之后由发起方在项目里补上——
 * 所以这里用「说明」的语气列出来，不用「警告」：发起方照这一版发起项目之前，
 * 看得到哪几处要自己定。
 *
 * 股权没有条款：每一股都一样。哪个角色的一份带几股，在角色表里。
 */
import { Card } from '../../../design/ui/Card'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { Notice } from '../../../design/ui/Notice'
import { REPAYMENT_METHOD_LABELS } from '../../../domain/terms'
import type { TemplateCapitalView } from '../service'

type CapitalSummaryProps = {
  capital: TemplateCapitalView
}

const BP_PER_PERCENT = 100
const PER_MILLE_PER_PERCENT = 10

export function CapitalSummary(props: CapitalSummaryProps) {
  const { debt, share, blockers } = props.capital
  return (
    <div class="space-y-6" data-block="library/CapitalSummary">
      <div class="grid gap-6 lg:grid-cols-2">
        <div data-template-debt={debt === null ? 'none' : 'set'}>
          <Card title="债权的条款">
            {debt === null ? (
              <p class="text-sm leading-relaxed text-ink-mute">这一版没有设债权这一类。</p>
            ) : (
              <DescriptionList
                items={[
                  { label: '年利率', value: `${(debt.annualRateBp / BP_PER_PERCENT).toFixed(2)}%` },
                  { label: '一年折合几期', value: `${debt.periodsPerYear} 期` },
                  { label: '分几期还完', value: `${debt.periods} 期` },
                  { label: '怎么还本', value: REPAYMENT_METHOD_LABELS[debt.method] }
                ]}
              />
            )}
          </Card>
        </div>
        <div data-template-share={share === null ? 'none' : 'set'}>
          <Card title="收入分成的条款">
            {share === null ? (
              <p class="text-sm leading-relaxed text-ink-mute">这一版没有设收入分成这一类。</p>
            ) : (
              <DescriptionList
                items={[
                  {
                    label: '全部认满时合计分',
                    value: `可分配收入的 ${(share.perMille / PER_MILLE_PER_PERCENT).toFixed(1)}%`
                  },
                  { label: '一共多少份', value: `${share.totalUnits} 份` }
                ]}
              />
            )}
          </Card>
        </div>
      </div>

      {blockers.length > 0 && (
        <div data-template-capital-open={blockers.length}>
          <Notice tone="info" title="这一版没有定全，套用之后要在项目里补上。">
            <ul class="list-disc space-y-1 pl-5">
              {blockers.map((blocker) => (
                <li>{blocker}</li>
              ))}
            </ul>
          </Notice>
        </div>
      )}
    </div>
  )
}
