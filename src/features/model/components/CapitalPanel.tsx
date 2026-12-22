/**
 * 三类投资权益：债权、收入分成、股权（docs/PRE-SETTING.md 第 4.5 节）。
 *
 * 这一块摆三样东西：
 *   两组条款   债权一组、收入分成一组，挂在项目上。一个项目各只有一组，
 *             所以同一类的投资人条款必然一致（R1、R2）。股权没有条款，每一股都一样。
 *   每个角色   它的一份带着什么：是不是借款、带几份收入分成、带几股。
 *   还差什么   权益结构说不说得通，逐条写出来。
 *
 * **每一期的结算照这里的条款算；这一页上面的试算还没有跟上。** 这句话写在页面上，不只写在这里：
 * 看这一页的人要知道，「各项怎么分」那张表的分配段用的还是角色上原来的收益形式。
 *
 * 改得了的人（发起方）多看到三张表单。定条款和取消条款是同一个地址：
 * 一个项目只有一组，取消就是把这一组清空。
 */
import { Button } from '../../../design/ui/Button'
import { Card } from '../../../design/ui/Card'
import { Checkbox } from '../../../design/ui/Choice'
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { Notice } from '../../../design/ui/Notice'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { Table } from '../../../design/ui/Table'
import type { TableColumn } from '../../../design/ui/Table'
import { TextInput } from '../../../design/ui/TextInput'
import { REPAYMENT_METHOD_LABELS, REPAYMENT_METHODS } from '../../../domain/terms'
import type { CapitalView, RoleItemView } from '../service'

/** 改要用的东西。不给就是只读。 */
export type CapitalEdit = {
  setRoleRightsPath: string
  setDebtTermsPath: string
  setShareTermsPath: string
  /** 出错提示。角色那几行的键是 `rights-<id>`，两组条款的键是表单里的字段名。 */
  errors: Record<string, string>
  /** 填错时放回表单里的内容。 */
  values: Record<string, string>
}

type CapitalPanelProps = {
  capital: CapitalView
  roles: RoleItemView[]
  edit?: CapitalEdit
}

const METHOD_OPTIONS: SelectOption[] = REPAYMENT_METHODS.map((method) => ({
  value: method,
  label: REPAYMENT_METHOD_LABELS[method]
}))

const BP_PER_PERCENT = 100
const PER_MILLE_PER_PERCENT = 10

/** 年利率，万分数写成百分比。 */
function rateText(annualRateBp: number): string {
  return (annualRateBp / BP_PER_PERCENT).toFixed(2)
}

/** 分成比例，千分数写成百分比。 */
function percentText(perMille: number): string {
  return (perMille / PER_MILLE_PER_PERCENT).toFixed(1)
}

