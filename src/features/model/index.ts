/**
 * 项目模型功能的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是项目自己的量、参数、角色，以及由它们算出的两本账。
 * apply 一个模板 = 把那一版抄一份进来，抄完各走各的。
 */
export {
  applyTemplateStatements,
  getModel,
  removeParameter,
  removeRole,
  setParameterAmount,
  setQuantity
} from './service'
export type {
  ModelView,
  ModelWriteResult,
  ParameterItemView,
  QuantityView,
  RoleItemView,
  TemplateContent
} from './service'
