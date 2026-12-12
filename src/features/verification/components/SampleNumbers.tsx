/**
 * 示例号码：演示版本里给看演示的人用的，免得填自己真实的证件号码。整块用“示意”框起来。
 */
import type { Child } from 'hono/jsx'
import { SimulatedRegion } from '../../../design/ui/Simulated'

type SampleNumbersProps = {
  /** 这个号码叫什么，例如“居民身份证号码”。 */
  label: string
  value: string
  children?: Child
}

export function SampleNumbers(props: SampleNumbersProps) {
  return (
    <SimulatedRegion note="实名核验是模拟的：资料不会送到任何认证机构，由运营人员人工审核。请不要填真实的证件号码。">
      <p class="text-xs text-ink-mute">可以直接用这个示例{props.label}（格式和校验位都对，是随手编的）</p>
      <p class="mt-1 break-all font-mono text-base tracking-wider text-ink" data-sample-number>
        {props.value}
      </p>
      {props.children}
    </SimulatedRegion>
  )
}
