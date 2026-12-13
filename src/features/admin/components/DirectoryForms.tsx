/**
 * 维护三层目录的三张表单：新建行业、新建业务、新建店型。
 *
 * 业务要选上级行业，店型要选上级业务；上级还没有时，下拉框是空的，表单不可用，
 * 并写明先建上一层。这样不会出现“提交了才发现没处挂”。
 */
import { Button } from '../../../design/ui/Button'
import { Select } from '../../../design/ui/Select'
import type { SelectOption } from '../../../design/ui/Select'
import { TextInput } from '../../../design/ui/TextInput'
import type { SectorNode } from '../../library'
import { TEMPLATE_PATHS } from '../templates.paths'

/** 一张表单上一次提交的内容和出错提示。字段名 → 值或错。 */
export type FormDraft = {
  values?: Record<string, string>
  errors?: Record<string, string>
}

type DirectoryFormsProps = {
  tree: SectorNode[]
  sector?: FormDraft
  unit?: FormDraft
  sbu?: FormDraft
}

const SLUG_HINT = '出现在网址里。小写字母、数字和连字符，例如 tennis-club。'

/** 一张表单里共用的三项：名称、网址片段、一句话说明、顺序。 */
function CommonFields(props: { draft?: FormDraft; prefix: string }) {
  const value = (name: string) => props.draft?.values?.[name]
  const error = (name: string) => props.draft?.errors?.[name]
  return (
    <>
      <TextInput
        name="name"
        id={`${props.prefix}-name`}
        label="名称"
        required
        maxlength={40}
        value={value('name')}
        error={error('name')}
      />
      <TextInput
        name="slug"
        id={`${props.prefix}-slug`}
        label="网址片段"
        required
        maxlength={32}
        hint={SLUG_HINT}
        value={value('slug')}
        error={error('slug')}
      />
      <TextInput
        name="summary"
        id={`${props.prefix}-summary`}
        label="一句话说明"
        required
        maxlength={120}
        value={value('summary')}
        error={error('summary')}
      />
      <TextInput
        name="position"
        id={`${props.prefix}-position`}
        label="顺序"
        required
        inputmode="numeric"
        hint="0 到 999。小的排在前面。"
        value={value('position') ?? '0'}
        error={error('position')}
      />
    </>
  )
}

export function DirectoryForms(props: DirectoryFormsProps) {
  const sectorOptions: SelectOption[] = props.tree.map((sector) => ({
    value: sector.id,
    label: sector.name
  }))
  const unitOptions: SelectOption[] = props.tree.flatMap((sector) =>
    sector.units.map((unit) => ({ value: unit.id, label: `${sector.name} / ${unit.name}` }))
  )
  return (
    <div class="grid max-w-5xl gap-x-10 gap-y-10 lg:grid-cols-3" data-block="admin/DirectoryForms">
      <form method="post" action={TEMPLATE_PATHS.createSector} class="space-y-4" data-directory-form="sector">
        <h3 class="text-xs tracking-label text-ink-mute">新建行业</h3>
        <CommonFields draft={props.sector} prefix="sector" />
        <Button type="submit" size="sm">
          新建行业
        </Button>
      </form>

      <form
        method="post"
        action={TEMPLATE_PATHS.createBusinessUnit}
        class="space-y-4"
        data-directory-form="bu"
      >
        <h3 class="text-xs tracking-label text-ink-mute">新建业务</h3>
        <Select
          name="sectorId"
          id="bu-sector"
          label="所属行业"
          required
          options={sectorOptions}
          placeholder={sectorOptions.length === 0 ? '先建一个行业' : '请选择'}
          value={props.unit?.values?.['sectorId']}
          error={props.unit?.errors?.['sectorId']}
          disabled={sectorOptions.length === 0}
        />
        <CommonFields draft={props.unit} prefix="bu" />
        <Button type="submit" size="sm" disabled={sectorOptions.length === 0}>
          新建业务
        </Button>
      </form>

      <form method="post" action={TEMPLATE_PATHS.createSbu} class="space-y-4" data-directory-form="sbu">
        <h3 class="text-xs tracking-label text-ink-mute">新建店型</h3>
        <Select
          name="buId"
          id="sbu-bu"
          label="所属业务"
          required
          options={unitOptions}
          placeholder={unitOptions.length === 0 ? '先建一个业务' : '请选择'}
          value={props.sbu?.values?.['buId']}
          error={props.sbu?.errors?.['buId']}
          disabled={unitOptions.length === 0}
        />
        <CommonFields draft={props.sbu} prefix="sbu" />
        <Button type="submit" size="sm" disabled={unitOptions.length === 0}>
          新建店型
        </Button>
      </form>
    </div>
  )
}
