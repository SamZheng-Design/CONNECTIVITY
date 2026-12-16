/**
 * 积分引擎：由履约事实和互评算出各项分数。
 *
 * 纯计算，不碰数据库、网络和页面。
 *
 * 这一层守着三条，每一条都是为了让分数**经得起问**：
 *
 *   一、**没有样本就没有分数，不是零分。**
 *      一个新人的信用分是「还没有」，不是 0——0 分的意思是「他失约过」，
 *      而他只是还没开始。这是 R10 在声誉这一侧的落点：「暂无」不等于 0。
 *
 *   二、**每个分数都带着样本数。** 1 次里守约 1 次是 100 分，
 *      100 次里守约 100 次也是 100 分，这两个 100 分的分量完全不同。
 *      只给分数不给样本数，等于把这个差别藏起来。
 *
 *   三、**履约比打分重：权重 2 比 1。**
 *      打分能刷——互相吹捧、人情分、报复性差评；
 *      履约记录刷不了，它是签没签、到没到、认没认这些已经发生的事。
 *      所以总分里履约占三分之二。
 */

/** 一次履约事实。守约与否由事实判定，不由人打分。 */
export const PERFORMANCE_KINDS = ['sign', 'deliver', 'confirm'] as const
export type PerformanceKind = (typeof PERFORMANCE_KINDS)[number]

export const PERFORMANCE_KIND_LABELS: Record<PerformanceKind, string> = {
  sign: '按约签署',
  deliver: '按约到位',
  confirm: '按约确认分账'
}

/**
 * 一条履约记录。
 * @param kept 守约了没有。注意：**经营不及预期不算失约**——
 *   生意没做好是风险，不是失信。这里只看他答应的那件事做没做。
 */
export type PerformanceEvent = {
  kind: PerformanceKind
  kept: boolean
}

/** 角色类别。和 project_roles.category 同一套词。 */
export const ROLE_CATEGORIES = ['capital', 'labor', 'resource', 'coordination'] as const
export type RoleCategory = (typeof ROLE_CATEGORIES)[number]

export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  capital: '出钱',
  labor: '出力',
  resource: '出资源',
  coordination: '牵头组织'
}

export function isRoleCategory(value: string): value is RoleCategory {
  return (ROLE_CATEGORIES as readonly string[]).includes(value)
}

/** 一次互评：在某个角色类别上被打了几颗星。 */
export type PeerRating = {
  category: RoleCategory
  /** 1 到 5 颗星。 */
  stars: number
}

/**
 * 一个分数。
 *
 * **没有样本时整个分数是 null，不是 { value: 0 }。**
 * 页面上显示「暂无」，而不是一个会被误读成「很差」的 0。
 */
export type Score = {
  /** 0 到 100 的整数。 */
  value: number
  /** 这个分数是由几条记录算出来的。 */
  samples: number
}

/** 一个主体的全部分数。 */
export type Reputation = {
  /** 信用分：只看守约。经营不及预期不扣分。 */
  credit: Score | null
  /** 评级分：来自成员互评。 */
  rating: Score | null
  /** 分项能力分：按角色类别分开看。只列有样本的那几项。 */
  abilities: { category: RoleCategory; score: Score }[]
  /** 总分：履约和互评按 2:1 合成。两者都没有时是 null。 */
  overall: Score | null
  /** 计分的项目数。只有走到分账的项目才算。 */
  projectsCounted: number
}

export type ReputationInput = {
  events: PerformanceEvent[]
  ratings: PeerRating[]
  /** 有分账记录的项目数。没走到分账的项目不计分。 */
  projectsCounted: number
}

/** 履约这一侧权重 2，互评那一侧权重 1。见本文件开头第三条。 */
const CREDIT_WEIGHT = 2
const RATING_WEIGHT = 1

/** 五颗星换算成百分制。 */
const MAX_STARS = 5

/** 守约率换成 0-100 的整数。没有样本就没有分数。 */
function creditOf(events: PerformanceEvent[]): Score | null {
  if (events.length === 0) {
    return null
  }
  const kept = events.filter((event) => event.kept).length
  return { value: Math.round((kept / events.length) * 100), samples: events.length }
}

/** 星数的平均换成 0-100 的整数。没有样本就没有分数。 */
function ratingOf(ratings: PeerRating[]): Score | null {
  if (ratings.length === 0) {
    return null
  }
  const total = ratings.reduce((sum, item) => sum + item.stars, 0)
  return {
    value: Math.round((total / ratings.length / MAX_STARS) * 100),
    samples: ratings.length
  }
}

/**
 * 算出一个主体的全部分数。
 *
 * @param input 履约记录和互评。都来自已经发生的事，这一层不自己去查。
 */
export function calculateReputation(input: ReputationInput): Reputation {
  const credit = creditOf(input.events)
  const rating = ratingOf(input.ratings)

  // 分项能力分：按角色类别把互评分开看。
  // 一个人出钱很靠谱，不代表他出力也靠谱——合成一个数就把这个区别抹掉了。
  const abilities: { category: RoleCategory; score: Score }[] = []
  for (const category of ROLE_CATEGORIES) {
    const inCategory = input.ratings.filter((item) => item.category === category)
    const score = ratingOf(inCategory)
    // 这一类没有样本就整项不列。列一个「暂无」只是占地方。
    if (score !== null) {
      abilities.push({ category, score })
    }
  }

  return {
    credit,
    rating,
    abilities,
    overall: combine(credit, rating),
    projectsCounted: input.projectsCounted
  }
}

/**
 * 把信用分和评级分合成总分。
 *
 * 只有一侧有分数时，总分就是那一侧——不拿 0 去填另一侧。
 * 拿 0 填的话，一个履约完美但还没人评过的人会被算成 67 分，
 * 那个 33 分的缺口凭空而来，没有任何事实支撑。
 */
function combine(credit: Score | null, rating: Score | null): Score | null {
  if (credit === null) {
    return rating
  }
  if (rating === null) {
    return credit
  }
  const weighted = credit.value * CREDIT_WEIGHT + rating.value * RATING_WEIGHT
  return {
    value: Math.round(weighted / (CREDIT_WEIGHT + RATING_WEIGHT)),
    samples: credit.samples + rating.samples
  }
}
