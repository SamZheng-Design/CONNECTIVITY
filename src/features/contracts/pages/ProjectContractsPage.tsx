/**
 * 项目页 · 合约：按方案版本生成的合约，各方逐张签署。
 *
 * 四页的分工，这条线不能混：
 *   生意   这门生意怎么算。活的，发起方随时改。
 *   各方   这一项由谁来分。活的。
 *   方案   发布那一刻的快照。冻住的（R5）。
 *   合约   按方案生成，一行参与一份（R3）；经济条款取自方案（R6）。
 *
 * **签字是分水岭。** 签字之前发起方一个人说了算：改方案、重出合约都行。
 * 签字之后一个人说了不算：那一份谁也动不了，要变更得取得项目约定的授权。
 *
 * 平台不做签约本身：条款送去电子签机构，接回一个编号
 * （docs/PRE-SETTING.md 第 12.0 节）。现阶段是模拟实现，界面上带「示意」。
 */
import { Button, ButtonLink } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Tabs } from '../../../design/ui/Tabs'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ContractCard } from '../components/ContractCard'
import type { ContractsView } from '../service'

type ProjectContractsPageProps = {
  visit: Visit
  project: { id: string; name: string; code: string; href: string }
  paths: {
    model: string
    roles: string
    proposal: string
    contracts: string
    generate: string
    sign: string
  }
  view: ContractsView
  notice?: NoticeMessage | null
}

export function ProjectContractsPage(props: ProjectContractsPageProps) {
  const view = props.view

  return (
    <SiteShell title={`${props.project.name} · 合约`} visit={props.visit}>
      <div data-block="contracts/ProjectContracts">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="按方案版本生成的合约，各方签自己那一份。一行参与一份合约：同一个人兼两个角色就是两份，分开签。"
        />
      </div>

      <div class="mt-8">
        <Tabs
          label="项目页签"
          items={[
            { label: '概览', href: props.project.href },
            { label: '生意', href: props.paths.model },
            { label: '各方', href: props.paths.roles },
            { label: '方案', href: props.paths.proposal },
            {
              label: '合约',
              href: props.paths.contracts,
              active: true,
              count: view.totalCount
            }
          ]}
        />
      </div>

      {props.notice !== null && props.notice !== undefined && (
        <div class="mt-6">
          <Notice tone={props.notice.tone} title={props.notice.title}>
            {props.notice.text}
          </Notice>
        </div>
      )}

      {/*
        访问者自己待签的那几份放在最上面。
        被动方（线下谈定的房东、员工）进来只关心这一件事：我要签的是什么。
      */}
      {view.mine.length > 0 && (
        <div class="mt-8" data-my-contracts="true">
          <Notice tone="info" title={`你有 ${view.mine.length} 份合约待签。`}>
            {`${view.mine.map((item) => item.roleName).join('、')}。看清条款再签——签了之后谁也改不动。`}
          </Notice>
        </div>
      )}

      {view.currentVersion === null ? (
        <div class="mt-10">
          <EmptyState
            title="还没有方案，生成不了合约。"
            description="合约的经济条款取自方案版本（R6）。先去「方案」那一页把谈定的条件定格成一版，再回来生成合约。"
            action={<ButtonLink href={props.paths.proposal}>去发布方案</ButtonLink>}
          />
        </div>
      ) : (
        <>
          <div class="mt-10">
            <Section
              id="progress"
              eyebrow="01"
              title="签到哪一步了"
              description={`当前依据方案 v${view.currentVersion}。签字是分水岭：之前发起方还能改方案重出合约，之后那一份就定了。`}
            >
              <div class="max-w-md">
                <ProgressBar
                  label="签署进度"
                  value={view.signedCount}
                  max={view.totalCount}
                  figure={`${view.signedCount} / ${view.totalCount} 份已签`}
                />
              </div>

              {view.esignSimulated && (
                <div class="mt-6 flex flex-wrap items-start gap-3">
                  <SimulatedTag reason="没有真的送去签。" />
                  <p class="max-w-xl text-xs leading-relaxed text-ink-mute">
                    现阶段电子签是模拟的：点一下即视为签署，没有任何东西真的送出去。
                    正式上线时这一步接易签宝一类的机构，由他们做人脸识别、用印和存证；
                    <span class="text-ink">平台只发指令、接回一个编号</span>，不碰签约效力本身。
                  </p>
                </div>
              )}

              {view.canGenerate && view.missingCount > 0 && (
                <div class="mt-6">
                  <Notice tone="warning" title={`有 ${view.missingCount} 行参与还没有合约。`}>
                    可能是发布方案之后又加了人。再生成一次，或者先出一版新方案把他们纳进去。
                  </Notice>
                </div>
              )}
            </Section>
          </div>

          <div>
            <Section
              id="contracts"
              eyebrow="02"
              title="合约"
              description="条款取自方案版本，不读项目当前的数——项目的数随时会改，合约上写的必须是签字那一刻双方看到的那一份。"
              aside={
                <ButtonLink href={props.paths.proposal} variant="quiet" size="sm">
                  ← 看依据的那一版方案
                </ButtonLink>
              }
            >
              {view.contracts.length === 0 ? (
                <EmptyState
                  title="还没有生成合约。"
                  description={
                    view.canGenerate
                      ? '按当前这一版方案，为每一行参与生成一份合约。'
                      : '等发起方按方案生成合约，到时候你会在这里签自己那一份。'
                  }
                />
              ) : (
                <div class="space-y-6">
                  {view.contracts.map((contract) => (
                    <ContractCard contract={contract} action={props.paths.sign} />
                  ))}
                </div>
              )}
            </Section>
          </div>
        </>
      )}

      {/*
        生成入口一直挂着：第一次生成和「加了人之后补一份」走的是同一条路。
        只有发起方看得到——但他只能生成，不能替别人签（R13）。
      */}
      {view.canGenerate && view.currentVersion !== null && (
        <div id="generate" class="scroll-mt-6">
          <Section
            eyebrow="03"
            title="生成合约"
            description="为当前这一版方案下、还没有合约的每一行参与各生成一份。已经有的不会重复生成。"
          >
            <Card title="按方案生成">
              <form method="post" action={props.paths.generate} class="space-y-3">
                <p class="text-xs leading-relaxed text-ink-mute">
                  依据方案 v{view.currentVersion}。<span class="text-ink">已经签过的合约不受影响</span>
                  ——出新方案时只有待签的那些会作废，签过的那一份谁也动不了。
                </p>
                <Button type="submit" variant="primary" size="sm">
                  生成合约
                </Button>
              </form>
            </Card>
          </Section>
        </div>
      )}

      {view.voided.length > 0 && (
        <div>
          <Section
            eyebrow={view.canGenerate ? '04' : '03'}
            title="作废的合约"
            description="方案换版之后这些不再有效，留着可查：「当时差点签的是什么」同样是事实。"
          >
            <div class="space-y-6">
              {view.voided.map((contract) => (
                <ContractCard contract={contract} action={props.paths.sign} />
              ))}
            </div>
          </Section>
        </div>
      )}
    </SiteShell>
  )
}
