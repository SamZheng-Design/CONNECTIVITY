/**
 * 工程图功能里，服务端页面与浏览器交互块之间的约定。
 *
 * 总览页由服务端把每条流程的步骤直接输出成页面元素，交互块只负责切换显示和高亮。
 * 双方靠下面这些名字对接：页面按这里的名字输出，交互块按这里的名字读取。
 */

/** 网址 # 后面用来记住所选流程的键，例如 /blueprint#flow=rule-chain。 */
export const FLOW_HASH_KEY = 'flow'

/** 把一步经过的模块编号写进元素属性时用的分隔符。 */
const MODULE_ID_SEPARATOR = ','

/** 把模块编号列表写成一个属性值。 */
export function formatModuleIds(moduleIds: string[]): string {
  return moduleIds.join(MODULE_ID_SEPARATOR)
}

/** 把属性值还原成模块编号列表。空值返回空列表。 */
export function parseModuleIds(value: string | undefined): string[] {
  if (value === undefined || value === '') {
    return []
  }
  return value.split(MODULE_ID_SEPARATOR)
}
