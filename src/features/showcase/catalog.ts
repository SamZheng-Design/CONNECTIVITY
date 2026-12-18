/**
 * 陈列页的目录：分成哪几个分区，每个分区陈列哪些文件。
 *
 * 负责：分区的编号、名称、说明，以及它对应的源文件。
 * 不负责：每个分区里摆什么样品（见 components/ 下各分区的文件）。
 *
 * src/design 下的每个文件都必须出现在这里的某一个分区里，由自动测试核对。
 * 所以新增一个通用组件而不把它摆上陈列页，自检不会通过。
 */

/** 分区的编号，也是页内跳转用的锚点。 */
export type ShowcaseSectionId =
  | 'foundation'
  | 'buttons'
  | 'status'
  | 'figures'
  | 'forms'
  | 'data'
  | 'feedback'
  | 'navigation'
  | 'structure'
  | 'debug'

export type CatalogSection = {
  id: ShowcaseSectionId
  title: string
  /** 这一组组件用在什么地方、有什么约定。 */
  summary: string
  /** 这个分区陈列的源文件。 */
  files: string[]
}

export const CATALOG: CatalogSection[] = [
  {
    id: 'foundation',
    title: '颜色与字体',
    summary: '全站只有这十种黑白灰和两种字体。它们按用途命名，换肤时只改一个文件。',
    files: ['src/design/tokens.css', 'src/design/app.css']
  },
  {
    id: 'buttons',
    title: '按钮',
    summary: '三种轻重、两种尺寸。一屏最多一个主要按钮。',
    files: ['src/design/ui/Button.tsx']
  },
  {
    id: 'status',
    title: '标签与状态',
    summary:
      '状态靠形状区分，不靠颜色。模拟的环节一律用斜纹的“示意”标出；演示示例一律在名字前面加 Demo。两个标记不混用。',
    files: [
      'src/design/ui/Mark.tsx',
      'src/design/ui/StatusTag.tsx',
      'src/design/ui/Tag.tsx',
      'src/design/ui/Simulated.tsx',
      'src/design/ui/Demo.tsx'
    ]
  },
  {
    id: 'figures',
    title: '金额与数字',
    summary: '金额以“分”为单位的整数传入，统一由金额组件显示。时间一律显示北京时间。进度同时给出条和数字。',
    files: [
      'src/design/ui/Money.tsx',
      'src/design/format/money.ts',
      'src/design/format/datetime.ts',
      'src/design/ui/Stat.tsx',
      'src/design/ui/ProgressBar.tsx'
    ]
  },
  {
    id: 'forms',
    title: '表单',
    summary:
      '每一项都有名称；说明和出错提示与控件关联，读屏软件能连着读出来。出错靠加重的边框和划线方块表示。',
    files: [
      'src/design/ui/Field.tsx',
      'src/design/ui/TextInput.tsx',
      'src/design/ui/Textarea.tsx',
      'src/design/ui/Select.tsx',
      'src/design/ui/Choice.tsx'
    ]
  },
  {
    id: 'data',
    title: '表格与列表',
    summary: '数字和金额靠右、等宽。表格太宽时在自己内部横向滚动，不撑破页面。',
    files: ['src/design/ui/Table.tsx', 'src/design/ui/DescriptionList.tsx', 'src/design/ui/Card.tsx']
  },
  {
    id: 'feedback',
    title: '提示、空状态与加载',
    summary: '不留空白区域：没有内容时说明原因和下一步；等待时说明正在做什么。',
    files: ['src/design/ui/Notice.tsx', 'src/design/ui/EmptyState.tsx', 'src/design/ui/Loading.tsx']
  },
  {
    id: 'navigation',
    title: '页签与面包屑',
    summary: '页签的每一项都是真实的网址，刷新和分享链接后仍停在同一项。',
    files: ['src/design/ui/Tabs.tsx', 'src/design/ui/Breadcrumbs.tsx']
  },
  {
    id: 'structure',
    title: '页面骨架',
    summary: '你正在看的这一页就是用它们搭的：页头、版心、页面标题、分区、页脚。',
    files: [
      'src/layouts/SiteShell.tsx',
      'src/layouts/SiteHeader.tsx',
      'src/layouts/SiteFooter.tsx',
      'src/layouts/IdentityMenu.tsx',
      'src/layouts/islands/menu.ts',
      'src/layouts/navigation.ts',
      'src/layouts/Document.tsx',
      'src/layouts/ErrorPage.tsx',
      'src/design/ui/Page.tsx',
      'src/design/ui/shared.ts'
    ]
  },
  {
    id: 'debug',
    title: '调试开关',
    summary: '在任何页面的网址后面加 ?debug=1，就能看到每个功能块的名字，据此定位到文件。',
    files: ['src/layouts/islands/debug.ts', 'src/design/debug.css']
  }
]

/** 一个颜色变量，以及陈列它用的色块。 */
export type ColorToken = {
  /** 变量名，与 src/design/tokens.css 里的写法一致。 */
  variable: string
  /** 色块用的背景 class。 */
  swatch: string
  /** 中文名。 */
  name: string
  /** 用在哪里。 */
  usage: string
  group: 'paper' | 'ink' | 'line'
}

/** 颜色分组的名称，按陈列顺序。 */
export const COLOR_GROUPS: { id: ColorToken['group']; name: string }[] = [
  { id: 'paper', name: '纸面：从底到上三层' },
  { id: 'ink', name: '墨色：从重到轻四级' },
  { id: 'line', name: '线条两级，以及墨色之上的反白' }
]

/**
 * 全部颜色变量。src/design/tokens.css 里的每个颜色变量都必须列在这里，由自动测试核对。
 * 颜色的具体数值不写在这里：页面打开后由交互块 islands/token-values.ts 从实际生效的样式里读出来。
 */
export const COLOR_TOKENS: ColorToken[] = [
  { variable: '--color-canvas', swatch: 'bg-canvas', name: '页面底色', usage: '整页的底', group: 'paper' },
  {
    variable: '--color-surface',
    swatch: 'bg-surface',
    name: '面板',
    usage: '卡片、表单、提示条',
    group: 'paper'
  },
  {
    variable: '--color-sunken',
    swatch: 'bg-sunken',
    name: '凹陷区',
    usage: '禁用的控件、进度条的槽',
    group: 'paper'
  },
  {
    variable: '--color-ink',
    swatch: 'bg-ink',
    name: '墨色',
    usage: '正文、标题、实心填充、重的分区线',
    group: 'ink'
  },
  { variable: '--color-ink-soft', swatch: 'bg-ink-soft', name: '次要墨色', usage: '次要文字', group: 'ink' },
  {
    variable: '--color-ink-mute',
    swatch: 'bg-ink-mute',
    name: '说明墨色',
    usage: '说明文字、表头',
    group: 'ink'
  },
  {
    variable: '--color-ink-faint',
    swatch: 'bg-ink-faint',
    name: '最浅墨色',
    usage: '占位文字、禁用、尚未开放',
    group: 'ink'
  },
  {
    variable: '--color-line',
    swatch: 'bg-line',
    name: '分隔线',
    usage: '行与行之间、卡片边框',
    group: 'line'
  },
  {
    variable: '--color-line-strong',
    swatch: 'bg-line-strong',
    name: '强调边框',
    usage: '输入框、标签、斜纹',
    group: 'line'
  },
  {
    variable: '--color-inverse',
    swatch: 'bg-inverse',
    name: '反白',
    usage: '实心墨色之上的文字',
    group: 'line'
  }
]
