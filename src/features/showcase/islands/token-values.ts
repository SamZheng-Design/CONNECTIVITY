/**
 * 陈列页的交互块：把每个颜色变量当前实际生效的数值填到色块旁边。
 *
 * 数值不写死在页面里，而是打开页面后从浏览器里读。这样陈列页显示的永远是真正在用的值，
 * 换肤时只改 src/design/tokens.css，这一页不用跟着改。
 *
 * 负责：读变量、填数值。
 * 不负责：有哪些变量、叫什么（服务端写在元素的 data-token-value 属性里，来源是 ../catalog.ts）。
 */

// 本文件没有引用其他文件。这一行把它声明为模块。
export {}

const rootStyle = window.getComputedStyle(document.documentElement)

for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-token-value]'))) {
  const variable = element.dataset.tokenValue ?? ''
  const value = rootStyle.getPropertyValue(variable).trim()
  // 读不到说明这个变量没有定义。照实写出来，不留空白。
  element.textContent = value === '' ? '未定义' : value
}
