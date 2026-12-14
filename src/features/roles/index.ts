/**
 * 角色与参与的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是「谁承担了哪个角色」。角色条款本身归 model 功能——
 * 条款挂在角色上（R1），人挂在参与上，两件事分开，所以角色可以先于人存在。
 */
export { rolesRoutes } from './routes'
export {
  addParticipation,
  getModelWithParticipations,
  getParticipations,
  removeParticipation,
  setParticipationUnits
} from './service'
export type { ParticipationView, RolesWriteResult } from './service'
