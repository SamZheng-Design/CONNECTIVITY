/**
 * “演示”的标注：这个项目、这个参与方、这条帖子是演示示例，不是真实在发生的交易。
 *
 * 和“示意”不是一回事（docs/PRE-SETTING.md 第 1.6 节），所以样子也不一样：
 *   示意  斜纹。说的是某个**环节**是模拟的：短信、实名、电子签、支付
 *   演示  等宽大写的 Demo。说的是整个**对象**是为了展示平台功能准备的
 *
 * 是不是演示由数据库说了算（migrations/0020_demo.sql），页面只管照着标，
 * 不在这里判断。放在名字前面，当作名字的前缀读。
 */
export function DemoTag() {
  return (
    <span
      class="inline-flex h-5 shrink-0 items-center border border-ink px-1.5 align-middle font-mono text-[10px] leading-none tracking-label whitespace-nowrap text-ink uppercase"
      title="演示示例：为展示平台功能准备的数据，不是真实在发生的交易。"
      data-demo="tag"
    >
      Demo
    </span>
  )
}
