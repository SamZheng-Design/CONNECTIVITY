/**
 * 陈列页 · 页面骨架。
 *
 * 页头和页脚不在这里再摆一份：这一页本身就套在整页骨架里，页面最上面和最下面就是它们。
 * 这里说明骨架由哪几部分组成，并列出平台导航的每个入口现在是否开放。
 */
import { DescriptionList } from '../../../design/ui/DescriptionList'
import { StatusTag } from '../../../design/ui/StatusTag'
import { IdentityMenu } from '../../../layouts/IdentityMenu'
import type { Viewer } from '../../../platform/viewer'
import type { NavigationStatus, ShowcaseSectionView } from '../service'
import { SectionFrame } from './SectionFrame'
import { Specimen } from './Specimen'

type StructureSectionProps = {
  section: ShowcaseSectionView
  navigation: NavigationStatus[]
  /** 身份菜单样品用的访问者。 */
  sampleViewer: Viewer
}

const PARTS: { label: string; value: string }[] = [
  {
    label: '页头',
    value:
      '标志、主导航、账户入口。所有平台页面一致；手机宽度下导航单独一行，可以左右滑动。没登录时右侧是“登录”，登录后是身份菜单。'
  },
  { label: '版心', value: '内容的最大宽度和左右留白。页头、正文、页脚用同一个版心，左右边缘对齐。' },
  { label: '页面标题', value: '全页唯一的大标题，加一段导语。右侧可以放几个关键数字或主要按钮。' },
  { label: '分区', value: '上方一条墨色分区线；桌面宽度下左边是 220 像素的标题列，右边是内容列。' },
  { label: '页脚', value: '平台名称、开发期入口、“演示版本”的固定说明、构建编号。' },
  {
    label: '错误页',
    value: '所有以页面形式返回的错误共用一个版式，带请求编号。打开一个不存在的网址就能看到。'
  }
]

export function StructureSection(props: StructureSectionProps) {
  return (
    <SectionFrame section={props.section} data-block="showcase/StructureSection">
      <Specimen name="组成部分" note="这一页从上到下依次就是这几部分。">
        <DescriptionList items={PARTS} />
      </Specimen>

      <Specimen
        name="登录之后的身份菜单"
        note="页头右侧。上面是当前身份；展开后可以切换到自己能代表的其他身份、去账户页、退出登录。这里是展开后的样子，样品不能点。"
      >
        <div class="max-w-xs" data-identity-menu-sample inert>
          <IdentityMenu viewer={props.sampleViewer} location="/showcase" preview />
        </div>
      </Specimen>

      <Specimen
        name="平台导航的入口"
        note="还没建成的入口在页头里显示为“尚未开放”，不是链接。对应的积木完成后才打开。"
      >
        <ul class="border-t border-line text-sm" data-navigation-status>
          {props.navigation.map((entry) => (
            <li class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 border-b border-line py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-center">
              <span class="text-ink">{entry.label}</span>
              <span class="order-3 break-all font-mono text-xs text-ink-mute sm:order-none">
                {entry.href}
              </span>
              <span class="order-4 font-mono text-xs text-ink-mute sm:order-none">{entry.brick}</span>
              <span class="order-2 justify-self-end sm:order-none">
                {entry.available ? (
                  <StatusTag shape="solid">已开放</StatusTag>
                ) : (
                  <StatusTag shape="faint">尚未开放</StatusTag>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Specimen>
    </SectionFrame>
  )
}
