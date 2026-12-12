/**
 * 工程图 · 模块页。一个模块的全部信息：负责什么、页面、文件、依赖、流程、规则、模拟环节。
 */
import { BlueprintShell } from '../components/BlueprintShell'
import { formatDirectory, formatOrdinal } from '../components/format'
import { ModuleChipList } from '../components/ModuleChip'
import { Panel } from '../components/Panel'
import { StatusMark } from '../components/StatusMark'
import type { ModuleView } from '../service'

type ModulePageProps = {
  view: ModuleView
}

/** 列表里的一行：手机宽度下各项上下排，宽屏下左右排。长路径可以在任意位置折行。 */
const ROW = 'grid gap-x-6 gap-y-1 border-b border-line py-2'

export function ModulePage(props: ModulePageProps) {
  const view = props.view
  const module = view.module
  return (
    <BlueprintShell
      title={module.name}
      section="overview"
      trail={[
        { label: '总览', href: '/blueprint' },
        { label: view.system.system.name, href: `/blueprint/systems/${view.system.system.id}` },
        { label: module.name }
      ]}
    >
      <section data-block="blueprint/ModulePage">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 class="text-[28px] font-medium leading-tight tracking-tight">{module.name}</h1>
          <StatusMark status={module.status} withLabel />
        </div>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">{module.summary}</p>
        <dl class="mt-5 flex flex-wrap gap-x-10 gap-y-3 text-xs">
          <div>
            <dt class="text-ink-mute">代码位置</dt>
            <dd class="mt-1 break-all font-mono text-ink">{formatDirectory(module.directory)}</dd>
          </div>
          <div>
            <dt class="text-ink-mute">模块编号</dt>
            <dd class="mt-1 font-mono text-ink">{module.id}</dd>
          </div>
          <div>
            <dt class="text-ink-mute">所属系统</dt>
            <dd class="mt-1 text-ink">{view.system.system.name}</dd>
          </div>
        </dl>
      </section>

      <div class="mt-10 grid gap-x-12 gap-y-8 lg:grid-cols-[1fr_340px]">
        <div class="space-y-8">
          <Panel title="负责什么">
            <ul class="space-y-2 text-sm leading-relaxed text-ink-soft">
              {module.responsibilities.map((responsibility) => (
                <li class="flex gap-3">
                  <span class="mt-2.5 block h-px w-3 shrink-0 bg-ink-faint"></span>
                  <span>{responsibility}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="页面与接口" note={String(module.pages.length)}>
            {module.pages.length === 0 ? (
              <p class="text-xs text-ink-faint">这个模块不直接对外提供页面或接口。</p>
            ) : (
              <ul class="text-xs">
                {module.pages.map((page) => (
                  <li class={`${ROW} sm:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)]`}>
                    <span class="break-all font-mono text-ink">{page.path}</span>
                    <span class="text-ink-soft">{page.name}</span>
                    <span class="text-ink-mute">{page.access}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="文件" note={String(module.files.length)}>
            {module.files.length === 0 ? (
              <p class="text-xs text-ink-faint">尚未开始，还没有文件。</p>
            ) : (
              <ul class="text-xs">
                {module.files.map((file) => (
                  <li class={`${ROW} sm:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]`}>
                    <span class="break-all font-mono text-ink">{file.path}</span>
                    <span class="text-ink-soft">{file.role}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="自动测试" note={String(module.tests.length)}>
            {module.tests.length === 0 ? (
              <p class="text-xs text-ink-faint">
                {module.status === 'planned' ? '尚未开始。' : '这个模块没有单独的测试文件。'}
              </p>
            ) : (
              <ul class="font-mono text-xs text-ink">
                {module.tests.map((testPath) => (
                  <li class={`${ROW} break-all`}>{testPath}</li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside class="space-y-8">
          <Panel title="所属积木">
            <ul class="space-y-2.5 text-xs">
              {view.bricks.map((brick) => (
                <li class="flex items-baseline gap-3">
                  <StatusMark status={brick.status} />
                  <span class="font-mono text-ink">{brick.id}</span>
                  <span class="text-ink-soft">{brick.name}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="它依赖" note={String(view.dependsOn.length)}>
            <ModuleChipList modules={view.dependsOn} emptyText="不依赖其他模块。" />
          </Panel>

          <Panel title="依赖它的" note={String(view.dependedOnBy.length)}>
            <ModuleChipList modules={view.dependedOnBy} emptyText="目前没有模块依赖它。" />
          </Panel>

          <Panel title="参与的流程" note={String(view.flows.length)}>
            {view.flows.length === 0 ? (
              <p class="text-xs text-ink-faint">没有出现在已登记的流程里。</p>
            ) : (
              <ul class="space-y-2.5 text-xs">
                {view.flows.map((flowView) => (
                  <li class="flex items-baseline justify-between gap-3">
                    <a
                      href={`/blueprint/flows/${flowView.flow.id}`}
                      class="text-ink-soft underline-offset-4 hover:text-ink hover:underline"
                    >
                      {flowView.flow.name}
                    </a>
                    <span class="font-mono text-ink-mute">
                      第 {flowView.stepNumbers.map(formatOrdinal).join('、')} 步
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="数据对象" note={String(module.dataObjects.length)}>
            {module.dataObjects.length === 0 ? (
              <p class="text-xs text-ink-faint">不负责读写数据对象。</p>
            ) : (
              <ul class="flex flex-wrap gap-2 text-xs">
                {module.dataObjects.map((dataObject) => (
                  <li class="border border-line px-2 py-1 text-ink-soft">{dataObject}</li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="必须遵守的规则" note={String(view.rules.length)}>
            {view.rules.length === 0 ? (
              <p class="text-xs text-ink-faint">没有专门约束它的核心规则。</p>
            ) : (
              <ul class="space-y-2.5 text-xs leading-relaxed">
                {view.rules.map((rule) => (
                  <li class="flex gap-3">
                    <a href="/blueprint/rules" class="shrink-0 font-mono text-ink hover:underline">
                      {rule.id}
                    </a>
                    <span class="text-ink-soft">{rule.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="模拟环节" note={String(module.simulated.length)}>
            {module.simulated.length === 0 ? (
              <p class="text-xs text-ink-faint">没有模拟环节。</p>
            ) : (
              <ul class="hatch space-y-2 border border-line-strong p-3 text-xs leading-relaxed text-ink-soft">
                {module.simulated.map((item) => (
                  <li class="bg-canvas px-2 py-1">{item}</li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>
    </BlueprintShell>
  )
}
