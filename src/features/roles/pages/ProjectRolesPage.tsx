/**
 * 项目页 · 各方：每个角色这一项多少钱，由谁分担、各自分到多少。
 *
 * 和「生意」那一页分工明确，这条线不能混：
 *   生意   这门生意怎么算，每一项多少钱。条款挂在角色上，**不出现人名**（R1）。
 *   各方   这一项由谁来分。**不出现金额条款**，金额是上一页算出来的结果。
 *
 * 混在一起的那一刻，「房租这一项是 8 万」和「老张拿 4.8 万」就分不清了——
 * 而这两件事改起来走的是完全不同的流程：前者要重谈条款，后者只是换人或改比例。
 */
import { ButtonLink } from '../../../design/ui/Button'
import { EmptyState } from '../../../design/ui/EmptyState'
import { formatMoney } from '../../../design/format/money'
import { Money } from '../../../design/ui/Money'
import { Notice } from '../../../design/ui/Notice'
import { RatingForm } from '../../reputation'
import type { RateableView } from '../../reputation'
import type { NoticeMessage } from '../../../design/ui/Notice'
import { PageHeading, Section } from '../../../design/ui/Page'
import { Stat, StatGroup } from '../../../design/ui/Stat'
import { Tabs } from '../../../design/ui/Tabs'
import { SiteShell } from '../../../layouts/SiteShell'
import type { Visit } from '../../../platform/viewer'
import { RoleParties } from '../components/RoleParties'
import type { RoleBlock } from '../components/RoleParties'
import type { AssignCandidate } from '../components/AssignForm'

type ProjectRolesPageProps = {
  visit: Visit
  project: { id: string; name: string; code: string; href: string }
  paths: {
    model: string
    roles: string
    addParticipation: string
    setUnits: string
    remove: string
    /** 发邀请：管理人谈完一方之后，把人请进来的那一步。 */
    invite: string
    /** 评价共事过的人（提交表单）。 */
    rate: string
  }
  /** 成本段在前、分配段在后，和「生意」那一页同一个顺序。 */
  roles: RoleBlock[]
  /** 可以指派的人：已经加入这个项目的成员。 */
  candidates: AssignCandidate[]
  /** 访问者是不是改得了。看得到不等于改得了（R12 + R13）。 */
  editable: boolean
  /** 这个访问者自己承担的那几行。被动方进来最先要看的就是这个。 */
  mine: { roleName: string; amountCents: number; equityCents: number | null; units: number }[]
  /** 这个项目里我可以评价的人。不含我自己，不含只关注的人。 */
  rateable: RateableView[]
  notice?: NoticeMessage | null
  errors?: Record<string, string>
}

export function ProjectRolesPage(props: ProjectRolesPageProps) {
  const unclaimed = props.roles.filter((role) => role.parties.length === 0)
  const totalCents = props.roles.reduce((sum, role) => sum + role.totalCents, 0)
  const partyCount = new Set(props.roles.flatMap((role) => role.parties.map((party) => party.subjectId))).size

  return (
    <SiteShell title={`${props.project.name} · 各方`} visit={props.visit}>
      <div data-block="roles/ProjectRoles">
        <PageHeading
          eyebrow={`项目 ${props.project.code}`}
          title={props.project.name}
          lead="每个角色是这门生意里的一项：这一项总共多少钱由生意定，和有几个人承担无关。这一页说的是这笔钱由谁来分。"
        />
      </div>

      <div class="mt-8">
        <Tabs
          label="项目页签"
          items={[
            { label: '概览', href: props.project.href },
            { label: '生意', href: props.paths.model },
            { label: '各方', href: props.paths.roles, active: true }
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
        这个访问者自己承担了什么，放在最上面。
        被动方（房东、拿固定工资的员工）进来只关心这一块：我签的是什么、我拿多少。
        下面那一大片参数和别人的分配，他看得到（R12 全透明），但不该是第一眼。
      */}
      {props.mine.length > 0 && (
        <div class="mt-8" data-my-share="true">
          <StatGroup label="你在这个项目里承担什么">
            {props.mine.map((item) => (
              <Stat
                label={item.roleName}
                value={<Money cents={item.amountCents} compact />}
                note={`${item.units === 1 ? '你独自承担这一项。' : `你占 ${item.units} 份。`}${
                  item.equityCents === null
                    ? ''
                    : `按持股对应 ${formatMoney(item.equityCents)}，留在项目里，不在这一期付。`
                }`}
              />
            ))}
          </StatGroup>
        </div>
      )}

      {props.roles.length === 0 ? (
        <div class="mt-10">
          <EmptyState
            title="这个项目还没有角色。"
            description="先去「生意」那一页把有哪几方、各自怎么拿钱定下来。条款定好之后，再回这里安排谁来承担。"
            action={<ButtonLink href={props.paths.model}>去定这门生意怎么算</ButtonLink>}
          />
        </div>
      ) : (
        <>
          <div class="mt-10">
            <Section
              id="summary"
              eyebrow="01"
              title="一共几项、几方"
              description="每一项的总额来自「生意」那一页，这里改不了。这一页只改这笔钱由谁分。"
            >
              <StatGroup label="各方的关键数字">
                <Stat label="角色" value={`${props.roles.length} 项`} />
                <Stat
                  label="已经到位的方"
                  value={`${partyCount} 方`}
                  note="同一个人兼两个角色算两行，但在这里只算一方。"
                />
                <Stat label="各项合计" value={<Money cents={totalCents} compact />} />
                <Stat
                  label="还没有人承担"
                  value={`${unclaimed.length} 项`}
                  note={unclaimed.length === 0 ? '都安排好了。' : unclaimed.map((r) => r.roleName).join('、')}
                />
              </StatGroup>

              {unclaimed.length > 0 && (
                <div class="mt-6">
                  <Notice tone="info" title="有几项还没有人承担。">
                    条款已经定了，人还没到。这是正常的：条款挂在角色上，可以先于人存在。
                    等对方注册、加入项目之后，再把他指派到这个角色上。
                  </Notice>
                </div>
              )}
            </Section>
          </div>

          <div>
            <Section
              id="parties"
              eyebrow="02"
              title="每一项由谁分"
              description={
                props.editable
                  ? '只能从已经加入项目的成员里选。线下谈好的人也要先注册、先进项目，平台里不存在没登录过的人。'
                  : '谁承担哪个角色由发起方录入。你看得到全部，但改不了（R12、R13）。'
              }
              aside={
                <ButtonLink href={props.paths.model} variant="quiet" size="sm">
                  ← 回生意那一页改条款
                </ButtonLink>
              }
            >
              <RoleParties
                roles={props.roles}
                candidates={props.candidates}
                editable={props.editable}
                paths={{
                  addParticipation: props.paths.addParticipation,
                  setUnits: props.paths.setUnits,
                  remove: props.paths.remove,
                  invite: props.paths.invite
                }}
                errors={props.errors}
              />
            </Section>
          </div>

          {/*
            互评放在最后：先看清谁担了什么、各自拿多少，再评价才有依据。
            评的是「他在这一项上做得怎么样」，不是「这个人好不好」——
            所以每一条都贴着角色，而不是贴着人。
          */}
          {props.rateable.length > 0 && (
            <div class="mt-10">
              <Section
                id="ratings"
                eyebrow="03"
                title="评价共事过的人"
                description="只能评这个项目里承担过角色的人。评价会显示在对方的公开名片上，删不掉——改主意了改星数。"
              >
                <RatingForm people={props.rateable} action={props.paths.rate} />
              </Section>
            </div>
          )}
        </>
      )}
    </SiteShell>
  )
}
