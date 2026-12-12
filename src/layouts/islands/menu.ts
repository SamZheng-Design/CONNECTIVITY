/**
 * 页头菜单的交互块。只在登录之后加载（见 ../SiteShell.tsx）。
 *
 * 菜单本身用浏览器自带的 <details>，不靠脚本也能展开和收起。
 * 这里只补两件它自己不会做的事：点菜单外面时收起；按 Esc 时收起，并把焦点还给菜单的开关。
 *
 * 负责：带 data-menu 标记的 <details>。
 * 不负责：菜单里有什么（见 ../IdentityMenu.tsx）。
 */

// 本文件没有引用其他文件。这一行把它声明为模块。
export {}

const MENU_SELECTOR = 'details[data-menu]'

/** 收起所有展开的菜单，除了指定的那一个。 */
function closeMenus(except: Element | null): void {
  for (const menu of document.querySelectorAll<HTMLDetailsElement>(`${MENU_SELECTOR}[open]`)) {
    if (menu !== except) {
      menu.open = false
    }
  }
}

document.addEventListener('click', (event) => {
  const target = event.target
  closeMenus(target instanceof Element ? target.closest(MENU_SELECTOR) : null)
})

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') {
    return
  }
  const open = document.querySelector<HTMLDetailsElement>(`${MENU_SELECTOR}[open]`)
  if (open !== null) {
    open.open = false
    open.querySelector<HTMLElement>('summary')?.focus()
  }
})
