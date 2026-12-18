/**
 * 认证功能的网址，集中在这一处。认证页的网址由门槛定义（src/platform/gate.ts），这里原样引用。
 */
import { GATE_PATHS } from '../../platform/gate'

export const VERIFY_PATHS = {
  /** 认证页：当前身份的认证状态和办理入口。 */
  verify: GATE_PATHS.verify,
  /** 提交个人实名（提交表单）。 */
  person: `${GATE_PATHS.verify}/person`,
  /** 提交企业认证（提交表单）。 */
  company: `${GATE_PATHS.verify}/company`,
  /** 授权经办人（提交表单）。 */
  operators: `${GATE_PATHS.verify}/operators`,
  /** 撤销经办人（提交表单）。 */
  operatorRevoke: `${GATE_PATHS.verify}/operators/revoke`,
  /** 办理开户（提交表单）。 */
  onboard: `${GATE_PATHS.verify}/onboard`
} as const

/**
 * 认证页的网址参数：这一趟是来办哪一步的。
 * 门槛把只实名、还没开户的人带过来时带着 step=onboard（见 src/platform/gate.ts）。
 */
export const STEP_PARAMETER = 'step'
export const ONBOARD_STEP = 'onboard'
