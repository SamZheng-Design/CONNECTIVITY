/**
 * 一个角色一块：这一项总共多少钱，由哪几方分担，各自分到多少。
 *
 * 这一块要把一件容易被看错的事说清楚：
 *
 *   **一个角色就是这门生意里的一项，不是一个「人位」。**
 *   「房租」这一项总共 8 万就是 8 万，数额由这门生意决定，和「有几个房东」无关。
 *
 * 由此派生出两种情形，选哪一种是线下谈的结果，平台不替他们定：
 *
 *   合起来谈   总租金 8 万，两个房东自己内部六四分
 *              → 一个角色，下面两方，份数 6 : 4
 *   各自谈     老张 5 万、老李 3 万，各自确认各自的金额
 *              → 两个角色，各 5 万和 3 万，各一方
 *
 * 所以只有一方承担时他拿走全部，这不是错，是对的：角色的总额由生意定。
 * 要是实际不该这样，那是**模型建错了**（本该拆成两项），不是份数填错了。
 * 这一块把这句话显式写在页面上，让人自己发现不对。
 */
import { Button } from '../../../design/ui/Button'
import { Money } from '../../../design/ui/Money'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { Tag } from '../../../design/ui/Tag'
import { TextInput } from '../../../design/ui/TextInput'
import { AssignOrInvite } from './AssignForm'
import type { AssignCandidate } from './AssignForm'

/** 这一方在这个角色上的一行。 */
export type PartyRow = {
  participationId: string
  subjectId: string
  subjectName: string
  subjectKind: 'person' | 'company'
  units: number
  /** 按份数摊到他头上的钱。各方之和严格等于这一项的总额（R7）。 */
  amountCents: number
  /** 持股的那一方：归股东的结果里按他的持股对应多少。不付，留在项目里。不持股的为 null。 */
  equityCents: number | null
  note: string
}

/** 页面上的一个角色。 */
export type RoleBlock = {
  roleId: string
  roleName: string
  stage: 'cost' | 'distribution'
  /** 成本段的角色怎么拿钱。决定这一方是「被动签约」还是「要参与协商」。 */
  reward: 'fixed' | 'share_of_base' | 'residual'
  /** 凭什么拿钱：经营成本、债权、收入分成、只持股。分配段的角色看这一项；权益没填齐时为 null。 */
  claim: 'cost' | 'debt' | 'share' | 'equity' | null
  /** 这一项总共多少钱。 */
  totalCents: number
  /** 这笔钱怎么来的，一句话。 */
  basis: string
  parties: PartyRow[]
}

type RolePartiesProps = {
  roles: RoleBlock[]
  /** 可以指派的人：已经加入这个项目的成员。 */
  candidates: AssignCandidate[]
  /** 访问者是不是发起方。不是的话只看得到，加不了人也改不了份数。 */
  editable: boolean
  paths: { addParticipation: string; setUnits: string; remove: string; invite: string }
  errors?: Record<string, string>
}

const STAGE_LABELS: Record<RoleBlock['stage'], string> = {
  cost: '成本段',
  distribution: '分配段'
}

/**
 * 这个角色的风险等级，决定这一方是被动还是主动。
 *
 * 这不是另建的字段，就是这个角色凭什么拿钱：
 *   成本段、固定金额   项目活着就拿，和经营结果无关 → 风险最低，管理人谈定录进来即可
 *   成本段、按比例     随生意波动                   → 中，会想看账
 *   债权               照条款还本付息，排在收入分成之前
 *   收入分成           有可分配收入才有，没有就不分
 *   只持股             排在最后，归他的钱留在项目里  → 最高，会想调参数做假设
 *
 * 所以「主动 / 被动」是**角色的属性，不是人的属性**。
 * 同一个人在房租上被动、在投资上主动，两边各算各的，不打架（R3）。
 */
const RISK_HINTS: Record<RoleBlock['reward'], { label: string; hint: string }> = {
  fixed: {
    label: '固定',
    hint: '不承担经营结果，项目活着就按约定拿。这类角色一般由管理人线下谈定，对方加入后签字即可。'
  },
  share_of_base: {
    label: '随生意浮动',
    hint: '拿多少跟着生意走，所以这一方会想看账、问几个「如果」。'
  },
  residual: {
    label: '排在最后',
    hint: '前面的都拿完才轮到，可能拿不到。这一方对参数和假设最敏感，协商也最复杂。'
  }
}

/** 分配段的角色只按投资权益拿钱（docs/PRE-SETTING.md 第 4.5 节），所以看的是它带着哪一类。 */
const CLAIM_HINTS: Record<'debt' | 'share' | 'equity', { label: string; hint: string }> = {
  debt: {
    label: '债权',
    hint: '把钱借给项目，照约定的利率和期数还本付息，排在收入分成之前。本金以实际到位的为准。'
  },
  share: {
    label: '收入分成',
    hint: '按可分配收入的比例分：有就分，没有就不分，不记欠款。拿多少跟着生意走，这一方会想看账。'
  },
  equity: {
    label: '只持股',
    hint: '排在最后：付完成本、债务和收入分成之后剩下的归股东，留在项目里，分红或清算时再分。这一方对参数和假设最敏感。'
  }
}

function riskOf(role: RoleBlock): { label: string; hint: string } {
  if (role.claim === null) {
    return {
      label: '待定',
      hint: '投资权益还没有填齐，这一项现在算不了。去「生意」那一页的「投资权益」里填。'
    }
  }
  return role.claim === 'cost' ? RISK_HINTS[role.reward] : CLAIM_HINTS[role.claim]
}

