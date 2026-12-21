/**
 * 模板管理的网址。运营后台的一个栏目，所以同样只有运营人员能进。
 *
 * GET  /admin/templates                          模板管理首页：版本列表、目录树、维护表单
 * POST /admin/templates/sectors                  新建行业
 * POST /admin/templates/business-units           新建业务
 * POST /admin/templates/sbus                     新建店型
 * POST /admin/templates/drafts                   新建模板草稿
 * GET  /admin/templates/:id                      一个模板版本
 * POST /admin/templates/:id/quantities           加一个规模项
 * POST /admin/templates/:id/quantities/remove    删一个规模项
 * POST /admin/templates/:id/parameters           加一条参数
 * POST /admin/templates/:id/parameters/remove    删一条参数
 * POST /admin/templates/:id/roles                加一个角色
 * POST /admin/templates/:id/roles/remove         删一个角色
 * POST /admin/templates/:id/capital/debt         定下、改、清空债权的条款
 * POST /admin/templates/:id/capital/share        定下、改、清空收入分成的条款
 * POST /admin/templates/:id/publish              发布
 * POST /admin/templates/:id/retire               停用
 * POST /admin/templates/:id/discard              丢弃草稿
 *
 * 表单办成后一律跳转（303），并在网址上带一句结果；填错时原页重新显示（422）。
 * 认人的办法与认证审核那边是同一个：staffOrResponse。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import {
  addParameter,
  addQuantity,
  addRole,
  annualRateSchema,
  basisSchema,
  DEFAULT_PRIORITY,
  createBusinessUnit,
  createDraft,
  createSbu,
  createSector,
  discardDraft,
  getTemplateAdmin,
  getTemplateDetail,
  isParameterKind,
  isParameterSource,
  isRoleBase,
  isRoleCategory,
  isRoleReward,
  isRoleStage,
  isSettlementMode,
  moneyYuanSchema,
  nameSchema,
  noteSchema,
  percentSchema,
  periodCountSchema,
  periodSchema,
  positionSchema,
  publishDraft,
  quantityKeySchema,
  quantityLabelSchema,
  quantityValueSchema,
  removeParameter,
  removeQuantity,
  removeRole,
  retireVersion,
  rightsUnitsSchema,
  setTemplateDebtTerms,
  setTemplateShareTerms,
  slugSchema,
  summarySchema,
  templateStatusOf,
  termSchema,
  totalUnitsSchema,
  unitSchema,
  valueTextSchema,
  weightSchema
} from '../library'
import type {
  LibraryWriteResult,
  ParameterKind,
  ParameterSource,
  RoleBase,
  RoleReward,
  RoleStage,
  SettlementMode
} from '../library'
import type { NoticeMessage } from '../../design/ui/Notice'
import { isParameterFlow } from '../../domain/model'
import type { ParameterFlow } from '../../domain/model'
import { isRepaymentMethod } from '../../domain/terms'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, parseNumberField, readForm } from '../../platform/forms'
import { operationOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { FormDraft } from './components/DirectoryForms'
import { TemplateDetailPage } from './pages/TemplateDetailPage'
import { TemplateListPage } from './pages/TemplateListPage'
import { staffOrResponse } from './staff'
import { resolveTemplateNotice, TEMPLATE_FAILURES } from './templates.notices'
import type { TemplateNoticeKey } from './templates.notices'
import { TEMPLATE_PATHS } from './templates.paths'

export const templateRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 维护动作没办成时，对应哪一句话。 */
function failureOf(result: LibraryWriteResult): NoticeMessage | null {
  if (result.status === 'done') {
    return null
  }
  return TEMPLATE_FAILURES[result.status]
}

