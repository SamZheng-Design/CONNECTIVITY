/**
 * 生意库的入参结构。运营后台的模板管理用它核对填写的内容。
 *
 * 负责：名称、网址片段（slug）、一句话说明、参数和角色的各项是否合规，并整理成统一的写法。
 * 不负责：同一层里名称或 slug 是否已经被占用（那要查数据库，见 service.ts）。
 */
import { z } from 'zod'

/** 名称：1 到 40 个字，去掉首尾空白。 */
export const nameSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写名称。').max(40, '名称不要超过 40 个字。'))

/**
 * 网址片段：小写字母、数字和连字符，2 到 32 位，不能以连字符开头或结尾。
 * 它会出现在网址里，例如 /library/entertainment/tennis。
 */
export const slugSchema = z
  .string()
  .transform((input) => input.trim().toLowerCase())
  .pipe(
    z
      .string()
      .min(2, '网址片段至少 2 位。')
      .max(32, '网址片段不要超过 32 位。')
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, '网址片段只能用小写字母、数字和连字符，不能以连字符开头或结尾。')
  )

/** 一句话说明：1 到 120 个字。 */
export const summarySchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请写一句话说明。').max(120, '说明不要超过 120 个字。'))

/** 版本说明：可以不写，最多 200 个字。 */
export const noteSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(200, '说明不要超过 200 个字。'))

/** 条款：1 到 200 个字。贡献条款和收益条款都用它。 */
export const termSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写条款。').max(200, '条款不要超过 200 个字。'))

/**
 * 这个角色的钱按什么算：一句话，最多 120 个字。例如
 * “每月固定 129,600 元”“课时 × 课时单价 × 60%”“分成基数 × 比例，回本前 4.92%、回本后 1.45% 永续”。
 * 可以不写：真正的计算在 B06、B07 的引擎里，这里只是模板给的默认口径。
 */
export const basisSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(120, '算法说明不要超过 120 个字。'))

/** 单位：可以不写，最多 12 个字，例如“元 / 月”“人”“%”。 */
export const unitSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().max(12, '单位不要超过 12 个字。'))

/** 参数的值（金额之外的形式）：1 到 40 个字。 */
export const valueTextSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写数值。').max(40, '数值不要超过 40 个字。'))

/**
 * 金额：用户按“元”填，存进数据库的是整数“分”（核心规则 R7）。
 * 最多两位小数；不接受负数；上限一万亿元，挡住明显填错的位数。
 */
export const moneyYuanSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d+(?:\.\d{1,2})?$/, '金额请填数字，最多两位小数，单位是元。'))
  .transform((input) => Math.round(Number(input) * 100))
  .pipe(z.number().int().max(100_000_000_000_000, '金额太大了，请检查是不是多填了几位。'))

/** 顺序号：0 到 999 的整数。决定这一项在列表里排第几。 */
export const positionSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,3}$/, '顺序请填 0 到 999 的整数。'))
  .transform((input) => Number(input))

/**
 * 规模项的标识：小写字母开头，后面接小写字母和数字，2 到 24 位。例如 courts、shows。
 *
 * 参数靠它指明「跟着哪个规模项变」。名字是给人看的，标识是给参数认的，所以分开。
 * 这条规则与项目那一侧（src/features/model/schema.ts）和数据库的 CHECK
 * （migrations/0021_template_model.sql）是同一条：套用时标识原样抄进项目。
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

/** 规模项的名字：1 到 20 个字，例如「场地数」「场次」。 */
export const quantityLabelSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().min(1, '请填写这个规模项叫什么。').max(20, '名字不要超过 20 个字。'))

/** 规模项的基准值：0 到 999999 的整数。参数上的金额是在这个规模下填的。 */
export const quantityValueSchema = z
  .string()
  .transform((input) => input.replace(/[\s,]/g, ''))
  .pipe(z.string().regex(/^\d{1,6}$/, '请填 0 到 999999 的整数。'))
  .transform((input) => Number(input))

/** 第几期发生：0 到 999 的整数。不填表示每期都发生，由调用方处理空值。 */
export const periodSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,3}$/, '期数请填 0 到 999 的整数，不填表示每期都发生。'))
  .transform((input) => Number(input))

/** 比例：按百分比填，最多一位小数；存的是千分数。5% 存成 50。 */
export const percentSchema = z
  .string()
  .transform((input) => input.replace(/[\s,%]/g, ''))
  .pipe(z.string().regex(/^\d+(?:\.\d)?$/, '比例请填 0 到 100 之间的数字，最多一位小数。'))
  .transform((input) => Math.round(Number(input) * 10))
  .pipe(z.number().int().max(1000, '比例不能超过 100%。'))

/** 分剩余时的权重：0 到 9999 的整数。 */
export const weightSchema = z
  .string()
  .transform((input) => input.trim())
  .pipe(z.string().regex(/^\d{1,4}$/, '权重请填 0 到 9999 的整数。'))
  .transform((input) => Number(input))

// ---------------------------------------------------------------- 三类投资权益
//
// 下面四项模板和项目共用：模板定默认值，项目页·生意上照同样的规矩改。
// 取值范围和引擎接受的范围相同（src/domain/terms/capital.ts），存得进来的条款引擎一定算得了。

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