function partyColumns(
  role: RoleBlock,
  editable: boolean,
  paths: RolePartiesProps['paths'],
  errors: Record<string, string>
): TableColumn<PartyRow>[] {
  const totalUnits = role.parties.reduce((sum, party) => sum + party.units, 0)
  const columns: TableColumn<PartyRow>[] = [
    {
      key: 'subject',
      header: '谁',
      cell: (row) => (
        <span class="text-ink">
          {row.subjectName}
          <span class="ml-2 text-xs text-ink-mute">{row.subjectKind === 'company' ? '机构' : '个人'}</span>
        </span>
      )
    },
    {
      key: 'units',
      header: '份数',
      align: 'right',
      cell: (row) =>
        editable ? (
          <form method="post" action={paths.setUnits} class="flex items-start justify-end gap-2">
            <input type="hidden" name="participationId" value={row.participationId} />
            <div class="w-24">
              <TextInput
                name="units"
                id={`units-${row.participationId}`}
                label={`${row.subjectName}的份数`}
                value={String(row.units)}
                inputmode="numeric"
                error={errors[`units-${row.participationId}`]}
              />
            </div>
            <Button type="submit" size="sm" variant="quiet">
              改
            </Button>
          </form>
        ) : (
          <span class="font-mono text-sm tabular-nums">{row.units}</span>
        )
    },
    {
      key: 'share',
      header: '占比',
      align: 'right',
      cell: (row) => (
        <span class="font-mono text-xs text-ink-mute tabular-nums">
          {totalUnits === 0 ? '—' : `${((row.units / totalUnits) * 100).toFixed(1)}%`}
        </span>
      )
    },
    {
      key: 'amount',
      header: '分到',
      align: 'right',
      cell: (row) => (
        <>
          <Money cents={row.amountCents} />
          {row.equityCents !== null && (
            <p class="mt-1 text-xs text-ink-mute" data-party-equity={row.equityCents}>
              持股对应 <Money cents={row.equityCents} size="sm" muted />
              ，留在项目里
            </p>
          )}
        </>
      )
    },
    {
      key: 'note',
      header: '备注',
      cell: (row) => (
        <span class="text-xs leading-relaxed text-ink-soft">{row.note === '' ? '—' : row.note}</span>
      )
    }
  ]
  if (editable) {
    columns.push({
      key: 'remove',
      header: '',
      align: 'right',
      cell: (row) => (
        <form method="post" action={paths.remove}>
          <input type="hidden" name="participationId" value={row.participationId} />
          <Button type="submit" size="sm" variant="quiet">
            去掉
          </Button>
        </form>
      )
    })
  }
  return columns
}

/** 这个角色下面那句提醒：没人、只有一方、几方分担，各说各的话。 */
function RoleHint(props: { role: RoleBlock }) {
  const count = props.role.parties.length
  if (count === 0) {
    return (
      <p class="mt-3 text-xs leading-relaxed text-ink-mute">
        这一项还没有人承担。条款已经定了，人还没到——条款先于人存在，不影响算账。
      </p>
    )
  }
  if (count === 1) {
    return (
      <p class="mt-3 text-xs leading-relaxed text-ink-mute">
        这一项现在只有 1 方，所以这笔钱<span class="text-ink">全归他</span>
        。如果实际上还有人没进来，等他加入后再指派；如果他们本来就是各收各的，那应该在「生意」那一页
        <span class="text-ink">拆成两项</span>，而不是在这里加人。
      </p>
    )
  }
  return (
    <p class="mt-3 text-xs leading-relaxed text-ink-mute">
      这一项总共由 {count} 方按份数分。<span class="text-ink">前提是他们自己先谈好了这个比例</span>
      ——平台不校验它合不合理，只保证各份之和严格等于总额。 如果他们其实是
      <span class="text-ink">各收各的</span>，那应该在「生意」那一页拆成 {count} 项，而不是在这里分。
    </p>
  )
}

export function RoleParties(props: RolePartiesProps) {
  const errors = props.errors ?? {}
  return (
    <div class="space-y-10" data-block="roles/RoleParties">
      {props.roles.map((role) => {
        const risk = riskOf(role)
        const assigned = role.parties.reduce((sum, party) => sum + party.amountCents, 0)
        return (
          <section class="border border-line bg-surface" data-role-block={role.roleId}>
            <header class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-line px-5 py-4">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 class="text-base font-medium text-ink">{role.roleName}</h3>
                  <Tag variant="soft">{STAGE_LABELS[role.stage]}</Tag>
                  <Tag>{risk.label}</Tag>
                </div>
                <p class="mt-1.5 text-xs leading-relaxed text-ink-mute">{risk.hint}</p>
              </div>
              <div class="text-right">
                <p class="text-xs text-ink-mute">这一项总共</p>
                <p class="mt-1">
                  <Money cents={role.totalCents} />
                </p>
                <p class="mt-1 text-xs text-ink-faint">{role.basis}</p>
              </div>
            </header>

            <div class="px-5 py-4">
              <Table
                caption={`${role.roleName}这一项由谁分担`}
                columns={partyColumns(role, props.editable, props.paths, errors)}
                rows={role.parties}
                emptyText="还没有人承担这一项。"
                footer={
                  role.parties.length > 0
                    ? {
                        subject: <span class="text-ink">合计</span>,
                        amount: <Money cents={assigned} />
                      }
                    : undefined
                }
              />
              <RoleHint role={role} />

              {props.editable && (
                <div class="mt-5 border-t border-line pt-4">
                  <AssignOrInvite
                    roleId={role.roleId}
                    roleName={role.roleName}
                    action={props.paths.addParticipation}
                    inviteAction={props.paths.invite}
                    candidates={props.candidates}
                    taken={role.parties.map((party) => party.subjectId)}
                    errors={errors}
                  />
                </div>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