/** 办成了就跳转并带一句结果；没办成就原页重新显示，顶部写明原因。 */
async function afterWrite(
  context: Context<AppEnv>,
  result: LibraryWriteResult,
  success: TemplateNoticeKey,
  href: string
): Promise<Response> {
  if (result.status === 'done') {
    return context.redirect(appendNotice(href, success), SEE_OTHER)
  }
  // 没办成就原页重新显示，并且必须是 422：返回 200 会让浏览器把失败的写入当成功。
  return await showList(context, { notice: failureOf(result), status: UNPROCESSABLE })
}

/** 模板管理首页，可以带上提示和填过一半的表单。 */
async function showList(
  context: Context<AppEnv>,
  options: {
    notice?: NoticeMessage | null
    sector?: FormDraft
    unit?: FormDraft
    sbu?: FormDraft
    draft?: FormDraft
    status?: ContentfulStatusCode
  } = {}
): Promise<Response> {
  const view = await getTemplateAdmin(context.env.DB, templateStatusOf(context.req.query('status')))
  return context.html(
    <TemplateListPage
      visit={visitOf(context)}
      view={view}
      notice={options.notice ?? resolveTemplateNotice(context.req.query(NOTICE_PARAMETER))}
      sector={options.sector}
      unit={options.unit}
      sbu={options.sbu}
      draft={options.draft}
    />,
    options.status
  )
}

/** 取出网址里的编号对应的那个版本。没有就按“页面不存在”处理。 */
async function loadDetail(context: Context<AppEnv>) {
  const id = parseField(idSchema, context.req.param('id') ?? '')
  const detail = id.ok ? await getTemplateDetail(context.env.DB, id.value) : null
  if (detail === null) {
    throw notFoundError()
  }
  return detail
}

/** 一组字段的核对结果：全对时给出整理后的值，有错时给出每一项的原文和原因。 */
type Checked<Values> = { ok: true; values: Values } | { ok: false; draft: FormDraft }

/** 名称、网址片段、说明、顺序这四项，三张目录表单共用。 */
function checkCommon(
  form: (name: string) => string
): Checked<{ name: string; slug: string; summary: string; position: number }> {
  const name = parseField(nameSchema, form('name'))
  const slug = parseField(slugSchema, form('slug'))
  const summary = parseField(summarySchema, form('summary'))
  const position = positionSchema.safeParse(form('position'))
  const errors: Record<string, string> = {}
  if (!name.ok) {
    errors['name'] = name.message
  }
  if (!slug.ok) {
    errors['slug'] = slug.message
  }
  if (!summary.ok) {
    errors['summary'] = summary.message
  }
  if (!position.success) {
    errors['position'] = position.error.issues[0]?.message ?? '顺序填得不对。'
  }
  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      draft: {
        values: {
          name: form('name'),
          slug: form('slug'),
          summary: form('summary'),
          position: form('position')
        },
        errors
      }
    }
  }
  return {
    ok: true,
    values: {
      name: name.ok ? name.value : '',
      slug: slug.ok ? slug.value : '',
      summary: summary.ok ? summary.value : '',
      position: position.success ? position.data : 0
    }
  }
}

templateRoutes.get(TEMPLATE_PATHS.home, async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  return await showList(context)
})

templateRoutes.post(TEMPLATE_PATHS.createSector, async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const form = await readForm(context)
  const checked = checkCommon(form)
  if (!checked.ok) {
    return await showList(context, { sector: checked.draft, status: UNPROCESSABLE })
  }
  const result = await createSector(context.env.DB, staff, checked.values, operationOf(context))
  return await afterWrite(context, result, 'sector_created', TEMPLATE_PATHS.home)
})

templateRoutes.post(TEMPLATE_PATHS.createBusinessUnit, async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const form = await readForm(context)
  const sectorId = parseField(idSchema, form('sectorId'))
  const checked = checkCommon(form)
  if (!checked.ok || !sectorId.ok) {
    const draft: FormDraft = checked.ok ? { values: {}, errors: {} } : checked.draft
    return await showList(context, {
      unit: {
        values: { ...draft.values, sectorId: form('sectorId') },
        errors: { ...draft.errors, ...(sectorId.ok ? {} : { sectorId: '请选择所属行业。' }) }
      },
      status: UNPROCESSABLE
    })
  }
  const result = await createBusinessUnit(
    context.env.DB,
    staff,
    { sectorId: sectorId.value, ...checked.values },
    operationOf(context)
  )
  return await afterWrite(context, result, 'bu_created', TEMPLATE_PATHS.home)
})

