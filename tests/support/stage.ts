/**
 * 测试用的阶段摆位：把一个已发布的项目直接放到某个阶段上。
 *
 * 为什么需要它：募资、合约、到位、结算这四类事只在各自的阶段办（DR-050）。
 * 测「分账算得对不对」的用例，关心的是分账，不是项目怎么一步步走到运营——
 * 每个用例都从发方案、确认、认购、签约、到位走一遍，一个文件要多跑十几分钟，
 * 而且任何一步改了，几百个不相干的用例跟着红。
 *
 * 所以这里直接改库里的阶段。**这是测试的准备步骤，不是产品的入口**：
 * 产品里推进阶段只有一条路（POST /p/:id/advance），它的每一道条件
 * 由 tests/domain/lifecycle.test.ts 和 tests/features/projects 下的用例单独测；
 * 整条链路真的走得通，由 seed/seed.ts 对着运行中的站点逐步走一遍来证明。
 *
 * 只能摆到「组局」之后、「结束」之前的阶段：草稿和终止各有自己的约束
 * （没发布时间、要有终止原因），不走这里。
 */
import type { ProjectStage } from '../../src/domain/lifecycle'

/** 可以摆到的阶段。 */
export type PlaceableStage = Extract<
  ProjectStage,
  'forming' | 'confirming' | 'funding' | 'signing' | 'funded' | 'operating'
>

/**
 * 把项目放到某个阶段上。项目必须已经发布过。
 * @throws Error 没有改到任何一行时（项目不存在，或者已经终止——终止的项目改不动）
 */
export async function placeAtStage(
  database: D1Database,
  projectId: string,
  stage: PlaceableStage
): Promise<void> {
  const result = await database
    .prepare(`UPDATE projects SET stage = ? WHERE id = ? AND stage NOT IN ('draft', 'terminated')`)
    .bind(stage, projectId)
    .run()
  if (result.meta.changes === 0) {
    throw new Error(`摆不到「${stage}」：项目不存在、还是草稿，或者已经终止`)
  }
}
