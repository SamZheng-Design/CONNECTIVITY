/**
 * 工程图登记表：每块积木要过的工序。
 * 与 docs/WORKFLOW.md 第 2 节一致，改动时两处一起改。
 */

/** 一道工序。 */
export type GateDefinition = {
  id: string
  name: string
  /** 这道工序要回答的问题。 */
  question: string
  /** 过关的凭据。 */
  evidence: string
}

export const GATES: GateDefinition[] = [
  {
    id: 'G1',
    name: '说明',
    question: '这一块做什么、不做什么、做完能看到什么？',
    evidence: '积木记录里的范围说明'
  },
  {
    id: 'G2',
    name: '设计评审',
    question: '各角色对方案有没有分歧？分歧怎么定的？',
    evidence: '写进决策记录的结论和理由'
  },
  {
    id: 'G3',
    name: '实现',
    question: '代码是否完整、是否守住模块边界？',
    evidence: '代码与对应的自动测试'
  },
  {
    id: 'G4',
    name: '自检',
    question: '格式、类型、测试与覆盖率、构建、产物体积是否全部通过？',
    evidence: 'npm run check 的实际输出'
  },
  {
    id: 'G5',
    name: '走查',
    question: '站点真实跑起来之后，冒烟检查、浏览器走查、进程和日志是否都正常？观感是否过关？',
    evidence: 'npm run verify 的实际输出、截图'
  },
  {
    id: 'G6',
    name: '记录',
    question: '工程图、文档是否与代码一致？哪些是模拟的、哪些没做？代码是否已同步到 GitHub？',
    evidence: '更新后的工程图登记表、积木记录、提交、npm run sync 的实际输出'
  }
]
