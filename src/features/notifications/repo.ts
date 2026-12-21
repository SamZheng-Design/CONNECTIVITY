/**
 * 通知的数据库访问：notifications 一张表。
 *
 * 负责：读一个账户的通知、生成写入语句。
 * 不负责：什么时候该发通知（见 service.ts 和各功能的调用处）。
 *
 * **通知不是项目动态的副本。** project_events 是项目的流水账，
 * 项目里的人都看得到；通知是冲着某一个账户来的，而且带着一件待办。
 * 把每条动态都变成通知，消息页立刻成为噪音，真正要紧的那条反而被淹掉。
 */

/** 通知的种类。和建表时的 CHECK 是同一套词（迁移 0018、0023）。 */
export type NoticeKindValue =
  | 'contract.to_sign'
  | 'contribution.to_deliver'
  | 'payout.to_confirm'
  | 'proposal.to_confirm'
  | 'period.attention'

/** 一条通知。 */
export type NoticeRow = {
  id: string
  account_id: string
  subject_id: string
  subject_name: string
  kind: NoticeKindValue
  title: string
  href: string
  project_id: string | null
  project_name: string | null
  created_at: string
  read_at: string | null
  done_at: string | null
}

const NOTICE_COLUMNS = `n.id AS id, n.account_id AS account_id, n.subject_id AS subject_id,
              s.name AS subject_name, n.kind AS kind, n.title AS title, n.href AS href,
              n.project_id AS project_id, p.name AS project_name,
              n.created_at AS created_at, n.read_at AS read_at, n.done_at AS done_at`

const NOTICE_SOURCE = `notifications AS n
         JOIN subjects AS s ON s.id = n.subject_id
         LEFT JOIN projects AS p ON p.id = n.project_id`

/** 一个账户的全部通知。没办完的排在前面，新的在前。 */
export async function listNotices(database: D1Database, accountId: string): Promise<NoticeRow[]> {
  const result = await database
    .prepare(
      `SELECT ${NOTICE_COLUMNS}
         FROM ${NOTICE_SOURCE}
        WHERE n.account_id = ?
        ORDER BY CASE WHEN n.done_at IS NULL THEN 0 ELSE 1 END, n.created_at DESC`
    )
    .bind(accountId)
    .all<NoticeRow>()
  return result.results
}

/**
 * 还要人去办、而且没读过的有几条。页头那个小红点就是它。
 *
 * 办完的不算：签了约还在提醒你签约，是最让人不信任一个系统的那种细节。
 */
export async function countUnread(database: D1Database, accountId: string): Promise<number> {
  const result = await database
    .prepare(
      `SELECT COUNT(*) AS n FROM notifications
        WHERE account_id = ? AND read_at IS NULL AND done_at IS NULL`
    )
    .bind(accountId)
    .all<{ n: number }>()
  // COUNT 这条聚合查询恒有一行，不写兜底分支（DR-017）。
  return (result.results[0] as { n: number }).n
}

/** 发一条通知要填的东西。 */
export type NewNotice = {
  id: string
  accountId: string
  subjectId: string
  kind: NoticeKindValue
  title: string
  href: string
  projectId: string | null
  at: string
}

/**
 * 发一条通知。
 *
 * **同一件事只通知一次**：唯一索引挡着重复，再来一条就更新标题和链接。
 * 「你有一份合约待签」发三遍不会让人更想签，只会让人把消息页关掉。
 *
 * 重新发一条已经办完的事，会把 done_at 清掉——
 * 比如合约作废之后重新生成，那确实是一件新的待办。
 */
export function insertNoticeStatement(database: D1Database, input: NewNotice): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO notifications
         (id, account_id, subject_id, kind, title, href, project_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (account_id, kind, COALESCE(project_id, ''))
       DO UPDATE SET title = excluded.title, href = excluded.href,
                     created_at = excluded.created_at, read_at = NULL, done_at = NULL`
    )
    .bind(
      input.id,
      input.accountId,
      input.subjectId,
      input.kind,
      input.title,
      input.href,
      input.projectId,
      input.at
    )
}

/**
 * 把一件事标记成办完了。
 *
 * 由各功能在真的做完之后调用——签完约、交付完、确认完分账。
 * 找不到对应的通知也不算错：这件事可能压根没通知过（比如他自己主动去办的）。
 */
export function markDoneStatement(
  database: D1Database,
  input: { accountId: string; kind: NoticeKindValue; projectId: string | null; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE notifications
          SET done_at = ?, read_at = COALESCE(read_at, ?)
        WHERE account_id = ? AND kind = ? AND COALESCE(project_id, '') = COALESCE(?, '')
          AND done_at IS NULL`
    )
    .bind(input.at, input.at, input.accountId, input.kind, input.projectId)
}

/**
 * 把一个项目里某一类事对所有人都标记成办完了。
 *
 * 用在「这件事是大家的事」的那一类上：一期的钱不够付，提醒的是分账单上的每一方；
 * 这一期分完了或者退回重算了，每个人那一条都该一起销掉。
 */
export function markDoneForProjectStatement(
  database: D1Database,
  input: { kind: NoticeKindValue; projectId: string; at: string }
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE notifications
          SET done_at = ?, read_at = COALESCE(read_at, ?)
        WHERE kind = ? AND project_id = ? AND done_at IS NULL`
    )
    .bind(input.at, input.at, input.kind, input.projectId)
}

/** 把一个账户的通知全部标记成读过。读过不等于办完。 */
export function markAllReadStatement(
  database: D1Database,
  accountId: string,
  at: string
): D1PreparedStatement {
  return database
    .prepare(`UPDATE notifications SET read_at = ? WHERE account_id = ? AND read_at IS NULL`)
    .bind(at, accountId)
}

/**
 * 一个主体对应哪个（哪些）账户。发通知时要用。
 *
 * 个人主体就是它的 owner；企业主体是它的**管理员**们——
 * 经办人不收待办：签约、出资这些事管理员才拍得了板，
 * 通知经办人只会让他去找管理员，中间多一道传话。
 */
export type TargetRow = {
  subject_id: string
  account_id: string
}

export async function listAccountsOf(database: D1Database, subjectIds: string[]): Promise<TargetRow[]> {
  const slots = subjectIds.map(() => '?').join(', ')
  const result = await database
    .prepare(
      `SELECT id AS subject_id, owner_account_id AS account_id
         FROM subjects
        WHERE id IN (${slots}) AND owner_account_id IS NOT NULL
       UNION
       SELECT subject_id AS subject_id, account_id AS account_id
         FROM representations
        WHERE subject_id IN (${slots}) AND scope = 'admin'`
    )
    .bind(...subjectIds, ...subjectIds)
    .all<TargetRow>()
  return result.results
}
