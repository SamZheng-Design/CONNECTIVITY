/**
 * 陈列页 · 金额与数字。
 */
import type { Child } from 'hono/jsx'
import { formatDateTime } from '../../../design/format/datetime'
import { Money } from '../../../design/ui/Money'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import type { ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type FiguresSectionProps = {
  section: ShowcaseSectionView
  /** 时间格式样品：存储格式的时间。 */
  timeSamples: string[]
}

/** 一行金额样品：左边写传入的是什么，右边是显示结果。 */
function MoneyRow(props: { input: string; children?: Child }) {
  return (
    <li class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-2.5">
      <span class="font-mono text-[11px] text-ink-mute">{props.input}</span>
      <span>{props.children}</span>
    </li>
  )
}

export function FiguresSection(props: FiguresSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/FiguresSection">
      <Specimen name="四种字号" note="小数部分略浅，让整数部分更容易读。">
        <ul class="max-w-xl border-t border-line">
          <MoneyRow input="size=sm · 1234567 分">
            <Money cents={1234567} size="sm" />
          </MoneyRow>
          <MoneyRow input="size=md · 1234567 分">
            <Money cents={1234567} />
          </MoneyRow>
          <MoneyRow input="size=lg · 1234567 分">
            <Money cents={1234567} size="lg" />
          </MoneyRow>
          <MoneyRow input="size=xl · 1234567 分">
            <Money cents={1234567} size="xl" />
          </MoneyRow>
        </ul>
      </Specimen>

      <Specimen
        name="紧凑写法"
        note="一万元及以上写成“万”“亿”，最多两位小数；鼠标停留时显示完整金额。不足一万元照常写。"
      >
        <ul class="max-w-xl border-t border-line">
          <MoneyRow input="compact · 500000000 分">
            <Money cents={500_000_000} compact />
          </MoneyRow>
          <MoneyRow input="compact · 123456700 分">
            <Money cents={123_456_700} compact />
          </MoneyRow>
          <MoneyRow input="compact · 12345678900 分">
            <Money cents={12_345_678_900} compact />
          </MoneyRow>
          <MoneyRow input="compact · 999900 分">
            <Money cents={999_900} compact />
          </MoneyRow>
        </ul>
      </Specimen>

      <Specimen
        name="正负与差额"
        note="负数带负号。显示差额时正数带加号，零不带号。次要的金额用浅一级的墨色。"
      >
        <ul class="max-w-xl border-t border-line">
          <MoneyRow input="-50 分">
            <Money cents={-50} />
          </MoneyRow>
          <MoneyRow input="signed · 158335 分">
            <Money cents={158_335} signed />
          </MoneyRow>
          <MoneyRow input="signed · 0 分">
            <Money cents={0} signed />
          </MoneyRow>
          <MoneyRow input="muted · 266667 分">
            <Money cents={266_667} muted />
          </MoneyRow>
        </ul>
      </Specimen>

      <Specimen
        name="时间"
        note="数据库里存的是 UTC，页面上一律显示北京时间，精确到分钟。第二行换算后跨到了第二天，也跨了年。"
      >
        <ul class="max-w-xl border-t border-line" data-time-samples>
          {props.timeSamples.map((iso) => (
            <MoneyRow input={`存储 · ${iso}`}>
              <span class="font-mono text-sm">{formatDateTime(iso)}</span>
            </MoneyRow>
          ))}
        </ul>
      </Specimen>

      <Specimen name="关键数字" note="一个大号的数，下面写明它是什么。用在页面顶部的概要里。">
        <StatGroup label="关键数字样品">
          <Stat label="角色" value="5" />
          <Stat label="已确认" value="3 / 5" note="按角色计" />
          <Stat label="本期可分配" value={<Money cents={18_326_560} size="lg" />} />
          <Stat
            label="累计已分配"
            value={<Money cents={500_000_000} compact size="lg" />}
            note="截至上一期"
          />
        </StatGroup>
      </Specimen>

      <Specimen name="进度条" note="条的长短和右侧的数字说的是同一件事。数字可以写成更具体的说法。">
        <div class="max-w-xl space-y-5">
          <ProgressBar label="还没开始" value={0} max={5} />
          <ProgressBar label="成局进度" value={3} max={5} figure="3 / 5 个角色" />
          <ProgressBar label="已全部到位" value={5} max={5} />
        </div>
      </Specimen>
    </SectionFrame>
  )
}
