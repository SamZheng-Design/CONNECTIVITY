/**
 * 项目页 · 生意的网址。
 *
 * GET  /p/:projectId/model                     这门生意怎么算、各方分多少
 * POST /p/:projectId/model/apply               套用一个已有的模型（抄一份进来，并记下出处）
 * POST /p/:projectId/model/quantities          自己加一个量
 * POST /p/:projectId/model/parameters          自己加一条参数
 * POST /p/:projectId/model/roles               自己加一个角色
 * POST /p/:projectId/model/quantities/set      改一个量现在的取值
 * POST /p/:projectId/model/quantities/remove   删一个量
 * POST /p/:projectId/model/parameters/set      改一条参数的金额
 * POST /p/:projectId/model/parameters/remove   删一条参数
 * POST /p/:projectId/model/roles/set           改一个角色拿多少
 * POST /p/:projectId/model/roles/remove        删一个角色
 * POST /p/:projectId/model/roles/rights        改一个角色的一份带着什么投资权益
 * POST /p/:projectId/model/capital/debt        定下（或者取消）项目的债权条款
 * POST /p/:projectId/model/capital/share       定下（或者取消）项目的收入分成条款
 *
 * 最后三条是三类投资权益的数据入口（docs/PRE-SETTING.md 第 4.5 节）。
 * 每一期的结算照这里记下的条款算（DR-059）。
 *
 * 三条「加」是「自己从零搭」那条路：不依据任何模型，自己定规模、收支和各方条款。
 * 六条「改」和「删」两条路共用：套用来的模型不是定死的，抄过来之后就是这个项目自己的，
 * 发起方要能照线下谈定的结果改（R13）。没有这六条，套用就成了一锤子买卖。
 *
 * 这几条归在 model 功能里，不归 projects：
 * 这样 projects 不用反过来引用 model，省掉一圈相互引用。
 * 项目本身的信息经由 projects 的出口 getProject 取，两边各守各的边界（依赖规则 3）。
 *
 * 看不到的项目一律返回“页面不存在”，不透露它的存在（PRE-SETTING 第 2.4 节 BE2）。
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { isParameterFlow, isParameterSource } from '../../domain/model'
import { isRepaymentMethod, isRewardKind, isSettlementStage } from '../../domain/terms'
import { loginRedirect } from '../auth'
import {
  annualRateSchema,
  getTemplateDetail,
  isRoleCategory,
  listTemplateVersionsByStatus,
  periodCountSchema,
  rightsUnitsSchema,
  totalUnitsSchema
} from '../library'
import { getProject, PROJECT_PATHS } from '../projects'
import type { ProjectView } from '../projects'
import type { NoticeMessage } from '../../design/ui/Notice'
import type { AppEnv } from '../../platform/env'
import { notFoundError } from '../../platform/errors'
import { idSchema, parseField, parseNumberField, readForm } from '../../platform/forms'
import { operationOf, viewerOf, visitOf } from '../../platform/http'
import { appendNotice, NOTICE_PARAMETER } from '../../platform/notices'
import type { Viewer } from '../../platform/viewer'
import { MODEL_FAILURES, resolveModelNotice } from './notices'
import { ProjectModelPage } from './pages/ProjectModelPage'
import type { ModelChoice } from './pages/ProjectModelPage'
import {
  basisSchema,
  firstMessage,
  moneyYuanSchema,
  parameterLabelSchema,
  perMilleSchema,
  periodSchema,
  prioritySchema,
  quantityKeySchema,
  quantityLabelSchema,
  quantityValueSchema,
  roleNameSchema,
  termSchema,
  unitSchema,
  weightSchema
} from './schema'
import {
  addParameter,
  addQuantity,
  addRole,
  applyTemplate,
  getProjectModel,
  removeParameter,
  removeQuantity,
  removeRole,
  setDebtTerms,
  setParameterAmount,
  setQuantity,
  setRoleNumber,
  setRoleRights,
  setShareTerms
} from './service'
import type { ModelWriteResult } from './service'

export const modelRoutes = new Hono<AppEnv>()

const SEE_OTHER = 303
const UNPROCESSABLE = 422

/** 一次最多列出多少个可套用的模型。 */
const CHOICE_LIMIT = 200