templateRoutes.post(TEMPLATE_PATHS.createSbu, async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const form = await readForm(context)
  const buId = parseField(idSchema, form('buId'))
  const checked = checkCommon(form)
  if (!checked.ok || !buId.ok) {
    const draft: FormDraft = checked.ok ? { values: {}, errors: {} } : checked.draft
    return await showList(context, {
      sbu: {
        values: { ...draft.values, buId: form('buId') },
        errors: { ...draft.errors, ...(buId.ok ? {} : { buId: '请选择所属业务。' }) }
      },
      status: UNPROCESSABLE
    })
  }
  const result = await createSbu(
    context.env.DB,
    staff,
    { buId: buId.value, ...checked.values },
    operationOf(context)
  )
  return await afterWrite(context, result, 'sbu_created', TEMPLATE_PATHS.home)
})

templateRoutes.post(TEMPLATE_PATHS.createDraft, async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const form = await readForm(context)
  const sbuId = parseField(idSchema, form('sbuId'))
  const summary = parseField(summarySchema, form('summary'))
  const note = parseField(noteSchema, form('note'))
  const modeInput = form('settlementMode')
  const settlementMode: SettlementMode = isSettlementMode(modeInput) ? modeInput : 'recurring'
  if (!sbuId.ok || !summary.ok || !note.ok) {
    return await showList(context, {
      draft: {
        values: {
          sbuId: form('sbuId'),
          summary: form('summary'),
          note: form('note'),
          settlementMode: modeInput
        },
        errors: {
          ...(sbuId.ok ? {} : { sbuId: '请选择一个店型。' }),
          ...(summary.ok ? {} : { summary: summary.message }),
          ...(note.ok ? {} : { note: note.message })
        }
      },
      status: UNPROCESSABLE
    })
  }
  const result = await createDraft(
    context.env.DB,
    staff,
    { sbuId: sbuId.value, summary: summary.value, note: note.value, settlementMode },
    operationOf(context)
  )
  if (result.status === 'done') {
    return context.redirect(appendNotice(TEMPLATE_PATHS.version(result.id), 'draft_created'), SEE_OTHER)
  }
  return await showList(context, { notice: failureOf(result), status: UNPROCESSABLE })
})

templateRoutes.get(TEMPLATE_PATHS.version(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  return context.html(
    <TemplateDetailPage
      visit={visitOf(context)}
      detail={detail}
      notice={resolveTemplateNotice(context.req.query(NOTICE_PARAMETER))}
    />
  )
})

/** 一个版本页，可以带上提示和填过一半的表单。 */
async function showDetail(
  context: Context<AppEnv>,
  options: {
    notice?: NoticeMessage | null
    quantity?: FormDraft
    parameter?: FormDraft
    role?: FormDraft
    capital?: FormDraft
  }
): Promise<Response> {
  const detail = await loadDetail(context)
  return context.html(
    <TemplateDetailPage
      visit={visitOf(context)}
      detail={detail}
      notice={options.notice ?? null}
      quantity={options.quantity}
      parameter={options.parameter}
      role={options.role}
      capital={options.capital}
    />,
    UNPROCESSABLE
  )
}

/** 办完一件针对某一版的事之后怎么办。 */
async function afterVersionWrite(
  context: Context<AppEnv>,
  versionId: string,
  result: LibraryWriteResult,
  success: TemplateNoticeKey
): Promise<Response> {
  if (result.status === 'done') {
    return context.redirect(appendNotice(TEMPLATE_PATHS.version(versionId), success), SEE_OTHER)
  }
  return await showDetail(context, { notice: failureOf(result) })
}

