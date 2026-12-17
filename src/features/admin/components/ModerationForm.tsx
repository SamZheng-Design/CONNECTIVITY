/**
 * 下架 / 放回的那张小表单。上架审核和内容管理两个栏目共用。
 *
 * **理由是必填的，所以它和按钮长在一起，不是一个可选的附加项。**
 * 一个没有理由的下架，对发起方和发帖人来说，和平台耍脾气没有区别：
 * 他看得到东西没了，却不知道为什么，连该改什么都不知道。
 *
 * 放回去同样要写：看不出是手误还是改主意的话，下一个运营就不敢动它。
 */
import { Button } from '../../../design/ui/Button'
import { Textarea } from '../../../design/ui/Textarea'

type ModerationFormProps = {
  /** 提交到哪里。 */
  action: string
  /** 现在是在架上（要显示「下架」），还是已经拿下来了（要显示「放回去」）。 */
  removed: boolean
  /** 同一页上有很多张这样的表单，字段的 id 不能撞。 */
  id: string
}

export function ModerationForm(props: ModerationFormProps) {
  const removing = !props.removed
  return (
    <form
      method="post"
      action={props.action}
      class="mt-3 border-t border-line pt-3"
      data-moderation-form={removing ? 'remove' : 'restore'}
    >
      <input type="hidden" name="action" value={removing ? 'remove' : 'restore'} />
      <Textarea
        name="reason"
        id={`reason-${props.id}`}
        label={removing ? '为什么要拿下来' : '为什么要放回去'}
        rows={2}
        required
        maxlength={500}
        hint={
          removing
            ? '当事人看得到这句话。写清楚是哪一条不合适，他才知道该改什么。'
            : '写清楚是拿错了，还是对方已经改好了。'
        }
      />
      <div class="mt-2.5">
        <Button type="submit" size="sm" variant={removing ? 'secondary' : 'primary'}>
          {removing ? '从展示里拿下来' : '放回去'}
        </Button>
      </div>
    </form>
  )
}