/**
 * 找到这个项目，并判断访问者看得到、改不改得了。
 *
 * 看不到时返回 null，调用方一律当作“页面不存在”：
 * 不能让人靠“这个地址报的是 403 还是 404”猜出项目存在。
 */
async function openProject(context: Context<AppEnv>, projectId: string): Promise<ProjectView | null> {
  return await getProject(context.env.DB, projectId, viewerOf(context))
}

/** 页面要用的项目基本信息。 */
function projectOf(view: ProjectView) {
  return {
    id: view.project.id,
    name: view.project.name,
    code: view.project.code,
    href: PROJECT_PATHS.project(view.project.id)
  }
}

/** 本页用到的全部地址。页面不自己拼网址。 */
function pathsOf(projectId: string) {
  return {
    model: PROJECT_PATHS.model(projectId),
    roles: PROJECT_PATHS.roles(projectId),
    applyTemplate: PROJECT_PATHS.applyTemplate(projectId),
    addQuantity: PROJECT_PATHS.addQuantity(projectId),
    addParameter: PROJECT_PATHS.addParameter(projectId),
    addRole: PROJECT_PATHS.addRole(projectId),
    setQuantity: PROJECT_PATHS.setQuantity(projectId),
    removeQuantity: PROJECT_PATHS.removeQuantity(projectId),
    setParameter: PROJECT_PATHS.setParameter(projectId),
    removeParameter: PROJECT_PATHS.removeParameter(projectId),
    setRole: PROJECT_PATHS.setRole(projectId),
    removeRole: PROJECT_PATHS.removeRole(projectId),
    setRoleRights: PROJECT_PATHS.setRoleRights(projectId),
    setDebtTerms: PROJECT_PATHS.setDebtTerms(projectId),
    setShareTerms: PROJECT_PATHS.setShareTerms(projectId)
  }
}

/** 可以套用的模型：全部已发布的版本，写成「行业 / 业务 / 店型 v3」。 */
async function modelChoices(context: Context<AppEnv>): Promise<ModelChoice[]> {
  const rows = await listTemplateVersionsByStatus(context.env.DB, 'published', CHOICE_LIMIT)
  return rows.map((row) => ({
    id: row.id,
    label: `${row.sector_name} / ${row.bu_name} / ${row.sbu_name} v${row.version}`
  }))
}

/**
 * 渲染项目页 · 生意。三个地方共用它：正常打开、套用失败、从零搭的表单填错。
 *
 * 为什么只留一份：这几处都要先判「这个人看不看得到这一页」。
 * 抄三遍的话，以后改可见性要记得三处一起改，那是迟早要漏的。
 *
 * @param status 不给就是 200；表单填错时给 422，原页重显
 */
async function renderModel(
  context: Context<AppEnv>,
  project: ProjectView,
  options: {
    notice?: NoticeMessage | null
    errors?: Record<string, string>
    values?: Record<string, string>
    status?: 422
  } = {}
): Promise<Response> {
  const projectId = project.project.id
  const view = await getProjectModel(context.env.DB, projectId, {
    canView: project.actions.includes('view_detail'),
    canEdit: project.actions.includes('edit_model'),
    templateVersionId: project.project.template?.versionId ?? null
  })
  // 只看得到摘要的人（关注、申请中、公开项目的路人）看不到这门生意怎么算：
  // 这一页是项目内部的内容（R12）。
  if (view === null) {
    throw notFoundError()
  }
  const page = (
    <ProjectModelPage
      visit={visitOf(context)}
      project={projectOf(project)}
      paths={pathsOf(projectId)}
      view={view}
      choices={view.empty && view.editable ? await modelChoices(context) : []}
      notice={options.notice}
      errors={options.errors}
      values={options.values}
    />
  )
  return options.status === undefined ? context.html(page) : context.html(page, options.status)
}