templateRoutes.post(TEMPLATE_PATHS.addQuantity(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  const key = parseField(quantityKeySchema, form('key'))
  const label = parseField(quantityLabelSchema, form('label'))
  const unit = parseField(unitSchema, form('unit'))
  const value = parseNumberField(quantityValueSchema, form('value'))
  const position = parseNumberField(positionSchema, form('position'))

  if (!key.ok || !label.ok || !unit.ok || !value.ok || !position.ok) {
    return await showDetail(context, {
      quantity: {
        values: {
          key: form('key'),
          label: form('label'),
          unit: form('unit'),
          value: form('value'),
          position: form('position')
        },
        errors: {
          ...(key.ok ? {} : { key: key.message }),
          ...(label.ok ? {} : { label: label.message }),
          ...(unit.ok ? {} : { unit: unit.message }),
          ...(value.ok ? {} : { value: value.message }),
          ...(position.ok ? {} : { position: position.message })
        }
      }
    })
  }

  const result = await addQuantity(
    context.env.DB,
    staff,
    detail.content.id,
    { key: key.value, label: label.value, unit: unit.value, value: value.value, position: position.value },
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'quantity_added')
})

templateRoutes.post(TEMPLATE_PATHS.removeQuantity(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  const quantityId = parseField(idSchema, form('quantityId'))
  if (!quantityId.ok) {
    throw notFoundError()
  }
  const result = await removeQuantity(
    context.env.DB,
    staff,
    detail.content.id,
    quantityId.value,
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'quantity_removed')
})

templateRoutes.post(TEMPLATE_PATHS.addParameter(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  const label = parseField(nameSchema, form('label'))
  const unit = parseField(unitSchema, form('unit'))
  const position = positionSchema.safeParse(form('position'))
  const kindInput = form('kind')
  const sourceInput = form('source')
  const flowInput = form('flow')
  // 「跟着什么变」填的是这一版里某个规模项的标识。空着就是不随规模变。
  const driverInput = form('driver').trim()
  const driver = driverInput === '' ? null : driverInput
  const periodInput = form('period').trim()
  const flow: ParameterFlow = isParameterFlow(flowInput) ? flowInput : 'info'
  const kind: ParameterKind = isParameterKind(kindInput) ? kindInput : 'text'
  const source: ParameterSource = isParameterSource(sourceInput) ? sourceInput : 'assumption'

  const errors: Record<string, string> = {}
  if (!label.ok) {
    errors['label'] = label.message
  }
  if (!unit.ok) {
    errors['unit'] = unit.message
  }
  if (!position.success) {
    errors['position'] = position.error.issues[0]?.message ?? '顺序填得不对。'
  }
  if (!isParameterKind(kindInput)) {
    errors['kind'] = '请选择数值形式。'
  }
  if (!isParameterSource(sourceInput)) {
    errors['source'] = '请选择来源。'
  }
  if (!isParameterFlow(flowInput)) {
    errors['flow'] = '请选择这一项算在哪。'
  } else if (flow !== 'info' && isParameterKind(kindInput) && kind !== 'money') {
    // 百分比、数量、文字算不进账里。让它参与计算，等于把一段文字当成 0 元。
    errors['flow'] = '只有金额能算进账里。数值形式不是金额时，这里请选“备注”。'
  }
  if (driver !== null && detail.content.quantities.every((quantity) => quantity.key !== driver)) {
    errors['driver'] = '这个规模项不在这一版里。先把它加上，或者选“不随规模变”。'
  }
  // 不填表示每期都发生。
  let period: number | null = null
  if (periodInput !== '') {
    const parsedPeriod = parseNumberField(periodSchema, periodInput)
    if (parsedPeriod.ok) {
      period = parsedPeriod.value
    } else {
      errors['period'] = parsedPeriod.message
    }
  }

  // 来源是“待补”时可以不填数值；其余形式必须有值。金额按元填，存的是分。
  let amountCents: number | null = null
  let valueText: string | null = null
  if (source === 'todo' && form('value').trim() === '') {
    valueText = kind === 'money' ? null : '待补'
    amountCents = kind === 'money' ? 0 : null
  } else if (kind === 'money') {
    const money = moneyYuanSchema.safeParse(form('value'))
    if (money.success) {
      amountCents = money.data
    } else {
      errors['value'] = money.error.issues[0]?.message ?? '金额填得不对。'
    }
  } else {
    const text = parseField(valueTextSchema, form('value'))
    if (text.ok) {
      valueText = text.value
    } else {
      errors['value'] = text.message
    }
  }

  if (Object.keys(errors).length > 0) {
    return await showDetail(context, {
      parameter: {
        values: {
          label: form('label'),
          kind: kindInput,
          value: form('value'),
          unit: form('unit'),
          source: sourceInput,
          flow: flowInput,
          driver: driverInput,
          period: periodInput,
          position: form('position')
        },
        errors
      }
    })
  }

  const result = await addParameter(
    context.env.DB,
    staff,
    detail.content.id,
    {
      label: label.ok ? label.value : '',
      kind,
      amountCents,
      valueText,
      unit: unit.ok ? unit.value : '',
      source,
      flow,
      driver,
      period,
      position: position.success ? position.data : 0
    },
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'parameter_added')
})

