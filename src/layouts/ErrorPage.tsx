/**
 * 错误页。所有以页面形式返回的错误都用这一个版式。
 *
 * 负责：把错误代码、说明、下一步建议和请求编号展示出来。
 * 不负责：决定什么时候出错（见 src/platform/http.ts）。
 */
import { Document } from './Document'

type ErrorPageProps = {
  /** HTTP 状态码，作为大号数字显示。 */
  status: number
  /** 发生了什么。 */
  message: string
  /** 建议用户接下来怎么做。 */
  nextStep: string
  /** 请求编号，供排查问题。 */
  requestId: string
}

export function ErrorPage(props: ErrorPageProps) {
  return (
    <Document title={String(props.status)}>
      <main
        class="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16"
        data-block="layouts/ErrorPage"
      >
        <p class="font-mono text-sm text-ink-mute">{props.status}</p>
        <h1 class="mt-3 text-2xl font-medium tracking-tight">{props.message}</h1>
        <p class="mt-3 text-sm leading-relaxed text-ink-soft">{props.nextStep}</p>
        <p class="mt-8">
          <a
            href="/"
            class="inline-block border border-ink px-4 py-2 text-sm transition-colors hover:bg-ink hover:text-inverse"
          >
            回到首页
          </a>
        </p>
        <p class="mt-12 border-t border-line pt-4 font-mono text-xs text-ink-faint">
          请求编号 {props.requestId}
        </p>
      </main>
    </Document>
  )
}