/** 债权这一组条款：现在是什么，以及（改得了时）怎么改。 */
function DebtCard(props: { debt: CapitalView['debt']; edit?: CapitalEdit }) {
  const { debt, edit } = props
  return (
    <div data-capital-debt={debt === null ? 'none' : 'set'}>
      <Card title="债权的条款">
        {debt === null ? (
          <p class="text-sm leading-relaxed text-ink-mute">这个项目没有设债权这一类。</p>
        ) : (
          <DescriptionList
            items={[
              { label: '年利率', value: `${rateText(debt.annualRateBp)}%` },
              { label: '一年折合几期', value: `${debt.periodsPerYear} 期` },
              { label: '分几期还完', value: `${debt.periods} 期` },
              { label: '怎么还本', value: REPAYMENT_METHOD_LABELS[debt.method] }
            ]}
          />
        )}
        <p class="mt-3 text-xs leading-relaxed text-ink-mute">
          本金等于各债权人实际到位的钱。不计罚息，不支持提前还款。
        </p>

        {edit !== undefined && (
          <div class="mt-6 space-y-4">
            <form method="post" action={edit.setDebtTermsPath} class="space-y-4" data-capital-form="debt">
              <div class="grid gap-4 sm:grid-cols-2">
                <TextInput
                  name="debtRate"
                  id="capital-debt-rate"
                  label="年利率"
                  required
                  inputmode="decimal"
                  suffix="%"
                  hint="最多两位小数，例如 8 或 7.25。"
                  value={edit.values['debtRate'] ?? (debt === null ? '' : rateText(debt.annualRateBp))}
                  error={edit.errors['debtRate']}
                />
                <TextInput
                  name="debtPeriodsPerYear"
                  id="capital-debt-periods-per-year"
                  label="一年折合几期"
                  required
                  inputmode="numeric"
                  hint="按月结算填 12。只结一期的项目，按这一期有多长折算。"
                  value={
                    edit.values['debtPeriodsPerYear'] ?? (debt === null ? '' : String(debt.periodsPerYear))
                  }
                  error={edit.errors['debtPeriodsPerYear']}
                />
                <TextInput
                  name="debtPeriods"
                  id="capital-debt-periods"
                  label="分几期还完"
                  required
                  inputmode="numeric"
                  value={edit.values['debtPeriods'] ?? (debt === null ? '' : String(debt.periods))}
                  error={edit.errors['debtPeriods']}
                />
                <Select
                  name="debtMethod"
                  id="capital-debt-method"
                  label="怎么还本"
                  required
                  options={METHOD_OPTIONS}
                  placeholder="请选择"
                  value={edit.values['debtMethod'] ?? debt?.method}
                  error={edit.errors['debtMethod']}
                />
              </div>
              <Button type="submit" variant="primary" size="sm">
                {debt === null ? '定下债权的条款' : '改债权的条款'}
              </Button>
            </form>
            {debt !== null && (
              <form method="post" action={edit.setDebtTermsPath} data-capital-form="debt-clear">
                <input type="hidden" name="clear" value="on" />
                <Button type="submit" size="sm" variant="quiet">
                  这个项目不设债权
                </Button>
              </form>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}

/** 收入分成这一组条款。 */
function ShareCard(props: { share: CapitalView['share']; edit?: CapitalEdit }) {
  const { share, edit } = props
  return (
    <div data-capital-share={share === null ? 'none' : 'set'}>
      <Card title="收入分成的条款">
        {share === null ? (
          <p class="text-sm leading-relaxed text-ink-mute">这个项目没有设收入分成这一类。</p>
        ) : (
          <DescriptionList
            items={[
              { label: '全部认满时合计分', value: `可分配收入的 ${percentText(share.perMille)}%` },
              { label: '一共多少份', value: `${share.totalUnits} 份` }
            ]}
          />
        )}
        <p class="mt-3 text-xs leading-relaxed text-ink-mute">
          可分配收入 = 营业收入 − 经营成本 − 当期应还的债务本息，小于零按零算。
          比例按份算：没认满时只分认掉的那几份。这一期没分到的不记欠款，出的钱不退。
        </p>

        {edit !== undefined && (
          <div class="mt-6 space-y-4">
            <form method="post" action={edit.setShareTermsPath} class="space-y-4" data-capital-form="share">
              <div class="grid gap-4 sm:grid-cols-2">
                <TextInput
                  name="sharePercent"
                  id="capital-share-percent"
                  label="全部认满时合计分多少"
                  required
                  inputmode="decimal"
                  suffix="%"
                  hint="可分配收入的百分之几，最多一位小数。"
                  value={edit.values['sharePercent'] ?? (share === null ? '' : percentText(share.perMille))}
                  error={edit.errors['sharePercent']}
                />
                <TextInput
                  name="shareTotalUnits"
                  id="capital-share-total-units"
                  label="一共多少份"
                  required
                  inputmode="numeric"
                  hint="各角色带的收入分成份数，合计不能超过这个数。"
                  value={edit.values['shareTotalUnits'] ?? (share === null ? '' : String(share.totalUnits))}
                  error={edit.errors['shareTotalUnits']}
                />
              </div>
              <Button type="submit" variant="primary" size="sm">
                {share === null ? '定下收入分成的条款' : '改收入分成的条款'}
              </Button>
            </form>
            {share !== null && (
              <form method="post" action={edit.setShareTermsPath} data-capital-form="share-clear">
                <input type="hidden" name="clear" value="on" />
                <Button type="submit" size="sm" variant="quiet">
                  这个项目不设收入分成
                </Button>
              </form>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}

/** 一个角色的一份带着什么，写成一句话。 */
function rightsText(role: RoleItemView): string {
  if (role.lends) {
    return '借款：照债权的条款还本付息'
  }
  const parts: string[] = []
  if (role.shareUnits > 0) {
    parts.push(`${role.shareUnits} 份收入分成`)
  }
  if (role.equityUnits > 0) {
    parts.push(`${role.equityUnits} 股`)
  }
  return parts.length === 0 ? '不带投资权益' : `每一份带 ${parts.join('、')}`
}

function columnsOf(edit: CapitalEdit | undefined): TableColumn<RoleItemView>[] {
  const columns: TableColumn<RoleItemView>[] = [
    { key: 'name', header: '角色', cell: (row) => <span class="text-ink">{row.name}</span> },
    {
      key: 'rights',
      header: '一份带着什么',
      cell: (row) => (
        <span class="text-xs leading-relaxed text-ink-soft" data-role-rights={row.id}>
          {rightsText(row)}
        </span>
      )
    }
  ]
  if (edit === undefined) {
    return columns
  }
  columns.push({
    key: 'set',
    header: '改',
    align: 'right',
    cell: (row) => (
      <form
        method="post"
        action={edit.setRoleRightsPath}
        class="flex flex-wrap items-end justify-end gap-3"
        data-capital-form="rights"
      >
        <input type="hidden" name="roleId" value={row.id} />
        <Checkbox name="lends" label="是借款" checked={row.lends} />
        <div class="w-28">
          <TextInput
            name="shareUnits"
            id={`rights-share-${row.id}`}
            label={`${row.name}每份带几份收入分成`}
            inputmode="numeric"
            value={String(row.shareUnits)}
            error={edit.errors[`rights-${row.id}`]}
          />
        </div>
        <div class="w-28">
          <TextInput
            name="equityUnits"
            id={`rights-equity-${row.id}`}
            label={`${row.name}每份带几股`}
            inputmode="numeric"
            value={String(row.equityUnits)}
          />
        </div>
        <Button type="submit" size="sm" variant="quiet">
          改
        </Button>
      </form>
    )
  })
  return columns
}

export function CapitalPanel(props: CapitalPanelProps) {
  const { capital, roles, edit } = props
  return (
    <div class="space-y-8" data-block="model/CapitalPanel">
      <Notice tone="info" title="每一期的结算照这里的条款算。">
        分钱的角色只按这里的债权、收入分成、股权拿钱，角色上原来的收益形式在结算时不再用；
        成本段的角色不受影响。上面「各项怎么分」那张试算表的分配段还没有跟上，用的仍是原来的收益形式。
      </Notice>

      {capital.blockers.length > 0 && (
        <div data-capital-blockers={capital.blockers.length}>
          <Notice tone="warning" title="权益结构还差这几处。">
            <ul class="list-disc space-y-1 pl-5">
              {capital.blockers.map((blocker) => (
                <li>{blocker}</li>
              ))}
            </ul>
          </Notice>
        </div>
      )}

      <div class="grid gap-6 lg:grid-cols-2">
        <DebtCard debt={capital.debt} edit={edit} />
        <ShareCard share={capital.share} edit={edit} />
      </div>

      <div>
        <h3 class="text-xs tracking-label text-ink-mute">每个角色的一份带着什么</h3>
        <p class="mt-1 text-xs leading-relaxed text-ink-faint">
          持股比例 = 持有的股数 ÷
          全部股数。不出钱也可以持股。归股东的钱留在项目里，分红由发起方提出、股东确认。
          债权不和收入分成、股权合在同一份里：要两样都有，分成两个角色。
        </p>
        <div class="mt-3">
          <Table
            caption="每个角色的一份带着什么投资权益"
            columns={columnsOf(edit)}
            rows={roles}
            emptyText="还没有角色。"
          />
        </div>
      </div>
    </div>
  )
}
