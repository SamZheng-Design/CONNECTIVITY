/**
 * 模块边界的检查器。对应 docs/PRE-SETTING.md 第 8.4 节的七条依赖规则。
 *
 * 做法是静态扫描源码里的引用语句，不运行代码。
 * 规则 4 和规则 7 是按写法做的近似判断：
 *   规则 4 认 ".prepare(" 这个写法；规则 7 认 "fetch(" 这个写法。
 *
 * 一个功能的数据库访问或业务流程太长时，可以按主题拆成多个文件，
 * 命名为 <主题>.repo.ts、<主题>.service.ts。它们与 repo.ts、service.ts 受同样的约束。
 */
import type { SourceFile } from './source-files'

/** 一处违规。 */
export type Violation = {
  /** 违反的是第几条规则。 */
  rule: number
  /** 违规的文件。 */
  file: string
  /** 具体是什么问题。 */
  detail: string
}

type ImportStatement = {
  /** 引用语句里写的路径。 */
  specifier: string
  /** 是否只引用类型。 */
  typeOnly: boolean
}

/** 通用层各自允许引用的层。功能层和入口另行判断。 */
const ALLOWED_LAYERS: Record<string, string[]> = {
  domain: ['domain'],
  platform: ['platform', 'domain'],
  providers: ['providers', 'platform', 'domain'],
  design: ['design', 'domain'],
  layouts: ['layouts', 'design', 'platform', 'domain']
}

const IMPORT_PATTERN = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g

/** 找出一个文件里的全部引用语句。 */
export function parseImports(content: string): ImportStatement[] {
  const statements: ImportStatement[] = []
  for (const match of content.matchAll(IMPORT_PATTERN)) {
    const specifier = match[2]
    if (specifier !== undefined) {
      statements.push({ specifier, typeOnly: match[1] !== undefined })
    }
  }
  return statements
}

/** 把相对引用换算成相对仓库根目录的路径（不带扩展名）。不是相对引用时返回 null。 */
function resolveImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) {
    return null
  }
  const segments = fromFile.split('/').slice(0, -1)
  for (const part of specifier.split('/')) {
    if (part === '.' || part === '') {
      continue
    }
    if (part === '..') {
      segments.pop()
    } else {
      segments.push(part)
    }
  }
  return segments.join('/').replace(/\.(ts|tsx)$/, '')
}

/** 一个路径属于哪一层。src/index.tsx 是入口层。 */
function layerOf(path: string): string {
  const parts = path.split('/')
  if (parts[0] !== 'src') {
    return 'outside'
  }
  if (parts.length === 2) {
    return 'entry'
  }
  return parts[1] ?? 'outside'
}

/** 一个路径属于哪个功能。不在功能层时返回 null。 */
function featureOf(path: string): string | null {
  const parts = path.split('/')
  return parts[0] === 'src' && parts[1] === 'features' ? (parts[2] ?? null) : null
}

/** 路径里是否含有某一级目录。 */
function isInside(path: string, directoryName: string): boolean {
  return path.split('/').slice(0, -1).includes(directoryName)
}

function fileName(path: string): string {
  return path.split('/').pop() ?? ''
}

/**
 * 一个文件是不是某一类：repo 或 service。
 * 认两种写法：repo.ts，以及按主题拆开的 <主题>.repo.ts。扩展名可有可无（引用语句里不带扩展名）。
 */
function isKind(path: string, kind: 'repo' | 'service'): boolean {
  const name = fileName(path).replace(/\.(ts|tsx)$/, '')
  return name === kind || name.endsWith(`.${kind}`)
}

/**
 * 检查一组源码文件是否违反依赖规则。
 * @param files 待检查的文件，路径相对仓库根目录
 * @returns 全部违规；没有违规时返回空数组
 */
export function checkDependencyRules(files: SourceFile[]): Violation[] {
  const violations: Violation[] = []

  for (const file of files) {
    const layer = layerOf(file.path)
    const feature = featureOf(file.path)
    const allowedLayers = ALLOWED_LAYERS[layer]

    for (const statement of parseImports(file.content)) {
      const target = resolveImport(file.path, statement.specifier)
      if (target === null) {
        continue
      }
      const targetLayer = layerOf(target)
      const targetFeature = featureOf(target)

      // 规则 1、2：通用层只能引用允许的层。
      if (allowedLayers !== undefined && !allowedLayers.includes(targetLayer)) {
        violations.push({
          rule: layer === 'domain' ? 1 : 2,
          file: file.path,
          detail: `${layer} 层不能引用 ${targetLayer} 层（${statement.specifier}）`
        })
      }

      // 规则 3：跨功能只能引用对方的出口 index.ts。
      if (targetFeature !== null && targetFeature !== feature) {
        const entryPoint = `src/features/${targetFeature}`
        if (target !== entryPoint && target !== `${entryPoint}/index`) {
          violations.push({
            rule: 3,
            file: file.path,
            detail: `只能通过 ${entryPoint}/index.ts 引用 ${targetFeature} 功能（${statement.specifier}）`
          })
        }
      }

      // 规则 5：页面和组件不直接访问数据库。
      if (isInside(file.path, 'pages') || isInside(file.path, 'components')) {
        if (isKind(target, 'repo')) {
          violations.push({
            rule: 5,
            file: file.path,
            detail: `页面和组件不能引用 repo（${statement.specifier}）`
          })
        }
        if (isKind(target, 'service') && !statement.typeOnly) {
          violations.push({
            rule: 5,
            file: file.path,
            detail: `页面和组件只能引用 service 的类型，数据由 routes 传入（${statement.specifier}）`
          })
        }
      }

      // 规则 6：交互块只能引用规则引擎、设计层，以及本功能的 components 和 schema。
      if (isInside(file.path, 'islands')) {
        const ownFeature = targetFeature !== null && targetFeature === feature
        const allowed =
          targetLayer === 'domain' ||
          targetLayer === 'design' ||
          (ownFeature &&
            (isInside(target, 'components') || isInside(target, 'islands') || fileName(target) === 'schema'))
        if (!allowed) {
          violations.push({
            rule: 6,
            file: file.path,
            detail: `交互块只能引用 domain、design 和本功能的 components、schema（${statement.specifier}）`
          })
        }
      }
    }

    // 规则 4：SQL 只出现在 repo.ts 里。
    if (file.content.includes('.prepare(') && !isKind(file.path, 'repo')) {
      violations.push({ rule: 4, file: file.path, detail: 'SQL 只能写在 repo.ts 或 <主题>.repo.ts 里' })
    }

    // 规则 7：外部服务只能通过 providers 调用。
    if (/(^|[^.\w])fetch\(/.test(file.content) && layer !== 'providers') {
      violations.push({ rule: 7, file: file.path, detail: '对外的网络请求只能写在 src/providers 里' })
    }
  }

  return violations
}
