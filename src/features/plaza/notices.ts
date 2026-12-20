/**
 * 广场每个动作成功与失败时给人看的话。
 *
 * 写法和别处一致：说清**发生了什么**、以及**下一步该怎么办**。
 */
import type { NoticeMessage } from '../../design/ui/Notice'

/** 成功之后跳转时带上的记号。 */
export const PLAZA_NOTICES = {
  posted: {
    tone: 'success',
    title: '帖子发出去了。',
    text: '它会出现在广场上。谈成了就回来把它关掉——关掉只是不再找人，帖子本身留着。'
  },
  closed: {
    tone: 'info',
    title: '这个帖子关掉了。',
    text: '它不再排在前面，但内容留着：别人可能是看了它才找上你的，那条线索不该断。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 失败时给人看的话。键和 service 返回的 status 一一对应。 */
export const PLAZA_FAILURES = {
  not_found: {
    tone: 'warning',
    title: '没找到这个帖子。',
    text: '它可能刚被改动过。回广场看看现在有哪些。'
  },
  not_allowed: {
    tone: 'warning',
    title: '这不是你发的帖子。',
    text: '只有发帖的人关得掉自己的帖子。'
  },
  bad_title: {
    tone: 'warning',
    title: '帖子没发出去：标题不对。',
    text: '标题要填一句话，最多 60 个字。详细的写在正文里。'
  },
  bad_body: {
    tone: 'warning',
    title: '帖子没发出去：正文太长了。',
    text: '正文最多 2000 字。'
  },
  bad_kind: {
    tone: 'warning',
    title: '帖子没发出去：没选是哪一类。',
    text: '从「有资源」「找资源」「动态」里选一类再发。'
  },
  role_not_public: {
    tone: 'warning',
    title: '这个角色关联不了。',
    text: '只能关联**公开项目**里的角色。仅邀请的项目连存在都不该让外人知道，你自己是成员也一样——一发帖它就泄露给整个广场了。'
  }
} as const satisfies Record<string, NoticeMessage>

/** 跳转回来时把记号还原成一条提示。认不出来就不显示。 */
export function resolvePlazaNotice(key: string | undefined): NoticeMessage | null {
  if (key === undefined) {
    return null
  }
  return key in PLAZA_NOTICES ? PLAZA_NOTICES[key as keyof typeof PLAZA_NOTICES] : null
}
