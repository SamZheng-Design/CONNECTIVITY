/**
 * 合约的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块管的是「把方案落成合约，各方逐张签」。四页分工：
 *   model     这门生意怎么算。活的。
 *   roles     这一项由谁来分。活的。
 *   proposal  发布那一刻的快照。冻住的（R5）。
 *   这里      按方案生成，一行参与一份（R3）；经济条款取自方案（R6）。
 *
 * **签约本身不在平台做**：条款送去电子签机构，接回一个编号
 * （docs/PRE-SETTING.md 第 12.0 节）。
 */
export { contractRoutes } from './routes'
export { draftContract } from './draft'
export type { DraftInput } from './draft'
export { generateContracts, getContract, getContracts, signContract } from './service'
export type { ContractsView, ContractView, ContractWriteResult } from './service'