modelRoutes.get(PROJECT_PATHS.model(':projectId'), async (context) => {
  // 路由匹配上了，:projectId 就必定在，所以这里直接取。
  // 不写 `?? ''` 兜底：那段代码永远走不到，留着只会让人以为它在起作用（DR-017）。
  const { projectId } = context.req.param() as { projectId: string }
  const project = await openProject(context, projectId)
  if (project === null) {
    throw notFoundError()
  }
  return await renderModel(context, project, {
    notice: resolveModelNotice(context.req.query(NOTICE_PARAMETER))
  })
})

modelRoutes.post(PROJECT_PATHS.applyTemplate(':projectId'), async (context) => {
  // 同上：路由匹配上了，:projectId 就必定在。
  const { projectId } = context.req.param() as { projectId: string }
  const viewer = viewerOf(context)
  if (viewer === null) {
    return loginRedirect(context)
  }
  const project = await openProject(context, projectId)
  if (project === null) {
    throw notFoundError()
  }

  const renderFailure = async (
    failure: (typeof MODEL_FAILURES)[keyof typeof MODEL_FAILURES],
    errors?: Record<string, string>
  ) => await renderModel(context, project, { notice: failure, errors, status: UNPROCESSABLE })

  if (!project.actions.includes('edit_model')) {
    return await renderFailure(MODEL_FAILURES.not_allowed)
  }

  const form = await readForm(context)
  const templateVersionId = parseField(idSchema, form('templateVersionId'))
  if (!templateVersionId.ok) {
    return await renderFailure(MODEL_FAILURES.template_unusable, {
      templateVersionId: '请选择一个版本。'
    })
  }

  // 套用只在空项目上做。已经有内容时不覆盖：
  // 悄悄盖掉别人填了一半的参数，比报错难查得多。
  const before = await getProjectModel(context.env.DB, projectId, {
    canView: true,
    canEdit: true,
    templateVersionId: null
  })
  if (before !== null && !before.empty) {
    return await renderFailure(MODEL_FAILURES.already_filled)
  }

  const detail = await getTemplateDetail(context.env.DB, templateVersionId.value)
  if (detail === null || detail.content.status !== 'published') {
    return await renderFailure(MODEL_FAILURES.template_unusable, {
      templateVersionId: '这一版不是已发布的版本。'
    })
  }

  // 抄三样：规模项、参数、角色。抄过来之后就是这个项目自己的，可以改、可以删。
  const label = `${detail.path.sector} / ${detail.path.unit} / ${detail.path.sbu} v${detail.content.version}`
  const result = await applyTemplate(
    context.env.DB,
    viewer,
    projectId,
    { versionId: templateVersionId.value, label, content: detail.content },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderFailure(MODEL_FAILURES[result.status])
  }
  return context.redirect(appendNotice(PROJECT_PATHS.model(projectId), 'applied'), SEE_OTHER)
})

// ---------------------------------------------------------------- 自己从零搭

/**
 * 「自己从零搭」那三条写入共用的开头：认人、找项目、判权限。
 *
 * 三条路由做的事不一样，但前面这几步一模一样。抄三遍的话，
 * 以后改权限判断要记得三处一起改——那是迟早要漏的。
 *
 * @returns 可以往下走时给出 viewer 和项目；不能走时给出要直接返回的那个 Response
 */
async function openForEdit(
  context: Context<AppEnv>,
  projectId: string
): Promise<{ ok: true; viewer: Viewer; project: ProjectView } | { ok: false; response: Response }> {
  const viewer = viewerOf(context)
  if (viewer === null) {
    return { ok: false, response: loginRedirect(context) }
  }
  const project = await openProject(context, projectId)
  if (project === null) {
    throw notFoundError()
  }
  if (!project.actions.includes('edit_model')) {
    return {
      ok: false,
      response: await renderModel(context, project, {
        notice: MODEL_FAILURES.not_allowed,
        status: UNPROCESSABLE
      })
    }
  }
  return { ok: true, viewer, project }
}

