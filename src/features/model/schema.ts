/**
 * 项目模型的入参结构：自己从零搭这门生意时，填的那几样东西。
 *
 * 负责：量、参数、角色各项填得对不对，并整理成统一的写法。
 * 不负责：这个人有没有权限改（见 routes.tsx 和 src/domain/lifecycle）；
 *        同一个项目里 key 有没有重复（那要查数据库，见 service.ts）。
 *
 * 这里刻意**不枚举任何一个量的名字**。网球的「场地数」和演唱会的「场次」
 * 在这一层没有区别，都只是一段用户自己起的标识（docs/PRE-SETTING.md 第 1.1.1 节）。
 */
import { z } from 'zod'

/**
 * 取出核对失败的第一句原因。
 *
 * 原先每处都写 `error.issues[0]?.message ?? '…'`。zod 在失败时一定至少有一条 issue，
 * 而 message 一定是字符串，所以那两个兜底永远走不到——重复六遍就是十二段死代码（DR-017）。
 * 收到这里只留一份，而且这一份自己说清楚了为什么还留着那个默认值：
 * 它是类型上的要求，不是真会发生的情况。
 */
export function firstMessage(error: z.ZodError, fallback: string): string {
  const issue = error.issues[0]
  return issue === undefined ? fallback : issue.message
}

/**
 * 量的标识：小写字母开头，后面接小写字母和数字，2 到 24 位。
 *
 * 为什么要有这么个东西，而不是直接拿中文名当标识：参数要靠它指明「跟着哪个量变」，
 * 存进数据库之后名字改了也不该断掉。所以名字是名字，标识是标识。
 */
export const quantityKeySchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(
    z
      .string()
      .min(2, '标识至少 2 位。')
      .max(24, '标识不要超过 24 位。')
      .regex(/^[a-z][a-z0-9]*$/, '标识只能用小写字母和数字，而且要以字母开头，例如 courts、shows。')
  )

/** 量的名字：1 到 20 个字，例如「场地数」「场次」。 */
export const quantityLabelSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写这个量叫什么。').max(20, '名字不要超过 20 个字。'))

/**
 * 量的取值：0 到 999999 的整数。
 *
 * 只收整数：场地数、场次、人数都是整数。要表达「平均每场 41880 座」这种，
 * 那是两个量（场次、每场座位数），不是一个小数。
 */
export const quantityValueSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d{1,6}$/, '请填 0 到 999999 的整数。'))
  .transform((input) => Number(input))

/** 单位：可以不写，最多 12 个字，例如「片」「场」「人」。 */
export const unitSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(12, '单位不要超过 12 个字。'))

/** 参数的名字：1 到 40 个字，例如「月租金」「票房收入」。 */
export const parameterLabelSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写这一项叫什么。').max(40, '名字不要超过 40 个字。'))

/**
 * 金额：用户按「元」填，存进数据库的是整数「分」（核心规则 R7）。
 * 最多两位小数；不接受负数——是收入还是支出由「算在哪」决定，不靠正负号表达。
 */
export const moneyYuanSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d+(?:\.\d{1,2})?$/, '金额请填数字，最多两位小数，单位是元。'))
  .transform((input) => Math.round(Number(input) * 100))
  .pipe(z.number().int().max(100_000_000_000_000, '金额太大了，请检查是不是多填了几位。'))

/** 第几期发生：可以不填，不填表示每期都发生。填的话是 0 到 999 的整数。 */
export const periodSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,3}$/, '期数请填 0 到 999 的整数，不填表示每期都发生。'))
  .transform((input) => Number(input))

/** 角色的名字：1 到 20 个字，例如「房东」「投资人」。 */
export const roleNameSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写角色叫什么。').max(20, '名字不要超过 20 个字。'))

/** 千分数：0 到 1000 的整数。页面上按百分比填，这里换算后核对。 */
export const perMilleSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d+(?:\.\d)?$/, '比例请填 0 到 100 之间的数字，最多一位小数。'))
  .transform((input) => Math.round(Number(input) * 10))
  .pipe(z.number().int().min(0).max(1000, '比例不能超过 100%。'))

/** 分配顺序：0 到 999 的整数，小的先拿。 */
export const prioritySchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,3}$/, '顺序请填 0 到 999 的整数。'))
  .transform((input) => Number(input))

/** 这个角色的钱按什么算，一句话。可以不写。 */
export const basisSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(120, '算法说明不要超过 120 个字。'))

/** 贡献条款、收益条款：可以不写，最多 200 个字。 */
export const termSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(200, '条款不要超过 200 个字。'))

/** 分剩下的那部分时占几份：0 到 9999 的整数。0 表示这一轮不参与分。 */
export const weightSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,4}$/, '权重请填 0 到 9999 的整数。'))
  .transform((input) => Number(input))

/** 每一份带几份收入分成、带几股：0 到 9999 的整数。0 就是不带。 */
export const rightsUnitsSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,4}$/, '份数请填 0 到 9999 的整数，0 就是不带。'))
  .transform((input) => Number(input))

/**
 * 年利率：用户按百分比填，存的是万分数（8% 存 800）。最多两位小数，不超过 10000%。
 * 上限和引擎接受的范围相同（src/domain/terms/capital.ts）。
 */
export const annualRateSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d+(?:\.\d{1,2})?$/, '年利率请填数字，最多两位小数，单位是 %。'))
  .transform((input) => Math.round(Number(input) * 100))
  .pipe(z.number().int().max(1_000_000, '年利率不能超过 10000%。'))

/** 期数：分几期还完、一年折合几期。1 到 1200 的整数。 */
export const periodCountSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,4}$/, '期数请填 1 到 1200 的整数。'))
  .transform((input) => Number(input))
  .pipe(z.number().int().min(1, '期数至少是 1。').max(1200, '期数不能超过 1200。'))

/** 收入分成一共多少份：1 到 100 万的整数。 */
export const totalUnitsSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d{1,7}$/, '总份数请填 1 到 100 万的整数。'))
  .transform((input) => Number(input))
  .pipe(z.number().int().min(1, '总份数至少是 1。').max(1_000_000, '总份数不能超过 100 万。'))
