/**
 * 通知的业务流程：把「有事等你做」送到人面前。
 *
 * 负责：读一个账户的消息、标记已读、生成**供别的功能放进自己那一批**的写入语句。
 * 不负责：SQL（见 repo.ts）；什么时候算有事（那是各功能自己的判断）。
 *
 * **这一块最该说清楚的：通知不是项目动态的副本。**
 *
 * `project_events`（B04 就有）是项目的流水账：谁做了什么，项目里的人都看得到。
 * 通知是另一回事——它冲着**某一个账户**来，而且**带着一件待办**。
 *
 * 要是把每条项目动态都变成通知，消息页立刻成为噪音：一个项目一天几十条，
 * 人就不看了；等到真有一条「你那份合约等你签」，它淹在里面，照样错过。
 * 所以这一块定死一条规矩：
 *
 *   **只有需要你亲自做的事，才给你发通知。**
 *
 * 「这一期的钱不够付」「有人对分账提了异议」算在里面（period.attention，DR-051）：
 * 它要的那件事是「去商量」——不商量，这一期就一直付不出去。
 *
 * 别人做了什么、项目走到哪一步，去项目页看动态，不往消息里塞。
 *
 * 另外两条：
 *
 *   **办完就不再催。** 签了约还在提醒你签约，是最让人不信任一个系统的那种细节。
 *   各功能在真的做完之后调一次 doneStatements。
 *
 *   **同一件事只通知一次。** 唯一索引挡着，重复发只会更新那一条。
 */
import { newId } from '../../platform/crypto'
import {
  countUnread,
  insertNoticeStatement,
  listAccountsOf,
  listNotices,
  markAllReadStatement,
  markDoneForProjectStatement,
  markDoneStatement
} from './repo'
import type { NoticeKindValue, NoticeRow } from './repo'

/** 消息页上的一条。 */
export type NoticeView = {
  id: string
  kind: NoticeKindValue
  /** 这件事落在哪个身份头上。一个人可能同时代表自己和两家企业。 */
  subjectName: string
  title: string
  href: string
  projectName: string | null
  createdAt: string
  read: boolean
  done: boolean
}

/** 消息页的全部内容。 */
export type InboxView = {
  notices: NoticeView[]
  /** 还要办、而且没读过的有几条。 */
  unreadCount: number
  /** 还要办的有几条（读过的也算）。 */
  todoCount: number
}

function toView(row: NoticeRow): NoticeView {
  return {
    id: row.id,
    kind: row.kind,
    subjectName: row.subject_name,
    title: row.title,
    href: row.href,
    projectName: row.project_name,
    createdAt: row.created_at,
    read: row.read_at !== null,
    done: row.done_at !== null
  }
}

/** 取一个账户的消息页。 */
export async function getInbox(database: D1Database, accountId: string): Promise<InboxView> {
  const rows = await listNotices(database, accountId)
  const notices = rows.map(toView)
  return {
    notices,
    unreadCount: notices.filter((item) => !item.read && !item.done).length,
    todoCount: notices.filter((item) => !item.done).length
  }
}

/** 页头上那个未读数。没登录时不查库。 */
export async function getUnreadCount(database: D1Database, accountId: string): Promise<number> {
  return await countUnread(database, accountId)
}

/** 全部标记成读过。读过不等于办完——事情还在待办里。 */
export function readAllStatements(
  database: D1Database,
  accountId: string,
  at: string
): D1PreparedStatement[] {
  return [markAllReadStatement(database, accountId, at)]
}

/** 要通知谁、通知什么。各功能填这个，剩下的交给下面两个函数。 */
export type NoticeRequest = {
  /** 这件事落在哪个主体头上。由它解析出该通知哪个账户。 */
  subjectId: string
  kind: NoticeKindValue
  title: string
  href: string
  projectId: string | null
}

/**
 * 生成「发通知」的语句，交给调用方放进它自己那一批。
 *
 * 为什么是「交出语句」而不是「自己写库」：发通知必须和那件事本身
 * **在同一批提交里**。分两批的话，合约生成成功、通知失败，
 * 当事人就永远等不到那条提醒，而系统里看着一切正常。
 * 这和 projectEventStatement 是同一个套路。
 *
 * 一个主体可能对应多个账户（企业有几个管理员），所以一条请求
 * 可能展开成几条语句。
 */
export async function noticeStatements(
  database: D1Database,
  requests: NoticeRequest[],
  at: string
): Promise<D1PreparedStatement[]> {
  if (requests.length === 0) {
    return []
  }
  const targets = await listAccountsOf(database, [...new Set(requests.map((item) => item.subjectId))])

  const statements: D1PreparedStatement[] = []
  for (const request of requests) {
    for (const target of targets.filter((item) => item.subject_id === request.subjectId)) {
      statements.push(
        insertNoticeStatement(database, {
          id: newId(),
          accountId: target.account_id,
          subjectId: request.subjectId,
          kind: request.kind,
          title: request.title,
          href: request.href,
          projectId: request.projectId,
          at
        })
      )
    }
  }
  return statements
}

/**
 * 生成「这件事办完了」的语句。同样交给调用方放进它自己那一批。
 *
 * 找不到对应的通知不算错：这件事可能压根没通知过——
 * 比如他自己主动去办的，根本没等提醒。
 */
export async function doneStatements(
  database: D1Database,
  done: { subjectId: string; kind: NoticeKindValue; projectId: string | null },
  at: string
): Promise<D1PreparedStatement[]> {
  const targets = await listAccountsOf(database, [done.subjectId])
  return targets.map((target) =>
    markDoneStatement(database, {
      accountId: target.account_id,
      kind: done.kind,
      projectId: done.projectId,
      at
    })
  )
}

/**
 * 生成「这个项目里这一类事，对所有人都办完了」的语句。
 * 一期分完或者退回重算之后，各方手里那条「这一期有情况」一起销掉。
 */
export function doneForProjectStatements(
  database: D1Database,
  done: { kind: NoticeKindValue; projectId: string },
  at: string
): D1PreparedStatement[] {
  return [markDoneForProjectStatement(database, { kind: done.kind, projectId: done.projectId, at })]
}
