/**
 * 通知的对外出口。其他功能只能从这里引用本功能。
 *
 * 这一块回答：**有什么事等着你做。**
 *
 * 注意它和项目动态（project_events）的分工：
 * 动态是项目的流水账，项目里的人都看得到；通知冲着某一个账户来，
 * 而且带着一件待办。把动态都变成通知，消息页立刻成为噪音，
 * 真正要紧的那条反而被淹掉。所以只有**需要你亲自做的事**才发通知。
 *
 * 别的功能这样用它（和 projectEventStatement 同一个套路）：
 *
 *   const notices = await noticeStatements(db, [...], at)
 *   await db.batch([...自己的写入, ...notices])
 *
 * 必须放进**同一批**提交：分两批的话，合约生成成功、通知失败，
 * 当事人就永远等不到那条提醒，而系统里看着一切正常。
 */
export { INBOX_PATHS, notificationRoutes } from './routes'
export {
  doneForProjectStatements,
  doneStatements,
  getInbox,
  getUnreadCount,
  noticeStatements,
  readAllStatements
} from './service'
export type { InboxView, NoticeRequest, NoticeView } from './service'
export type { NoticeKindValue } from './repo'
