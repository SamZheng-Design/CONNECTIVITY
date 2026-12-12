/**
 * 陈列页目录的测试。
 *
 * 这里把“通用组件必须摆上陈列页”做成硬性检查：
 * src/design 下新增一个文件、tokens.css 里新增一个颜色变量，而陈列页没有跟上，这里会失败。
 */
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG, COLOR_GROUPS, COLOR_TOKENS } from '../../../src/features/showcase/catalog'
import { listFiles } from '../../architecture/source-files'

const listedFiles = CATALOG.flatMap((section) => section.files)

describe('分区', () => {
  it('编号不重复，名称和说明都不为空', () => {
    const ids = CATALOG.map((section) => section.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const section of CATALOG) {
      expect(section.title.length, section.id).toBeGreaterThan(0)
      expect(section.summary.length, section.id).toBeGreaterThan(0)
      expect(section.files.length, section.id).toBeGreaterThan(0)
    }
  })

  it('每个分区登记的文件都真实存在，同一个文件只登记在一个分区', () => {
    expect(listedFiles.filter((file) => !existsSync(file))).toEqual([])
    expect(listedFiles.filter((file, index) => listedFiles.indexOf(file) !== index)).toEqual([])
  })
})

describe('陈列页覆盖了全部通用层', () => {
  it('src/design 下的每个文件都摆在某个分区里', () => {
    expect(listFiles('src/design').filter((file) => !listedFiles.includes(file))).toEqual([])
  })

  it('src/layouts 下的每个文件都摆在某个分区里（只做网址拼接的 assets.ts 除外）', () => {
    const expected = listFiles('src/layouts').filter((file) => file !== 'src/layouts/assets.ts')
    expect(expected.filter((file) => !listedFiles.includes(file))).toEqual([])
  })
})

describe('颜色变量', () => {
  const tokens = readFileSync('src/design/tokens.css', 'utf8')
  const defined = [...tokens.matchAll(/^\s*(--color-[a-z-]+):/gm)].map((match) => match[1] ?? '')

  it('tokens.css 里定义的每个颜色变量都列在陈列页上，陈列页也不多列', () => {
    expect(defined.length).toBeGreaterThan(0)
    expect(COLOR_TOKENS.map((token) => token.variable).sort()).toEqual([...defined].sort())
  })

  it('色块用的背景与变量名对应', () => {
    for (const token of COLOR_TOKENS) {
      expect(token.swatch, token.variable).toBe(`bg-${token.variable.replace('--color-', '')}`)
    }
  })

  it('每个颜色都归在一个存在的分组里，每个分组都有颜色', () => {
    const groupIds = COLOR_GROUPS.map((group) => group.id)
    expect(COLOR_TOKENS.filter((token) => !groupIds.includes(token.group))).toEqual([])
    for (const group of COLOR_GROUPS) {
      expect(
        COLOR_TOKENS.some((token) => token.group === group.id),
        group.id
      ).toBe(true)
    }
  })
})
