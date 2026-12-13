/**
 * 新建模板草稿的表单：选一个店型，写一句说明。
 * 还没有店型时下拉框是空的，表单不可用，并写明先建店型。
 */
import { Button } from '../../../design/ui/Button'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import { Textarea } from '../../../design/ui/Textarea'
import { SETTLEMENT_MODE_LABELS, SETTLEMENT_MODES } from '../../library'
import type { SectorNode } from '../../library'
import { TEMPLATE_PATHS } from '../templates.paths'
import type { FormDraft } from './DirectoryForms'

type DraftStartFormProps = {
  tree: SectorNode[]
  draft?: FormDraft
}

export function DraftStartForm(props: DraftStartFormProps) {
  const options: SelectOption[] = props.tree.flatMap((sector) =>
    sector.units.flatMap((unit) =>
      unit.sbus.map((sbu) => ({
        value: sbu.id,
        label: `${sector.name} / ${unit.name} / ${sbu.name}`
      }))
    )
  )
  const value = (name: string) => props.draft?.values?.[name]
  const error = (name: string) => props.draft?.errors?.[name]
  return (
    <form
      method="post"
      action={TEMPLATE_PATHS.createDraft}
      class="max-w-xl space-y-4"
      data-block="admin/DraftStartForm"
    >
      <Select
        name="sbuId"
        id="draft-sbu"
        label="给哪个店型"
        required
        options={options}
        placeholder={options.length === 0 ? '先建一个店型' : '请选择'}
        value={value('sbuId')}
        error={error('sbuId')}
        disabled={options.length === 0}
      />
      <Select
        name="settlementMode"
        id="draft-mode"
        label="怎么结算"
        required
        hint="按月结算：长期经营的店，每月结一次（网球馆）。一次性结清：单次项目，事情办完一次分完（一场演出）。"
        options={SETTLEMENT_MODES.map((mode) => ({
          value: mode,
          label: SETTLEMENT_MODE_LABELS[mode]
        }))}
        value={value('settlementMode') ?? 'recurring'}
        error={error('settlementMode')}
      />
      <TextInput
        name="summary"
        id="draft-summary"
        label="这一版是什么"
        required
        maxlength={120}
        hint="一句话。生意库的店型页上会显示它。"
        value={value('summary')}
        error={error('summary')}
      />
      <Textarea
        name="note"
        id="draft-note"
        label="版本说明"
        rows={3}
        maxlength={200}
        hint="可以不写。例如这一版与上一版的差别。"
        value={value('note')}
        error={error('note')}
      />
      <Button type="submit" variant="primary" size="sm" disabled={options.length === 0}>
        新建草稿
      </Button>
    </form>
  )
}