templateRoutes.post(TEMPLATE_PATHS.removeParameter(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  const parameterId = parseField(idSchema, form('parameterId'))
  if (!parameterId.ok) {
    throw notFoundError()
  }
  const result = await removeParameter(
    context.env.DB,
    staff,
    detail.content.id,
    parameterId.value,
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'parameter_removed')
})

templateRoutes.post(TEMPLATE_PATHS.addRole(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  const name = parseField(nameSchema, form('name'))
  const contribution = parseField(termSchema, form('contribution'))
  const benefit = parseField(termSchema, form('benefit'))
  const position = positionSchema.safeParse(form('position'))
  const categoryInput = form('category')
  const rewardInput = form('reward')
  const stageInput = form('stage')
  const basis = parseField(basisSchema, form('basis'))
  const stage: RoleStage = isRoleStage(stageInput) ? stageInput : 'distribution'
  const reward: RoleReward = isRoleReward(rewardInput) ? rewardInput : 'fixed'
  // 顺序不填时按收益形式给默认值（D8）：固定报酬、债权、收入分成、股权。
  const priorityInput = form('priority').trim()
  const priority = priorityInput === '' ? DEFAULT_PRIORITY[reward] : positionSchema.safeParse(priorityInput)

  const errors: Record<string, string> = {}
  if (!name.ok) {
    errors['name'] = name.message
  }
  if (!contribution.ok) {
    errors['contribution'] = contribution.message
  }
  if (!benefit.ok) {
    errors['benefit'] = benefit.message
  }
  if (!position.success) {
    errors['position'] = position.error.issues[0]?.message ?? '顺序填得不对。'
  }
  if (!isRoleCategory(categoryInput)) {
    errors['category'] = '请选择类别。'
  }
  if (!isRoleReward(rewardInput)) {
    errors['reward'] = '请选择收益形式。'
  }
  if (!isRoleStage(stageInput)) {
    errors['stage'] = '请选择在哪一段结算。'
  }
  if (!basis.ok) {
    errors['basis'] = basis.message
  }
  if (typeof priority !== 'number' && !priority.success) {
    errors['priority'] = priority.error.issues[0]?.message ?? '顺序填得不对。'
  }

  // 模板给的默认数。四栏都可以不填：不填表示模板不给，由发起方自己定。
  // 每种收益形式只认自己那一栏，别的栏填了也不存——免得一个固定报酬的角色身上带着一个没人用的比例。
  const amountInput = form('amount').trim()
  const percentInput = form('percent').trim()
  const baseInput = form('base')
  const weightInput = form('weight').trim()
  let amountCents: number | null = null
  let perMille: number | null = null
  let base: RoleBase | null = null
  let weight: number | null = null
  if ((reward === 'fixed' || reward === 'debt') && amountInput !== '') {
    const parsed = parseNumberField(moneyYuanSchema, amountInput)
    if (parsed.ok) {
      amountCents = parsed.value
    } else {
      errors['amount'] = parsed.message
    }
  }
  if (reward === 'revenue_share' && percentInput !== '') {
    const parsed = parseNumberField(percentSchema, percentInput)
    if (parsed.ok) {
      perMille = parsed.value
    } else {
      errors['percent'] = parsed.message
    }
    if (isRoleBase(baseInput)) {
      base = baseInput
    } else {
      errors['base'] = '请选择按哪个数分成。'
    }
  }
  if (reward === 'equity' && weightInput !== '') {
    const parsed = parseNumberField(weightSchema, weightInput)
    if (parsed.ok) {
      weight = parsed.value
    } else {
      errors['weight'] = parsed.message
    }
  }

  // 这个角色的一份带着什么投资权益。两栏不填就是不带：模板不给，由发起方在项目里定。
  const shareUnitsInput = form('shareUnits').trim()
  const equityUnitsInput = form('equityUnits').trim()
  const lends = form('lends') === 'on'
  let shareUnits = 0
  let equityUnits = 0
  if (shareUnitsInput !== '') {
    const parsed = parseNumberField(rightsUnitsSchema, shareUnitsInput)
    if (parsed.ok) {
      shareUnits = parsed.value
    } else {
      errors['shareUnits'] = parsed.message
    }
  }
  if (equityUnitsInput !== '') {
    const parsed = parseNumberField(rightsUnitsSchema, equityUnitsInput)
    if (parsed.ok) {
      equityUnits = parsed.value
    } else {
      errors['equityUnits'] = parsed.message
    }
  }
  if (Object.keys(errors).length > 0) {
    return await showDetail(context, {
      role: {
        values: {
          name: form('name'),
          category: categoryInput,
          reward: rewardInput,
          stage: stageInput,
          priority: form('priority'),
          amount: amountInput,
          percent: percentInput,
          base: baseInput,
          weight: weightInput,
          lends: form('lends'),
          shareUnits: shareUnitsInput,
          equityUnits: equityUnitsInput,
          basis: form('basis'),
          contribution: form('contribution'),
          benefit: form('benefit'),
          position: form('position')
        },
        errors
      }
    })
  }

  const result = await addRole(
    context.env.DB,
    staff,
    detail.content.id,
    {
      name: name.ok ? name.value : '',
      category: isRoleCategory(categoryInput) ? categoryInput : 'labor',
      reward,
      stage,
      priority: typeof priority === 'number' ? priority : priority.success ? priority.data : 0,
      basis: basis.ok ? basis.value : '',
      contribution: contribution.ok ? contribution.value : '',
      benefit: benefit.ok ? benefit.value : '',
      amountCents,
      perMille,
      base,
      weight,
      position: position.success ? position.data : 0,
      lends,
      shareUnits,
      equityUnits
    },
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'role_added')
})

