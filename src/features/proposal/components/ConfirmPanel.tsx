/**
 * 双确认：对当前这一版方案，分别确认「认可事」和「认可利」。
 *
 * 为什么拆成两条，而不是一个「同意」按钮：
 *
 *   这两件事会分开出问题。有人觉得生意能做、但自己这份不合理；
 *   也有人觉得自己这份划算、但整个盘子不靠谱。
 *   合成一个按钮就看不出是哪一种，发起方也就不知道该改模型还是改条款。
 *
 * 不同意的人**不在这里表态**。这一页只记「认了」这个事实，
 * 有异议去讨论区说，改方案只能由发起方出新版本（R13）。
 * 这不是不让人反对，而是把「反对」和「改数」分开：
 * 一份方案同时有好几个版本在跑，谁也说不清签的是哪一版。
 */
import { Button } from '../../../design/ui/Button'
import { Mark } from '../../../design/ui/Mark'
import { TextInput } from '../../../design/ui/TextInput'
import { CONFIRMATION_HINTS, CONFIRMATION_KINDS, CONFIRMATION_LABELS } from '../kinds'
import type { ConfirmationKindValue } from '../kinds'

type ConfirmPanelProps = {
  versionId: string
  action: string
  /** 访问者还差哪几件事没认。空数组表示两件都认了。 */
  pending: ConfirmationKindValue[]
  /** 访问者是不是这个项目里的人。不是的话看得到进度，但没有确认入口。 */
  canConfirm: boolean
  errors?: Record<string, string>
}

export function ConfirmPanel(props: ConfirmPanelProps) {
  if (!props.canConfirm) {
    return (
      <p class="text-xs leading-relaxed text-ink-mute" data-confirm-panel="outsider">
        你不是这个项目的成员，所以没有要确认的事。
      </p>
    )
  }

  if (props.pending.length === 0) {
    return (
      <div class="flex items-start gap-2" data-confirm-panel="done">
        <span class="mt-0.5">
          <Mark shape="solid" />
        </span>
        <p class="text-xs leading-relaxed text-ink-soft">
          <span class="text-ink">这一版你两件都认了。</span>
          接下来等其他人。发起方如果出了新版本，到时候要重新认一次—— 确认绑定版本号，不会跟着方案走（R5）。
        </p>
      </div>
    )
  }

  const errors = props.errors ?? {}
  return (
    <div class="space-y-5" data-confirm-panel="pending">
      {CONFIRMATION_KINDS.filter((kind) => props.pending.includes(kind)).map((kind) => (
        <form method="post" action={props.action} class="space-y-2" data-confirm-form={kind}>
          <input type="hidden" name="versionId" value={props.versionId} />
          <input type="hidden" name="kind" value={kind} />
          <div>
            <p class="text-sm font-medium text-ink">{CONFIRMATION_LABELS[kind]}</p>
            <p class="mt-1 text-xs leading-relaxed text-ink-mute">{CONFIRMATION_HINTS[kind]}</p>
          </div>
          <TextInput
            name="note"
            id={`confirm-note-${kind}`}
            label="想说一句的话"
            placeholder="可以不写"
            maxlength={200}
            error={errors[`confirm-note-${kind}`]}
          />
          <Button type="submit" size="sm" variant="primary">
            {CONFIRMATION_LABELS[kind]}
          </Button>
        </form>
      ))}
      <p class="border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
        确认是一个事实，记下就撤不回。有异议别在这里点头——去讨论区说，
        让发起方改完出新的一版，你在新版本上重新决定。
      </p>
    </div>
  )
}
