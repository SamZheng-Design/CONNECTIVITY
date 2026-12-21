/**
 * 往一份草稿里定两组条款的表单：债权一组、收入分成一组。
 *
 * 只有草稿能改。一版只有一组，所以再定一次是改这一组；「不设」就是把这一组清空。
 * 股权没有条款，不在这里——哪个角色的一份带几股，在加角色那张表单里填。
 */
import { Button } from '../../../design/ui/Button'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import { REPAYMENT_METHOD_LABELS, REPAYMENT_METHODS } from '../../../domain/terms'
import type { TemplateCapitalView } from '../../library'
import { TEMPLATE_PATHS } from '../templates.paths'
import type { FormDraft } from './DirectoryForms'

type CapitalFormsProps = {
  versionId: string
  capital: TemplateCapitalView
  /** 填错时放回表单里的内容和出错提示。 */
  draft?: FormDraft
}

const METHOD_OPTIONS: SelectOption[] = REPAYMENT_METHODS.map((method) => ({
  value: method,
  label: REPAYMENT_METHOD_LABELS[method]
}))

const BP_PER_PERCENT = 100
const PER_MILLE_PER_PERCENT = 10

export function CapitalForms(props: CapitalFormsProps) {
  const { debt, share } = props.capital
  const value = (name: string) => props.draft?.values?.[name]
  const error = (name: string) => props.draft?.errors?.[name]
  return (
    <div class="grid max-w-5xl gap-x-10 gap-y-10 md:grid-cols-2" data-block="admin/CapitalForms">
      <div class="space-y-4">
        <form
          method="post"
          action={TEMPLATE_PATHS.setDebtTerms(props.versionId)}
          class="space-y-4"
          data-draft-form="debt"
        >
          <h3 class="text-xs tracking-label text-ink-mute">债权的条款</h3>
          <p class="text-xs leading-relaxed text-ink-mute">
            照这一版发起的项目里，所有债权人用同一份条款、按各自的本金算。不计罚息，不支持提前还款。
          </p>
          <TextInput
            name="debtRate"
            id="template-debt-rate"
            label="年利率"
            required
            inputmode="decimal"
            suffix="%"
            hint="最多两位小数，例如 8 或 7.25。"
            value={
              value('debtRate') ?? (debt === null ? '' : (debt.annualRateBp / BP_PER_PERCENT).toFixed(2))
            }
            error={error('debtRate')}
          />
          <TextInput
            name="debtPeriodsPerYear"
            id="template-debt-periods-per-year"
            label="一年折合几期"
            required
            inputmode="numeric"
            hint="按月结算填 12。"
            value={value('debtPeriodsPerYear') ?? (debt === null ? '' : String(debt.periodsPerYear))}
            error={error('debtPeriodsPerYear')}
          />
          <TextInput
            name="debtPeriods"
            id="template-debt-periods"
            label="分几期还完"
            required
            inputmode="numeric"
            value={value('debtPeriods') ?? (debt === null ? '' : String(debt.periods))}
            error={error('debtPeriods')}
          />
          <Select
            name="debtMethod"
            id="template-debt-method"
            label="怎么还本"
            required
            options={METHOD_OPTIONS}
            placeholder="请选择"
            value={value('debtMethod') ?? debt?.method}
            error={error('debtMethod')}
          />
          <Button type="submit" size="sm">
            {debt === null ? '定下债权的条款' : '改债权的条款'}
          </Button>
        </form>
        {debt !== null && (
          <form
            method="post"
            action={TEMPLATE_PATHS.setDebtTerms(props.versionId)}
            data-draft-form="debt-clear"
          >
            <input type="hidden" name="clear" value="on" />
            <Button type="submit" size="sm" variant="quiet">
              这一版不设债权
            </Button>
          </form>
        )}
      </div>

      <div class="space-y-4">
        <form
          method="post"
          action={TEMPLATE_PATHS.setShareTerms(props.versionId)}
          class="space-y-4"
          data-draft-form="share"
        >
          <h3 class="text-xs tracking-label text-ink-mute">收入分成的条款</h3>
          <p class="text-xs leading-relaxed text-ink-mute">
            可分配收入 = 营业收入 − 经营成本 − 当期应还的债务本息。比例按份算：没认满时只分认掉的那几份。
          </p>
          <TextInput
            name="sharePercent"
            id="template-share-percent"
            label="全部认满时合计分多少"
            required
            inputmode="decimal"
            suffix="%"
            hint="可分配收入的百分之几，最多一位小数。"
            value={
              value('sharePercent') ??
              (share === null ? '' : (share.perMille / PER_MILLE_PER_PERCENT).toFixed(1))
            }
            error={error('sharePercent')}
          />
          <TextInput
            name="shareTotalUnits"
            id="template-share-total-units"
            label="一共多少份"
            required
            inputmode="numeric"
            hint="各角色带的收入分成份数，合计不能超过这个数。"
            value={value('shareTotalUnits') ?? (share === null ? '' : String(share.totalUnits))}
            error={error('shareTotalUnits')}
          />
          <Button type="submit" size="sm">
            {share === null ? '定下收入分成的条款' : '改收入分成的条款'}
          </Button>
        </form>
        {share !== null && (
          <form
            method="post"
            action={TEMPLATE_PATHS.setShareTerms(props.versionId)}
            data-draft-form="share-clear"
          >
            <input type="hidden" name="clear" value="on" />
            <Button type="submit" size="sm" variant="quiet">
              这一版不设收入分成
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