modelRoutes.post(PROJECT_PATHS.addQuantity(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  const form = await readForm(context)
  const key = parseField(quantityKeySchema, form('key'))
  const label = parseField(quantityLabelSchema, form('label'))
  const unit = parseField(unitSchema, form('unit'))
  const rawValue = form('value')
  const value = quantityValueSchema.safeParse(rawValue)

  const errors: Record<string, string> = {}
  if (!key.ok) {
    errors['key'] = key.message
  }
  if (!label.ok) {
    errors['label'] = label.message
  }
  if (!unit.ok) {
    errors['unit'] = unit.message
  }
  if (!value.success) {
    errors['value'] = firstMessage(value.error, '请填 0 到 999999 的整数。')
  }
  // 把四项的判断并进同一个 gate：过了这一关，下面四个值都一定在。
  // 不写 `key.ok ? key.value : ''` 这种兜底——那一支永远走不到（DR-017）。
  if (!key.ok || !label.ok || !unit.ok || !value.success) {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE,
      values: {
        key: form('key'),
        label: form('label'),
        unit: form('unit'),
        value: rawValue
      }
    })
  }

  const result = await addQuantity(
    context.env.DB,
    opened.viewer,
    projectId,
    { key: key.value, label: label.value, unit: unit.value, value: value.data },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.model(projectId), 'quantity_added'), SEE_OTHER)
})

modelRoutes.post(PROJECT_PATHS.addParameter(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  const form = await readForm(context)
  const label = parseField(parameterLabelSchema, form('label'))
  const unit = parseField(unitSchema, form('unit'))
  const rawFlow = form('flow')
  const rawSource = form('source')
  const rawAmount = form('amount')
  const rawPeriod = form('period')
  const rawDriver = form('driver')

  const errors: Record<string, string> = {}
  if (!label.ok) {
    errors['label'] = label.message
  }
  if (!unit.ok) {
    errors['unit'] = unit.message
  }
  if (!isParameterFlow(rawFlow)) {
    errors['flow'] = '请选择这一项算在哪。'
  }
  if (!isParameterSource(rawSource)) {
    errors['source'] = '请选择这个数是哪来的。'
  }

  // 标着「待补」的允许不填金额：待补不当作零，但也不逼人现在就编一个数出来（R10）。
  // 填了就用填的，没填又不是待补就报错——三种情况都走得到，所以这里的分支不是兜底。
  const pending = rawSource === 'todo'
  const parsedAmount = moneyYuanSchema.safeParse(rawAmount)
  let amountCents = 0
  if (parsedAmount.success) {
    amountCents = parsedAmount.data
  } else if (!pending) {
    errors['amount'] = firstMessage(parsedAmount.error, '请填金额。')
  }

  // 期数可以不填：不填表示每期都发生。
  let period: number | null = null
  if (rawPeriod !== '') {
    const parsedPeriod = periodSchema.safeParse(rawPeriod)
    if (parsedPeriod.success) {
      period = parsedPeriod.data
    } else {
      errors['period'] = firstMessage(parsedPeriod.error, '期数填得不对。')
    }
  }

  // 跟着哪个量变：必须是这个项目已经有的量，不能凭空指一个。
  // 指一个不存在的量，算账时那一项就会被当成「不随规模变」，错得无声无息。
  const current = await getProjectModel(context.env.DB, projectId, {
    canView: true,
    canEdit: true,
    templateVersionId: null
  })
  const driver = rawDriver === '' ? null : rawDriver
  if (driver !== null && current?.quantities.every((item) => item.key !== driver) !== false) {
    errors['driver'] = '这个量不在本项目里。先把它加上，或者选「不随规模变」。'
  }

  // 和上面一样：判断并进 gate，过了这一关 rawFlow 就一定是四个词之一。
  if (!label.ok || !unit.ok || !isParameterFlow(rawFlow) || Object.keys(errors).length > 0) {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE,
      values: {
        label: form('label'),
        unit: form('unit'),
        flow: rawFlow,
        source: rawSource,
        amount: rawAmount,
        period: rawPeriod,
        driver: rawDriver
      }
    })
  }

  const result = await addParameter(
    context.env.DB,
    opened.viewer,
    projectId,
    {
      label: label.value,
      flow: rawFlow,
      amountCents,
      unit: unit.value,
      source: rawSource,
      driver,
      period
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.model(projectId), 'parameter_added'), SEE_OTHER)
})