// 两组条款：定和取消共用一个地址。一版只有一组，取消就是把这一组清空。

templateRoutes.post(TEMPLATE_PATHS.setDebtTerms(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  if (form('clear') === 'on') {
    const cleared = await setTemplateDebtTerms(
      context.env.DB,
      staff,
      detail.content.id,
      null,
      operationOf(context)
    )
    return await afterVersionWrite(context, detail.content.id, cleared, 'debt_terms_cleared')
  }

  const rate = parseNumberField(annualRateSchema, form('debtRate'))
  const periodsPerYear = parseNumberField(periodCountSchema, form('debtPeriodsPerYear'))
  const periods = parseNumberField(periodCountSchema, form('debtPeriods'))
  const method = form('debtMethod')
  const errors: Record<string, string> = {}
  if (!rate.ok) {
    errors['debtRate'] = rate.message
  }
  if (!periodsPerYear.ok) {
    errors['debtPeriodsPerYear'] = periodsPerYear.message
  }
  if (!periods.ok) {
    errors['debtPeriods'] = periods.message
  }
  if (!isRepaymentMethod(method)) {
    errors['debtMethod'] = '请选择怎么还本。'
  }
  if (!rate.ok || !periodsPerYear.ok || !periods.ok || !isRepaymentMethod(method)) {
    return await showDetail(context, {
      capital: {
        values: {
          debtRate: form('debtRate'),
          debtPeriodsPerYear: form('debtPeriodsPerYear'),
          debtPeriods: form('debtPeriods'),
          debtMethod: method
        },
        errors
      }
    })
  }
  const result = await setTemplateDebtTerms(
    context.env.DB,
    staff,
    detail.content.id,
    { annualRateBp: rate.value, periodsPerYear: periodsPerYear.value, periods: periods.value, method },
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'debt_terms_set')
})

