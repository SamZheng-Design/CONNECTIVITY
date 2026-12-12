/**
 * 工程图 · 核心规则页。每条规则，以及必须遵守它的模块。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { ModuleChipList } from '../components/ModuleChip'
import type { RuleView } from '../service'

type RulesPageProps = {
  rules: RuleView[]
}

export function RulesPage(props: RulesPageProps) {
  return (
    <BlueprintShell title="核心规则" section="rules">
      <section data-block="blueprint/RulesPage">
        <h1 class="text-[28px] font-medium leading-tight tracking-tight">核心规则</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          这 {props.rules.length} 条是整个平台的硬约束。代码必须强制执行，每一条都要有对应的自动测试。
          每条规则下面列出受它约束的模块。
        </p>
      </section>
      <ol class="mt-8 border-t border-ink">
        {props.rules.map((ruleView) => (
          <li class="grid gap-x-10 gap-y-3 border-b border-line py-5 lg:grid-cols-[80px_1fr]">
            <p class="font-mono text-lg leading-none text-ink">{ruleView.rule.id}</p>
            <div>
              <p class="max-w-3xl text-sm leading-relaxed text-ink">{ruleView.rule.text}</p>
              <div class="mt-3">
                <ModuleChipList modules={ruleView.modules} emptyText="还没有模块登记这条规则。" />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </BlueprintShell>
  )
}