/** 把表单里那一栏换成角色的分成基数。不是这三个词的一律当作没选。 */
function toRoleBase(value: string): 'revenue' | 'profit' | 'distributable' | null {
  return value === 'revenue' || value === 'profit' || value === 'distributable' ? value : null
}

modelRoutes.post(PROJECT_PATHS.addRole(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }

  const form = await readForm(context)
  const name = parseField(roleNameSchema, form('name'))
  const basis = parseField(basisSchema, form('basis'))
  const contribution = parseField(termSchema, form('contribution'))
  const benefit = parseField(termSchema, form('benefit'))
  const rawCategory = form('category')
  const rawStage = form('stage')
  const rawReward = form('reward')
  const rawPriority = form('priority')
  const rawAmount = form('amount')
  const rawPercent = form('percent')
  const rawBase = form('base')

  const errors: Record<string, string> = {}
  if (!name.ok) {
    errors['name'] = name.message
  }
  if (!basis.ok) {
    errors['basis'] = basis.message
  }
  if (!contribution.ok) {
    errors['contribution'] = contribution.message
  }
  if (!benefit.ok) {
    errors['benefit'] = benefit.message
  }
  if (!isRoleCategory(rawCategory)) {
    errors['category'] = '请选择这一方出的是什么。'
  }
  if (!isSettlementStage(rawStage)) {
    errors['stage'] = '请选择在哪一段结算。'
  }
  if (!isRewardKind(rawReward)) {
    errors['reward'] = '请选择怎么拿钱。'
  }
  const priority = prioritySchema.safeParse(rawPriority)
  if (!priority.success) {
    errors['priority'] = firstMessage(priority.error, '顺序填得不对。')
  }

  // 三种收益形式各要配齐自己那一项。建表的 CHECK 也拦这一条，
  // 但那样用户看到的是一句数据库错误；在这里拦住，才说得清是哪一栏没填。
  // 拿固定金额的要填数，按比例分成的要填比例和基数。各算各的，没填到的留空。
  let amountCents: number | null = null
  if (rawReward === 'fixed') {
    const parsed = moneyYuanSchema.safeParse(rawAmount)
    if (parsed.success) {
      amountCents = parsed.data
    } else {
      errors['amount'] = firstMessage(parsed.error, '固定金额要填一个数。')
    }
  }
  let perMille: number | null = null
  let base: 'revenue' | 'profit' | 'distributable' | null = null
  if (rawReward === 'share_of_base') {
    const parsed = perMilleSchema.safeParse(rawPercent)
    if (parsed.success) {
      perMille = parsed.data
    } else {
      errors['percent'] = firstMessage(parsed.error, '按基数分成要填比例。')
    }
    base = toRoleBase(rawBase)
    if (base === null) {
      errors['base'] = '请选择按哪个数分成。'
    }
  }

  if (
    !name.ok ||
    !basis.ok ||
    !contribution.ok ||
    !benefit.ok ||
    !isRoleCategory(rawCategory) ||
    !isSettlementStage(rawStage) ||
    !isRewardKind(rawReward) ||
    !priority.success ||
    Object.keys(errors).length > 0
  ) {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE,
      values: {
        name: form('name'),
        category: rawCategory,
        stage: rawStage,
        reward: rawReward,
        amount: rawAmount,
        percent: rawPercent,
        base: rawBase,
        priority: rawPriority,
        basis: form('basis'),
        contribution: form('contribution'),
        benefit: form('benefit')
      }
    })
  }

  const result = await addRole(
    context.env.DB,
    opened.viewer,
    projectId,
    {
      name: name.value,
      category: rawCategory,
      stage: rawStage,
      reward: rawReward,
      amountCents,
      perMille,
      base,
      // 分剩下的默认按等权分。谁占多大份额是后面谈出来的，不在这一步定。
      weight: rawReward === 'residual' ? 1 : null,
      priority: priority.data,
      contribution: contribution.value,
      benefit: benefit.value,
      basis: basis.value
    },
    operationOf(context)
  )
  if (result.status !== 'done') {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.model(projectId), 'role_added'), SEE_OTHER)
})