templateRoutes.post(TEMPLATE_PATHS.setShareTerms(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  if (form('clear') === 'on') {
    const cleared = await setTemplateShareTerms(
      context.env.DB,
      staff,
      detail.content.id,
      null,
      operationOf(context)
    )
    return await afterVersionWrite(context, detail.content.id, cleared, 'share_terms_cleared')
  }

  const percent = parseNumberField(percentSchema, form('sharePercent'))
  const totalUnits = parseNumberField(totalUnitsSchema, form('shareTotalUnits'))
  const errors: Record<string, string> = {}
  if (!percent.ok) {
    errors['sharePercent'] = percent.message
  }
  if (!totalUnits.ok) {
    errors['shareTotalUnits'] = totalUnits.message
  }
  if (!percent.ok || !totalUnits.ok) {
    return await showDetail(context, {
      capital: {
        values: { sharePercent: form('sharePercent'), shareTotalUnits: form('shareTotalUnits') },
        errors
      }
    })
  }
  const result = await setTemplateShareTerms(
    context.env.DB,
    staff,
    detail.content.id,
    { perMille: percent.value, totalUnits: totalUnits.value },
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'share_terms_set')
})

templateRoutes.post(TEMPLATE_PATHS.removeRole(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const form = await readForm(context)
  const roleId = parseField(idSchema, form('roleId'))
  if (!roleId.ok) {
    throw notFoundError()
  }
  const result = await removeRole(
    context.env.DB,
    staff,
    detail.content.id,
    roleId.value,
    operationOf(context)
  )
  return await afterVersionWrite(context, detail.content.id, result, 'role_removed')
})

templateRoutes.post(TEMPLATE_PATHS.publish(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const result = await publishDraft(context.env.DB, staff, detail.content.id, operationOf(context))
  return await afterVersionWrite(context, detail.content.id, result, 'published')
})

templateRoutes.post(TEMPLATE_PATHS.retire(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const result = await retireVersion(context.env.DB, staff, detail.content.id, operationOf(context))
  return await afterVersionWrite(context, detail.content.id, result, 'retired')
})

templateRoutes.post(TEMPLATE_PATHS.discard(':id'), async (context) => {
  const staff = staffOrResponse(context, TEMPLATE_PATHS.home)
  if (staff instanceof Response) {
    return staff
  }
  const detail = await loadDetail(context)
  const result = await discardDraft(context.env.DB, staff, detail.content.id, operationOf(context))
  // 草稿丢掉之后那个版本页就不存在了，所以回列表。
  if (result.status === 'done') {
    return context.redirect(appendNotice(TEMPLATE_PATHS.home, 'discarded'), SEE_OTHER)
  }
  return await showDetail(context, { notice: failureOf(result) })
})
