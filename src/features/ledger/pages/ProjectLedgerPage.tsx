/**
 * 项目页 · 到位：合约签完之后，钱和东西真正进场。
 *
 * 六页的分工：
 *   生意   这门生意怎么算。活的。
 *   各方   这一项由谁来分。活的。
 *   方案   发布那一刻的快照。冻住的（R5）。
 *   募资   出钱的角色开放认购。
 *   合约   按方案生成，一行参与一份（R3）。
 *   到位   按合约列出「谁该出什么」，逐项交付和核验。
 *
 * 这一页要让人一眼看明白的两件事：
 *   **平台不碰钱。** 账户开在第三方支付机构，这里只记「该是多少、到没到」。
 *   **余额是算出来的。** 核验一笔就往台账记一笔，「已到位」是这些流水的合计，不另存一个数。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { SimulatedTag } from '../../../design/ui/Simulated'
import { Tabs } from '../../../design/ui/Tabs'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { ContributionCard } from '../components/ContributionCard'
import type { LedgerView } from '../service'

type ProjectLedgerPageProps = {
  visit: Visit
  project: { id: string; name: string; code: string; href: string }
  paths: {
    model: string
    roles: string
    proposal: string
    funding: string
    contracts: string
    ledger: string
    openAccount: string
    list: string
    deliver: string
    verify: string
    return: string
  }
  view: LedgerView
  notice?: NoticeMessage | null
}

export function ProjectLedgerPage(props: ProjectLedgerPageProps) {
  const view = props.view

  return (
    <SiteShell title={`${props.project.name} · 到位`} visit={props.visit}>
      <div data-block="ledger/ProjectLedger">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="合约签完之后，钱和东西真正进场。出钱的打到项目账户，出场地、时间、手艺的交付之后标一下，发起方逐项核验。"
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
            { label: '募资', href: props.paths.funding },
            { label: '合约', href: props.paths.contracts },
            { label: '到位', href: props.paths.ledger, active: true, count: view.totalCount }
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

      {/* 自己还没交的那几项放最上面：被动方进来只关心这一件事。 */}
      {view.mine.length > 0 && (
        <div class="mt-8" data-my-contributions="true">
          <Notice tone="info" title={`你有 ${view.mine.length} 项还没到位。`}>
            标一下就进入待核验。认购时认下的是承诺，这一步才是真的出钱——
            不过钱不经过平台，收款在第三方支付机构。
          </Notice>
        </div>
      )}

      {view.canManage && view.awaitingVerify.length > 0 && (
        <div class="mt-8" data-awaiting-verify="true">
          <Notice tone="info" title={`有 ${view.awaitingVerify.length} 项等你核验。`}>
            对方说已经出资或交付了。确认之后这一项就定了，改不动——所以核验之前自己先核对一遍。
          </Notice>
        </div>
      )}

      <Section title="项目账户" description="虚拟 SPV：项目自己的那个账户。钱进这里，再按合约分出去。">
        {view.account === null ? (
          <EmptyState
            title="还没有项目账户。"
            description={
              view.canManage
                ? '钱得有地方去。开一个账户之后，才能列出各方应到位的贡献。账户开在第三方支付机构，平台只发指令、接结果。'
                : '发起方还没有开账户。开好之后，这里会显示账户编号和已到位的金额。'
            }
          />
        ) : (
          <div class="border border-line bg-surface px-5 py-4" data-account="true">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p class="text-sm text-ink">账户已开立</p>
              {view.paymentSimulated && (
                <SimulatedTag reason="没有真的开户。虚拟账户和资金划转由持牌支付机构承担，平台只发指令、接结果。" />
              )}
            </div>
            <p class="mt-1.5 font-mono text-[11px] break-all text-ink-faint">
              账户编号 {view.account.externalId}
            </p>
            <div class="mt-4 border-t border-line pt-4">
              <ProgressBar
                label="出资到位"
                value={view.receivedCents}
                max={Math.max(1, view.targetCents)}
                figure={`${view.verifiedCount} / ${view.totalCount} 项`}
              />
              <p class="mt-2 text-xs text-ink-mute" data-received={view.receivedCents}>
                已到位 <Money cents={view.receivedCents} size="sm" />
                ，应到位 <Money cents={view.targetCents} size="sm" muted />。 这个数是
                <span class="text-ink">台账上「出资到位」的流水加总算出来的</span>
                ，不另存一份——两边各存一个数，就一定有对不上的那天。
              </p>
            </div>
          </div>
        )}

        {view.canManage && view.account === null && (
          <form method="post" action={props.paths.openAccount} class="mt-5">
            <Button type="submit" variant="primary">
              开立项目账户
            </Button>
          </form>
        )}
      </Section>

      <Section
        title="应到位的清单"
        description="一行参与一项，和合约同一个粒度。一个人既出钱又出场地，那是两项，各自到位。"
      >
        {view.contributions.length === 0 ? (
          <EmptyState
            title="还没有列出应到位的贡献。"
            description={
              view.canManage
                ? view.allSigned
                  ? '合约都签完了。在下面列一次清单，各方就会看到自己该出什么。'
                  : `还有 ${view.unsignedCount} 份合约没签。到位是按合约来的，先让各方把自己那一份签了。`
                : '发起方还没有列清单。列出来之后，你会在这里看到自己该出什么。'
            }
          />
        ) : (
          <div class="space-y-5">
            {view.contributions.map((item) => (
              <ContributionCard
                key={item.id}
                contribution={item}
                deliverAction={props.paths.deliver}
                verifyAction={props.paths.verify}
                returnAction={props.paths.return}
                canManage={view.canManage}
                paymentSimulated={view.paymentSimulated}
              />
            ))}
          </div>
        )}
      </Section>

      {view.canManage && view.account !== null && (
        <Section
          title="列出应到位的贡献"
          description="按已签的合约，给每一行参与列一项。已经列过的不会重复。"
        >
          <Card>
            <form method="post" action={props.paths.list} class="space-y-4">
              <p class="text-xs leading-relaxed text-ink-mute">
                出钱的那几项，金额<span class="text-ink">只能来自认购</span>
                ，不让手填——手填的话，签约时双方看到的数和实际要打的数就可能对不上，
                而那时候合约已经签了、改不动。出钱的角色还没有人认购的话，这一项不会被列出来，
                请先回「募资」那一页把它做完。
              </p>
              <p class="text-xs leading-relaxed text-ink-mute">
                出场地、时间、手艺的那几项列成不经过账户的一项：它们的「到位」是交付和核验，不是打款。
              </p>
              <Button type="submit" variant="primary">
                按合约列清单
              </Button>
            </form>
          </Card>
        </Section>
      )}
    </SiteShell>
  )
}
