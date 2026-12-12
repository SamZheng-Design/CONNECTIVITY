/**
 * 工程图登记表的数据结构。
 *
 * 负责：定义系统、模块、流程、规则、积木这五类条目的形状。
 * 不负责：条目的内容（见同目录下的其他文件）。
 */

/** 建设状态。built 已完成；building 已有一部分，后续积木还会补充；planned 尚未开始。 */
export type BuildStatus = 'built' | 'building' | 'planned'

/** 系统：产品的一个大部件，由若干模块组成。 */
export type SystemDefinition = {
  id: string
  name: string
  /** 一句话说明这个系统管什么。 */
  summary: string
}

/** 模块对外提供的一个页面或接口。 */
export type PageDefinition = {
  path: string
  name: string
  /** 谁能访问。 */
  access: string
}

/** 模块里的一个文件，以及它负责的事。 */
export type FileDefinition = {
  path: string
  role: string
}

/** 模块：一个可以单独定位和修改的部件，对应代码里的一个目录。 */
export type ModuleDefinition = {
  id: string
  systemId: string
  name: string
  summary: string
  /** 涉及的积木编号，按先后排列。 */
  bricks: string[]
  status: BuildStatus
  /** 代码位置。通常是目录，个别是单个文件。 */
  directory: string
  responsibilities: string[]
  pages: PageDefinition[]
  /** 这个模块负责读写的数据对象，名称与 docs/PRE-SETTING.md 第 6 节一致。 */
  dataObjects: string[]
  /** 这个模块必须遵守的核心规则编号。 */
  rules: string[]
  /** 这个模块依赖的其他模块。 */
  dependsOn: string[]
  /** 已经存在的文件。只有 built 和 building 状态的模块才填。 */
  files: FileDefinition[]
  /** 这个模块的自动测试文件。 */
  tests: string[]
  /** 这个模块里哪些环节是模拟的。 */
  simulated: string[]
}

/** 填写模块时可以省略的字段，省略时按空列表处理。 */
export type ModuleInput = Omit<
  ModuleDefinition,
  'pages' | 'dataObjects' | 'rules' | 'dependsOn' | 'files' | 'tests' | 'simulated'
> &
  Partial<
    Pick<ModuleDefinition, 'pages' | 'dataObjects' | 'rules' | 'dependsOn' | 'files' | 'tests' | 'simulated'>
  >

/** 流程里的一步。 */
export type FlowStep = {
  name: string
  description: string
  /** 这一步由哪些模块承担。 */
  moduleIds: string[]
}

/** 流程：一件事怎样依次经过各个模块。 */
export type FlowDefinition = {
  id: string
  name: string
  summary: string
  steps: FlowStep[]
}

/** 核心规则，编号与 docs/PRE-SETTING.md 第 5 节一致。 */
export type RuleDefinition = {
  id: string
  text: string
}

/** 积木：一个开发批次。 */
export type BrickDefinition = {
  id: string
  name: string
  /** 这一块做什么。 */
  scope: string
  /** 做完能看到什么。 */
  outcome: string
  status: BuildStatus
}