// ---------------------------------------------------------------- 改和删

/**
 * 「改」和「删」六条路由共用的收尾：办成了跳回本页并说一句结果，没办成原页重显并说清原因。
 */
async function afterEdit(
  context: Context<AppEnv>,
  project: ProjectView,
  result: ModelWriteResult,
  success:
    | 'quantity_set'
    | 'quantity_removed'
    | 'parameter_set'
    | 'parameter_removed'
    | 'role_set'
    | 'role_removed'
    | 'rights_set'
    | 'debt_terms_set'
    | 'debt_terms_cleared'
    | 'share_terms_set'
    | 'share_terms_cleared'
): Promise<Response> {
  if (result.status !== 'done') {
    return await renderModel(context, project, {
      notice: MODEL_FAILURES[result.status],
      status: UNPROCESSABLE
    })
  }
  return context.redirect(appendNotice(PROJECT_PATHS.model(project.project.id), success), SEE_OTHER)
}

modelRoutes.post(PROJECT_PATHS.setQuantity(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const key = parseField(quantityKeySchema, form('key'))
  if (!key.ok) {
    throw notFoundError()
  }
  const value = parseNumberField(quantityValueSchema, form('value'))
  if (!value.ok) {
    // 每一行各有一个输入框，所以出错提示按行标：键里带着这个量的标识。
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors: { [`quantity-${key.value}`]: value.message },
      status: UNPROCESSABLE
    })
  }
  const result = await setQuantity(
    context.env.DB,
    opened.viewer,
    projectId,
    key.value,
    value.value,
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'quantity_set')
})

modelRoutes.post(PROJECT_PATHS.removeQuantity(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const key = parseField(quantityKeySchema, form('key'))
  if (!key.ok) {
    throw notFoundError()
  }
  const result = await removeQuantity(
    context.env.DB,
    opened.viewer,
    projectId,
    key.value,
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'quantity_removed')
})

modelRoutes.post(PROJECT_PATHS.setParameter(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const parameterId = parseField(idSchema, form('parameterId'))
  if (!parameterId.ok) {
    throw notFoundError()
  }
  const amount = parseNumberField(moneyYuanSchema, form('amount'))
  if (!amount.ok) {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors: { [`parameter-${parameterId.value}`]: amount.message },
      status: UNPROCESSABLE
    })
  }
  const result = await setParameterAmount(
    context.env.DB,
    opened.viewer,
    projectId,
    parameterId.value,
    amount.value,
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'parameter_set')
})

modelRoutes.post(PROJECT_PATHS.removeParameter(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const parameterId = parseField(idSchema, form('parameterId'))
  if (!parameterId.ok) {
    throw notFoundError()
  }
  const result = await removeParameter(
    context.env.DB,
    opened.viewer,
    projectId,
    parameterId.value,
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'parameter_removed')
})

modelRoutes.post(PROJECT_PATHS.setRole(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const roleId = parseField(idSchema, form('roleId'))
  const reward = form('reward')
  if (!roleId.ok || !isRewardKind(reward)) {
    throw notFoundError()
  }
  // 改的是哪个数由收益形式决定：固定金额按元填，按基数分成按百分比填，分剩下的填权重。
  const value = parseNumberField(
    reward === 'fixed' ? moneyYuanSchema : reward === 'share_of_base' ? perMilleSchema : weightSchema,
    form('value')
  )
  if (!value.ok) {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors: { [`role-${roleId.value}`]: value.message },
      status: UNPROCESSABLE
    })
  }
  const result = await setRoleNumber(
    context.env.DB,
    opened.viewer,
    projectId,
    roleId.value,
    reward,
    value.value,
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'role_set')
})

