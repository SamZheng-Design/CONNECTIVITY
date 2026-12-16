/**
 * 互评那一段：给同一个项目里共事过的人打分。
 *
 * 放在「各方」那一页，因为只有那里才看得清谁担了什么角色——
 * 评价的是「他出钱靠不靠谱」，不是「他这个人好不好」，所以必须贴着角色来评。
 *
 * 界面上刻意不做的三件事：
 *
 *   **不列自己。** 自评没有依据。
 *   **不列只关注的人。** 他没做过事，评什么。
 *   **不显示「平均分」或者别人给他打了几颗星。**
 *   看得到别人的评分，自己打分时就会被带着走（锚定），
 *   那样收上来的就不是独立判断。想看评价去他的公开名片。
 */
import { Button } from '../../../design/ui/Button'
import { Textarea } from '../../../design/ui/Textarea'
import { ROLE_CATEGORY_LABELS } from '../../../domain/reputation'
import type { RateableView } from '../service'

type RatingFormProps = {
  people: RateableView[]
  /** 提交地址。 */
  action: string
}

const STAR_VALUES = [1, 2, 3, 4, 5] as const

export function RatingForm(props: RatingFormProps) {
  return (
    <div class="space-y-4" data-rateable="true">
      {props.people.map((person) => (
        <form
          method="post"
          action={props.action}
          class="border border-line bg-surface px-5 py-4"
          data-rate-for={person.subjectId}
          key={`${person.subjectId}-${person.category}`}
        >
          <input type="hidden" name="ratedSubjectId" value={person.subjectId} />
          <input type="hidden" name="category" value={person.category} />

          <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <div class="min-w-0">
              <a
                href={`/u/${person.subjectId}`}
                class="text-sm font-medium text-ink underline-offset-4 hover:underline"
              >
                {person.name}
              </a>
              <p class="mt-1 text-xs text-ink-mute">
                {person.roleName} · {ROLE_CATEGORY_LABELS[person.category]}
              </p>
            </div>
            {person.myStars !== null && (
              <span class="text-xs text-ink-mute" data-rated-already={person.myStars}>
                你已经评过 {person.myStars} 星，再提交就是改这一条
              </span>
            )}
          </div>

          <fieldset class="mt-4">
            <legend class="text-xs text-ink-soft">他在这一项上做得怎么样</legend>
            <div class="mt-2 flex flex-wrap gap-4">
              {STAR_VALUES.map((value) => (
                <label class="flex cursor-pointer items-center gap-1.5 text-sm" key={value}>
                  <input
                    type="radio"
                    name="stars"
                    value={String(value)}
                    checked={person.myStars === value}
                    required
                    class="h-3.5 w-3.5 accent-ink"
                  />
                  <span class="font-mono text-xs text-ink">{value}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div class="mt-4">
            <Textarea
              name="note"
              label="想说的话"
              rows={2}
              value={person.myNote}
              placeholder="可以不写。写了会显示在他的公开名片上"
              hint="最多 300 字。评价删不掉——改主意了改星数，不是抹掉历史。"
            />
          </div>

          <div class="mt-3">
            <Button type="submit" size="sm">
              {person.myStars === null ? '提交评价' : '改这一条'}
            </Button>
          </div>
        </form>
      ))}
    </div>
  )
}
