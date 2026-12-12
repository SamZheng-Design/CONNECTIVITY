import { describe, expect, it } from 'vitest'
import { checkDependencyRules, parseImports } from './dependency-rules'
import { readSourceFiles } from './source-files'

/** 取出违规的规则编号，便于断言。 */
function rulesBroken(path: string, content: string): number[] {
  return checkDependencyRules([{ path, content }]).map((violation) => violation.rule)
}

describe('引用语句的识别', () => {
  it('能识别普通引用、类型引用、多行引用和转出', () => {
    const content = [
      "import { a } from './a'",
      "import type { B } from '../b'",
      'import {',
      '  c,',
      '  d',
      "} from './c'",
      "export { e } from './e'",
      "import 'side-effect'"
    ].join('\n')
    expect(parseImports(content)).toEqual([
      { specifier: './a', typeOnly: false },
      { specifier: '../b', typeOnly: true },
      { specifier: './c', typeOnly: false },
      { specifier: './e', typeOnly: false },
      { specifier: 'side-effect', typeOnly: false }
    ])
  })
})

describe('检查器能发现每一条规则的违规', () => {
  it('规则 1：domain 不能引用其他层', () => {
    expect(rulesBroken('src/domain/money/split.ts', "import { x } from '../../platform/errors'")).toEqual([1])
  })

  it('规则 2：platform 不能引用功能层和页面层', () => {
    expect(rulesBroken('src/platform/http.ts', "import { x } from '../features/system'")).toEqual([2])
    expect(rulesBroken('src/platform/http.ts', "import { x } from '../layouts/ErrorPage'")).toEqual([2])
  })

  it('规则 3：跨功能不能引用对方内部的文件', () => {
    expect(rulesBroken('src/features/me/service.ts', "import { x } from '../projects/repo'")).toEqual([3])
    expect(rulesBroken('src/index.tsx', "import { x } from './features/system/routes'")).toEqual([3])
  })

  it('规则 4：repo.ts 之外不能写 SQL', () => {
    expect(rulesBroken('src/features/me/service.ts', "db.prepare('SELECT 1')")).toEqual([4])
  })

  it('规则 5：页面不能引用 repo，也不能调用 service', () => {
    expect(rulesBroken('src/features/me/pages/MePage.tsx', "import { x } from '../repo'")).toEqual([5])
    expect(rulesBroken('src/features/me/pages/MePage.tsx', "import { x } from '../service'")).toEqual([5])
  })

  it('规则 6：交互块不能引用 service', () => {
    expect(rulesBroken('src/features/me/islands/board.ts', "import type { X } from '../service'")).toEqual([
      6
    ])
  })

  it('规则 7：providers 之外不能发起对外请求', () => {
    expect(rulesBroken('src/features/me/service.ts', "await fetch('https://example.com')")).toEqual([7])
  })
})

describe('检查器不误报合规的写法', () => {
  it('跨功能通过出口引用、页面引用 service 的类型、交互块引用本功能的 schema', () => {
    expect(rulesBroken('src/index.tsx', "import { x } from './features/system'")).toEqual([])
    expect(rulesBroken('src/features/me/pages/MePage.tsx', "import type { X } from '../service'")).toEqual([])
    expect(rulesBroken('src/features/me/islands/board.ts', "import { x } from '../schema'")).toEqual([])
    expect(rulesBroken('src/features/me/repo.ts', "db.prepare('SELECT 1')")).toEqual([])
    expect(rulesBroken('src/providers/sms/mock.ts', "await fetch('https://example.com')")).toEqual([])
  })
})

describe('真实代码', () => {
  it('src 下的全部文件都遵守七条依赖规则', () => {
    expect(checkDependencyRules(readSourceFiles('src'))).toEqual([])
  })
})
