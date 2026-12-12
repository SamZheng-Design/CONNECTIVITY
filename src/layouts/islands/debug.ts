/**
 * 调试开关。每个页面都会加载这个交互块（由 ../Document.tsx 引入）。
 *
 * 用法：在任何页面的网址后面加 ?debug=1。页面上每个功能块会出现虚线外框，
 * 左上角有一个写着它名字的小标签，例如 blueprint/ModuleTile。点标签可以复制名字。
 * 把名字发给开发者，就能直接定位到文件：斜杠前面是功能目录，后面是组件名。
 *
 * 开关在当前标签页里会一直开着，点到别的页面也保持；网址后面加 ?debug=0，或点左下角的“关闭”，才会关掉。
 *
 * 负责：读网址和本标签页的记忆，决定开不开；摆放和更新小标签。
 * 不负责：标签长什么样（见 src/design/debug.css）；功能块的名字（各组件自己写在 data-block 属性里）。
 */

// 本文件没有引用其他文件。这一行把它声明为模块。
export {}

const PARAMETER = 'debug'
const STORAGE_KEY = 'deepconnect:debug'
/** 小标签的高度。两个功能块的左上角重合时，后一个标签向下错开这么多。 */
const LABEL_HEIGHT = 16
/** 左上角相距不到这么多像素，算作重合。 */
const SAME_CORNER_PIXELS = 8
const COPIED_MILLISECONDS = 1200

type Labeled = {
  block: HTMLElement
  label: HTMLButtonElement
}

/** 读本标签页的记忆。浏览器禁用了存储时当作没开。 */
function readRemembered(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

/** 写本标签页的记忆。写不进去时不报错：开关仍对当前页面生效，只是不会带到下一页。 */
function remember(enabled: boolean): void {
  try {
    if (enabled) {
      window.sessionStorage.setItem(STORAGE_KEY, 'on')
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // 见上方说明。
  }
}

/** 网址里写了 debug=1 或 debug=0 就照办并记住；没写就沿用记忆。 */
function resolveEnabled(): boolean {
  const requested = new URLSearchParams(window.location.search).get(PARAMETER)
  if (requested === '1') {
    remember(true)
    return true
  }
  if (requested === '0') {
    remember(false)
    return false
  }
  return readRemembered()
}

/** 当前网址换一个 debug 参数之后的样子，其余部分不变。 */
function urlWithDebug(value: '0' | '1'): string {
  const url = new URL(window.location.href)
  url.searchParams.set(PARAMETER, value)
  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * 把每个标签挂在它那个功能块外框的左上角：标签的下沿贴着外框的上沿，这样不会挡住块里的第一行字。
 * 功能块贴着页面顶部、上面没有位置时，标签退到框内。看不见的功能块，标签也收起来。
 */
function place(labeled: Labeled[]): void {
  const pageWidth = document.documentElement.clientWidth
  const stackedAt = new Map<string, number>()
  for (const { block, label } of labeled) {
    const box = block.getBoundingClientRect()
    if (box.width === 0 && box.height === 0) {
      label.hidden = true
      continue
    }
    label.hidden = false
    // 标签不能伸出页面右边，否则会给页面带出横向滚动条。
    const left = Math.max(0, Math.min(box.left + window.scrollX, pageWidth - label.offsetWidth))
    const top = Math.max(0, box.top + window.scrollY - LABEL_HEIGHT)
    const corner = `${Math.round(left / SAME_CORNER_PIXELS)}:${Math.round(top / SAME_CORNER_PIXELS)}`
    const stacked = stackedAt.get(corner) ?? 0
    stackedAt.set(corner, stacked + 1)
    label.style.left = `${left}px`
    label.style.top = `${top + stacked * LABEL_HEIGHT}px`
  }
}

/** 把功能块的名字复制到剪贴板，并让标签短暂变样表示已复制。浏览器不允许复制时什么也不做，名字仍然看得见。 */
function copyName(label: HTMLButtonElement, name: string): void {
  if (!('clipboard' in navigator)) {
    return
  }
  navigator.clipboard.writeText(name).then(
    () => {
      label.dataset.copied = 'true'
      label.textContent = `${name} 已复制`
      window.setTimeout(() => {
        delete label.dataset.copied
        label.textContent = name
      }, COPIED_MILLISECONDS)
    },
    () => undefined
  )
}

function createLabel(name: string): HTMLButtonElement {
  const label = document.createElement('button')
  label.type = 'button'
  label.className = 'debug-label'
  label.textContent = name
  label.title = `点一下复制：${name}`
  label.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    copyName(label, name)
  })
  return label
}

function createBar(blockCount: number): HTMLElement {
  const bar = document.createElement('div')
  bar.className = 'debug-bar'
  bar.setAttribute('role', 'status')
  bar.dataset.debugBar = ''

  const text = document.createElement('span')
  text.textContent = `调试开关已打开：虚线框是功能块，共 ${blockCount} 个；左上角是它的名字，点一下可复制。`

  const close = document.createElement('a')
  close.href = urlWithDebug('0')
  close.textContent = '关闭'
  close.dataset.debugClose = ''

  bar.append(text, close)
  return bar
}

function start(): void {
  const blocks = Array.from(document.querySelectorAll<HTMLElement>('[data-block]'))
  const layer = document.createElement('div')
  layer.className = 'debug-layer'
  layer.dataset.debugLayer = ''

  const labeled: Labeled[] = blocks.map((block) => {
    const label = createLabel(block.dataset.block ?? '')
    layer.append(label)
    return { block, label }
  })

  document.documentElement.dataset.debug = 'on'
  document.body.append(layer, createBar(blocks.length))
  place(labeled)

  // 页面的排版变了（窗口缩放、字体加载完、某一块展开或收起），标签要跟着挪。
  const replace = (): void => {
    window.requestAnimationFrame(() => place(labeled))
  }
  window.addEventListener('resize', replace)
  window.addEventListener('load', replace)
  document.addEventListener('click', replace)
  new ResizeObserver(replace).observe(document.body)
}

if (resolveEnabled()) {
  start()
}
