/**
 * 全站页脚。
 *
 * 负责：平台名称和一句话介绍；开发期间的内部入口；“这是演示版本、哪些环节是模拟的”的固定说明；构建编号。
 * 不负责：主导航（见 SiteHeader.tsx）。
 */
import { Container } from '../design/ui/Page'
import { BUILD_ID } from '../platform/build'
import { DEVELOPMENT_ENTRIES } from './navigation'

export function SiteFooter() {
  return (
    <footer class="border-t border-line" data-block="layouts/SiteFooter">
      <Container>
        <div class="grid gap-x-12 gap-y-8 py-10 md:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
          <div>
            <p class="text-sm font-medium tracking-tight">DeepConnect Connectivity</p>
            <p class="mt-2 max-w-xl text-xs leading-relaxed text-ink-mute">
              承载实体经济复杂协作的平台。企业和个人围绕项目协作：各自承担责任、贡献要素、取得收益；
              条件谈定后按标准合约签约，由项目账户按合约管钱和分钱。
            </p>
          </div>
          <nav aria-label="开发期入口">
            <p class="text-xs tracking-label text-ink-mute">开发期入口</p>
            <ul class="mt-3 space-y-2 text-sm">
              {DEVELOPMENT_ENTRIES.map((entry) => (
                <li>
                  <a
                    href={entry.href}
                    class="text-ink-soft underline-offset-4 hover:text-ink hover:underline"
                  >
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div class="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-line py-5 text-xs leading-relaxed text-ink-mute">
          <p class="max-w-3xl" data-demo-notice>
            演示版本。短信验证码、实名认证、电子签、支付与项目账户都是模拟的，没有真实资金流动；相关界面以“示意”标出。
          </p>
          <p class="font-mono">构建 {BUILD_ID}</p>
        </div>
      </Container>
    </footer>
  )
}
