/**
 * 项目页 · 募资：资金角色开放认购，资金方自己认领份数。
 *
 * 五页的分工：
 *   生意   这门生意怎么算。活的。
 *   各方   这一项由谁来分。活的。
 *   方案   发布那一刻的快照。冻住的（R5）。
 *   募资   资金角色开放认购。**认购就是自助版的指派**，认完就写一行参与。
 *   合约   按方案生成，一行参与一份（R3）。
 *
 * 这一页要让人一眼看明白的两件事：
 *   认购人只选份数，条件是角色条款定好的（R1、R2）——所以表单里只有一个框。
 *   认购是承诺，不是付款——钱走第三方支付机构（PRE-SETTING 第 12.0 节）。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { EmptyState } from '../../../design/ui/EmptyState'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { ProgressBar } from '../../../design/ui/ProgressBar'
import { Select } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import { Tabs } from '../../../design/ui/Tabs'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { OfferCard } from '../components/OfferCard'
import type { FundingView } from '../service'

type ProjectFundingPageProps = {
  visit: Visit
  project: { id: string; name: string; code: string; href: string }
  paths: {
    model: string
    roles: string
    proposal: string
    funding: string
    contracts: string
    openOffer: string
    closeOffer: string
    subscribe: string
    withdraw: string
  }
  view: FundingView
  notice?: NoticeMessage | null
}

export function ProjectFundingPage(props: ProjectFundingPageProps) {
  const view = props.view
  // 先摘出「我认的那几笔」，再加总。不写 `offer.mine?.x ?? 0`：
  // flatMap 之后每一项都已经是实打实的一笔，那个 ?? 永远走不到（DR-017）。
  const mine = view.offers.flatMap((offer) => (offer.mine === null ? [] : [offer.mine]))
  const minePledged = mine.reduce((sum, item) => sum + item.amountCents, 0)

  return (
    <SiteShell title={`${props.project.name} · 募资`} visit={props.visit}>
      <div data-block="funding/ProjectFunding">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="出钱的角色开放认购，资金方自己认领份数。每份的条件完全一样，认得多只是份数多——条件不在这里谈，它写在角色条款里。"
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
            { label: '募资', href: props.paths.funding, active: true, count: view.offers.length },
            { label: '合约', href: props.paths.contracts }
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

      {/* 自己认了多少，放在最上面：认购人进来最关心的就是这个。 */}
      {mine.length > 0 && (
        <div class="mt-8" data-my-subscriptions="true">
          <Notice tone="info" title={`你在这个项目里认了 ${mine.length} 个角色。`}>
            合计 <Money cents={minePledged} size="sm" />
            。认下的是承诺，不是付款—— 钱什么时候进项目账户，到位那一步再说。接下来会按方案给你生成合约。
          </Notice>
        </div>
      )}

      {view.offers.length > 0 && (
        <Section title="募资进度" description="全部开放认购的角色加起来。">
          <div class="border border-line bg-surface px-5 py-4" data-funding-total={view.takenCents}>
            <ProgressBar
              label="已认金额"
              value={view.takenCents}
              max={view.targetCents}
              figure={`${Math.round((view.takenCents / Math.max(1, view.targetCents)) * 100)}%`}
            />
            <p class="mt-2 text-xs text-ink-mute">
              已认 <Money cents={view.takenCents} size="sm" />
              ，目标 <Money cents={view.targetCents} size="sm" muted />
              。先到先得：剩余份数随时会被别人认走。
            </p>
          </div>
        </Section>
      )}

      <Section
        title="开放认购的角色"
        description="一个角色一份要约。每份多少钱、总共几份、什么时候截止，都由发起方定。"
      >
        {view.offers.length === 0 ? (
          <EmptyState
            title="还没有角色开放认购。"
            description={
              view.canManage
                ? '出钱的角色才谈得上认购。在「生意」那一页把资金角色建好、金额填上，就能在下面开一份要约。'
                : '发起方还没有开放认购。出钱的角色一旦开放，这里会列出每份多少钱、还剩几份。'
            }
          />
        ) : (
          <div class="space-y-5">
            {view.offers.map((offer) => (
              <OfferCard
                key={offer.id}
                offer={offer}
                subscribeAction={props.paths.subscribe}
                withdrawAction={props.paths.withdraw}
                closeAction={props.paths.closeOffer}
                canManage={view.canManage}
                outsider={view.outsider}
              />
            ))}
          </div>
        )}
      </Section>

      {/*
        开要约只有发起方能做（R13）。
        下拉里只列资金角色：房东出的是房子、教练出的是时间，
        「认购 3 份房东」是句没有意义的话，所以连选项都不给。
      */}
      {view.canManage && (
        <Section title="开一份要约" description="选一个出钱的角色，定下每份多少钱、总共几份、哪天截止。">
          {view.openable.length === 0 ? (
            <EmptyState
              title="没有可以开放认购的角色了。"
              description="要么这个项目里还没有出钱的角色（去「生意」那一页建一个），要么现有的出钱角色都已经开过要约了。一个角色同时只有一份要约。"
            />
          ) : (
            <Card>
              <form method="post" action={props.paths.openOffer} class="space-y-4">
                <Select
                  name="roleId"
                  label="哪个角色"
                  placeholder="选一个出钱的角色"
                  required
                  hint="只有出钱的角色能开放认购。这一项总共多少钱写在角色条款里，这里只定怎么拆成份。"
                  options={view.openable.map((role) => ({
                    value: role.roleId,
                    label: role.roleName
                  }))}
                />
                <div class="grid gap-4 sm:grid-cols-2">
                  <TextInput
                    name="unitPriceYuan"
                    label="每份多少钱"
                    type="number"
                    inputmode="decimal"
                    required
                    prefix="¥"
                    suffix="元"
                    hint="一份就是最小的认购单位。想让人认得更细，就把这个数调小，而不是让人填小数份。"
                  />
                  <TextInput
                    name="totalUnits"
                    label="总共几份"
                    type="number"
                    inputmode="numeric"
                    required
                    suffix="份"
                    hint="每份金额 × 总份数 = 这个角色要募的总额。认满就停。"
                  />
                  <TextInput
                    name="minUnits"
                    label="起认几份"
                    type="number"
                    inputmode="numeric"
                    value="1"
                    required
                    suffix="份"
                    hint="低于这个数不让认。不设门槛就填 1。"
                  />
                  <TextInput
                    name="closesAt"
                    label="截止日"
                    type="text"
                    required
                    placeholder="2027-03-31"
                    hint="按「年-月-日」填。截止日当天还能认，第二天不行。"
                  />
                </div>
                <TextInput
                  name="note"
                  label="写给认购人看的话"
                  placeholder="可不填，例如「优先分配，具体条件见角色条款」"
                  hint="最多 500 字。注意：这里写的话不构成条款——条款以角色上登记的为准（R1）。"
                />
                <p class="text-xs leading-relaxed text-ink-mute">
                  开放之后，每份金额和总份数
                  <span class="text-ink">一旦有人认了就改不了</span>
                  ：改了的话先认的人和后认的人条件不一样。要换条件，得先让认购人撤回。
                </p>
                <Button type="submit" variant="primary">
                  开放认购
                </Button>
              </form>
            </Card>
          )}
        </Section>
      )}
    </SiteShell>
  )
}
