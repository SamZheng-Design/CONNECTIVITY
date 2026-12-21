/**
 * 项目模型功能的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是项目自己的量、参数、角色，以及由它们算出的两本账。
 * apply 一个模型 = 把那一版抄一份进来，抄完各走各的。
 *
 * modelRoutes   项目页 · 生意的网址
 */
export { modelRoutes } from './routes'
export {
  addParameter,
  addQuantity,
  addRole,
  applyTemplate,
  applyTemplateStatements,
  getModel,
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
export type {
  CapitalView,
  ModelView,
  ModelWriteResult,
  NewParameter,
  NewQuantity,
  NewRole,
  ParameterItemView,
  ProjectModelView,
  QuantityView,
  RoleItemView,
  RoleRightsChange,
  TemplateContent
} from './service'
