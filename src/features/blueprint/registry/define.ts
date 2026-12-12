/**
 * 工程图登记表：填写模块时用的辅助函数。
 */
import type { ModuleDefinition, ModuleInput } from './types'

/**
 * 把一条模块登记补全成完整结构。
 * 省略的列表字段（页面、数据对象、规则、依赖、文件、测试、模拟环节）按空列表处理。
 */
export function defineModule(input: ModuleInput): ModuleDefinition {
  return {
    pages: [],
    dataObjects: [],
    rules: [],
    dependsOn: [],
    files: [],
    tests: [],
    simulated: [],
    ...input
  }
}
