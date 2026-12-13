/**
 * 量：一个项目用来描述规模的计量项。
 *
 * 这一份是整块地基上最要紧的一个决定，所以写清楚为什么这样做。
 *
 * 量**由数据定义，不写在代码里**。网球的量是场地数、教练人数、租赁面积；
 * 演唱会的量是场数、场馆座位、票价、售出率。两门生意没有一个词是相同的。
 * 如果把这些词写成代码里的字段或者数据库的 CHECK 枚举，接一门新生意就要改代码、
 * 跑迁移——那就不是平台，是某一门生意的系统。
 *
 * 所以这里只定义「量是什么形状」，不定义「有哪些量」。有哪些量由项目自己的数据说了算。
 */

/** 一个量的定义。key 在一个项目内唯一，参数靠它找到自己跟着谁变。 */
export type Quantity = {
  /** 机器用的标识，例如 courts、shows。项目内唯一 */
  key: string
  /** 人看的叫法，例如「场地数」「场数」 */
  label: string
  /** 单位，例如「片」「场」「座」。可以不写 */
  unit?: string
}

/** 一组量现在的取值：量的 key → 数值。 */
export type Quantities = Readonly<Record<string, number>>

/**
 * 取一个量的值。没有这个量时返回 undefined，**不返回 0**。
 *
 * 这个区别很重要：0 是一个有意义的规模（0 场演出），而「没有这个量」意味着
 * 这条参数根本不该跟着它缩放。两者混淆会把成本悄悄算成 0（核心规则 R10 的精神）。
 */
export function valueOf(quantities: Quantities, key: string): number | undefined {
  return Object.prototype.hasOwnProperty.call(quantities, key) ? quantities[key] : undefined
}

/**
 * 算一条参数的缩放倍数：现在的规模相对基准规模是几倍。
 *
 * @param driver 跟着哪个量变。为 null 表示不随规模变
 * @returns 倍数。不缩放时返回 1
 *
 * 几种刻意的处理：
 *   driver 为 null            → 1，固定开支不随规模动
 *   基准或现状缺这个量         → 1，宁可不缩放，也不凭空假设一个基准
 *   基准是 0                  → 1，没有基准就没有比例可言，而且不能除以零
 */
export function scaleFactor(driver: string | null | undefined, now: Quantities, base: Quantities): number {
  if (driver === null || driver === undefined || driver === '') {
    return 1
  }
  const nowValue = valueOf(now, driver)
  const baseValue = valueOf(base, driver)
  if (nowValue === undefined || baseValue === undefined || baseValue === 0) {
    return 1
  }
  return nowValue / baseValue
}