modelRoutes.post(PROJECT_PATHS.removeRole(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const roleId = parseField(idSchema, form('roleId'))
  if (!roleId.ok) {
    throw notFoundError()
  }
  const result = await removeRole(
    context.env.DB,
    opened.viewer,
    projectId,
    roleId.value,
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'role_removed')
})

// ---------------------------------------------------------------- 三类投资权益

/**
 * 表单里那一栏是不是选了「取消这一类」。
 * 定条款和取消条款共用一个地址：取消就是把这一组清空（一个项目只有一组，没有第二组可删）。
 */
function isClearing(form: (name: string) => string): boolean {
  return form('clear') === 'on'
}

modelRoutes.post(PROJECT_PATHS.setRoleRights(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  const roleId = parseField(idSchema, form('roleId'))
  if (!roleId.ok) {
    throw notFoundError()
  }
  // 两栏都填错时只说第一栏：一次改一处。
  const invalid = async (message: string): Promise<Response> =>
    await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors: { [`rights-${roleId.value}`]: message },
      status: UNPROCESSABLE
    })
  const shareUnits = parseNumberField(rightsUnitsSchema, form('shareUnits'))
  if (!shareUnits.ok) {
    return await invalid(shareUnits.message)
  }
  const equityUnits = parseNumberField(rightsUnitsSchema, form('equityUnits'))
  if (!equityUnits.ok) {
    return await invalid(equityUnits.message)
  }
  const result = await setRoleRights(
    context.env.DB,
    opened.viewer,
    projectId,
    roleId.value,
    { lends: form('lends') === 'on', shareUnits: shareUnits.value, equityUnits: equityUnits.value },
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'rights_set')
})

modelRoutes.post(PROJECT_PATHS.setDebtTerms(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  if (isClearing(form)) {
    const cleared = await setDebtTerms(context.env.DB, opened.viewer, projectId, null, operationOf(context))
    return await afterEdit(context, opened.project, cleared, 'debt_terms_cleared')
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
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE,
      values: {
        debtRate: form('debtRate'),
        debtPeriodsPerYear: form('debtPeriodsPerYear'),
        debtPeriods: form('debtPeriods'),
        debtMethod: method
      }
    })
  }
  const result = await setDebtTerms(
    context.env.DB,
    opened.viewer,
    projectId,
    {
      annualRateBp: rate.value,
      periodsPerYear: periodsPerYear.value,
      periods: periods.value,
      method
    },
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'debt_terms_set')
})

modelRoutes.post(PROJECT_PATHS.setShareTerms(':projectId'), async (context) => {
  const { projectId } = context.req.param() as { projectId: string }
  const opened = await openForEdit(context, projectId)
  if (!opened.ok) {
    return opened.response
  }
  const form = await readForm(context)
  if (isClearing(form)) {
    const cleared = await setShareTerms(context.env.DB, opened.viewer, projectId, null, operationOf(context))
    return await afterEdit(context, opened.project, cleared, 'share_terms_cleared')
  }

  const percent = parseNumberField(perMilleSchema, form('sharePercent'))
  const totalUnits = parseNumberField(totalUnitsSchema, form('shareTotalUnits'))
  const errors: Record<string, string> = {}
  if (!percent.ok) {
    errors['sharePercent'] = percent.message
  }
  if (!totalUnits.ok) {
    errors['shareTotalUnits'] = totalUnits.message
  }
  if (!percent.ok || !totalUnits.ok) {
    return await renderModel(context, opened.project, {
      notice: MODEL_FAILURES.invalid,
      errors,
      status: UNPROCESSABLE,
      values: { sharePercent: form('sharePercent'), shareTotalUnits: form('shareTotalUnits') }
    })
  }
  const result = await setShareTerms(
    context.env.DB,
    opened.viewer,
    projectId,
    { perMille: percent.value, totalUnits: totalUnits.value },
    operationOf(context)
  )
  return await afterEdit(context, opened.project, result, 'share_terms_set')
})
