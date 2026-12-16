/**
 * 积分引擎的实测。纯计算，不需要数据库。
 *
 * 这一份守着四条，每一条都是「分数会不会骗人」的问题：
 *
 *   一、**没有样本就没有分数，不是零分。** 新人是「暂无」，不是 0 分。
 *   二、**每个分数都带样本数。** 1 次满分和 100 次满分不是一回事。
 *   三、**履约比打分重（2:1）。** 打分能刷，履约记录刷不了。
 *   四、**经营不及预期不扣信用分。** 生意没做好是风险，不是失信。
 */
import { describe, expect, it } from 'vitest'
import { calculateReputation } from '../../src/domain/reputation'
import type { PeerRating, PerformanceEvent } from '../../src/domain/reputation'

function kept(kind: PerformanceEvent['kind'], times: number): PerformanceEvent[] {
  return Array.from({ length: times }, () => ({ kind, kept: true }))
}

function broke(kind: PerformanceEvent['kind'], times: number): PerformanceEvent[] {
  return Array.from({ length: times }, () => ({ kind, kept: false }))
}

function stars(category: PeerRating['category'], value: number, times = 1): PeerRating[] {
  return Array.from({ length: times }, () => ({ category, stars: value }))
}

describe('没有样本就没有分数，不是零分', () => {
  it('一条记录都没有的新人，每一项都是「暂无」', () => {
    const result = calculateReputation({ events: [], ratings: [], projectsCounted: 0 })

    // 这一条是整个引擎最要紧的：0 分的意思是「他失约过」，
    // 而新人只是还没开始。两者绝不能长得一样（R10）。
    expect(result.credit).toBeNull()
    expect(result.rating).toBeNull()
    expect(result.overall).toBeNull()
    expect(result.abilities).toEqual([])
  })

  it('只有履约、还没人评过的人，总分就是信用分，不拿 0 去填互评那一侧', () => {
    const result = calculateReputation({
      events: kept('sign', 4),
      ratings: [],
      projectsCounted: 2
    })

    expect(result.credit).toEqual({ value: 100, samples: 4 })
    expect(result.rating).toBeNull()
    // 拿 0 填互评的话会算成 67 分，那 33 分的缺口凭空而来，没有事实撑着。
    expect(result.overall).toEqual({ value: 100, samples: 4 })
  })

  it('只有互评、还没履约记录的人，总分就是评级分', () => {
    const result = calculateReputation({
      events: [],
      ratings: stars('labor', 4, 3),
      projectsCounted: 1
    })

    expect(result.credit).toBeNull()
    expect(result.overall).toEqual({ value: 80, samples: 3 })
  })
})

describe('每个分数都带着样本数', () => {
  it('1 次满分和 100 次满分，分数一样，样本数不一样', () => {
    const once = calculateReputation({ events: kept('deliver', 1), ratings: [], projectsCounted: 1 })
    const many = calculateReputation({
      events: kept('deliver', 100),
      ratings: [],
      projectsCounted: 20
    })

    expect(once.credit?.value).toBe(100)
    expect(many.credit?.value).toBe(100)
    // 分数相同，分量不同。只给分数不给样本数，等于把这个差别藏起来。
    expect(once.credit?.samples).toBe(1)
    expect(many.credit?.samples).toBe(100)
  })
})

describe('信用分只看守约', () => {
  it('4 次里守约 3 次是 75 分', () => {
    const result = calculateReputation({
      events: [...kept('sign', 3), ...broke('deliver', 1)],
      ratings: [],
      projectsCounted: 2
    })
    expect(result.credit).toEqual({ value: 75, samples: 4 })
  })

  it('一次都没守约是 0 分——这个 0 是有事实撑着的', () => {
    const result = calculateReputation({
      events: broke('deliver', 3),
      ratings: [],
      projectsCounted: 1
    })
    // 和新人那个「暂无」区别就在这里：这个 0 说的是「他三次都失约了」。
    expect(result.credit).toEqual({ value: 0, samples: 3 })
  })

  it('经营不及预期不进履约记录，所以不扣信用分', () => {
    // 这一条测的是边界：亏损、分红为零这些事，根本不会生成 PerformanceEvent。
    // 一个项目亏得一塌糊涂，但各方都按约签了、按约到位了、按约认了账，
    // 信用分就该是满分——生意没做好是风险，不是失信。
    const result = calculateReputation({
      events: [...kept('sign', 1), ...kept('deliver', 1), ...kept('confirm', 1)],
      ratings: [],
      projectsCounted: 1
    })
    expect(result.credit).toEqual({ value: 100, samples: 3 })
  })
})

describe('履约比打分重：2 比 1', () => {
  it('履约满分、互评 60 分，总分偏向履约那一侧', () => {
    const result = calculateReputation({
      events: kept('sign', 2),
      ratings: stars('capital', 3, 2),
      projectsCounted: 1
    })

    expect(result.credit?.value).toBe(100)
    expect(result.rating?.value).toBe(60)
    // (100×2 + 60×1) / 3 = 86.67 → 87。若按 1:1 则是 80。
    expect(result.overall?.value).toBe(87)
  })

  it('刷好评救不回失约：履约 0 分、互评满分，总分仍然偏低', () => {
    const result = calculateReputation({
      events: broke('deliver', 3),
      ratings: stars('labor', 5, 10),
      projectsCounted: 2
    })

    // 十个人给他打满分，也只能把总分抬到 33。
    // 打分能刷，履约记录刷不了——权重就是这么定的理由。
    expect(result.overall?.value).toBe(33)
  })

  it('总分的样本数是两边之和', () => {
    const result = calculateReputation({
      events: kept('sign', 3),
      ratings: stars('capital', 4, 2),
      projectsCounted: 1
    })
    expect(result.overall?.samples).toBe(5)
  })
})

describe('分项能力分：出钱靠谱不代表出力靠谱', () => {
  it('按角色类别分开算，不合成一个数', () => {
    const result = calculateReputation({
      events: [],
      ratings: [...stars('capital', 5, 2), ...stars('labor', 2, 2)],
      projectsCounted: 2
    })

    const byCategory = Object.fromEntries(result.abilities.map((item) => [item.category, item.score.value]))
    expect(byCategory).toEqual({ capital: 100, labor: 40 })

    // 合成一个数会得到 70，那个 70 既不说明他出钱靠谱，也不说明他出力一般。
    expect(result.rating?.value).toBe(70)
  })

  it('没有样本的类别整项不列，不摆一个「暂无」占地方', () => {
    const result = calculateReputation({
      events: [],
      ratings: stars('resource', 4),
      projectsCounted: 1
    })

    expect(result.abilities).toHaveLength(1)
    expect(result.abilities[0]?.category).toBe('resource')
  })

  it('分项的顺序固定，不随数据进来的先后变', () => {
    const result = calculateReputation({
      events: [],
      ratings: [...stars('coordination', 4), ...stars('capital', 4)],
      projectsCounted: 1
    })
    // 页面上一个人的名片不该每次刷新都换个顺序。
    expect(result.abilities.map((item) => item.category)).toEqual(['capital', 'coordination'])
  })
})

describe('只有走到分账的项目才计分', () => {
  it('计分的项目数原样带出来', () => {
    const result = calculateReputation({
      events: kept('confirm', 2),
      ratings: [],
      projectsCounted: 2
    })
    // 这个数由上层决定（只数有分账记录的项目），引擎只负责如实带出来。
    expect(result.projectsCounted).toBe(2)
  })
})
