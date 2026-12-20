/**
 * 合约与签署记录的数据库访问：contracts、contract_signatures 两张表。
 *
 * 负责：读，以及生成写入用的语句。
 * 不负责：业务判断和整批提交（见 service.ts）；合约正文怎么拼（同上）；
 * 签约本身（那在外部机构，见 src/providers/esign）。
 *
 * 这一块守两条：
 *   R3  一行参与一份合约。唯一约束钉在 (version_id, participation_id) 上。
 *   R6  经济条款取自方案版本。所以每份合约都带着它依据的那一版的编号。
 */
import { newId } from '../../platform/crypto'

/** 合约的状态。和建表时的 CHECK 是同一套词（见 migrations/0013_contracts.sql）。 */
export type ContractStatusValue = 'pending' | 'signed' | 'void'

/** 一份合约。 */
export type ContractRow = {
  id: string
  project_id: string
  version_id: string
  participation_id: string
  subject_id: string
  role_name: string
  amount_cents: number
  content: string
  status: ContractStatusValue
  created_at: string
  /** 当事方叫什么。连出来方便页面直接显示。 */
  subject_name: string
  /** 依据的是第几版方案。 */
  version: number
  /**
   * 依据的那一版方案现在的状态。published 是当前这一版；superseded 是已经被新版取代。
   * 取代了的待签合约签不了，取代了的已签合约不算进签署进度（DR-050）。
   */
  version_status: 'published' | 'superseded'
  /** 签了的话，这几项有值。 */
  signed_at: string | null
  signature_provider: string | null
  signature_external_id: string | null
}

const CONTRACT_COLUMNS = `c.id AS id, c.project_id AS project_id, c.version_id AS version_id,
         c.participation_id AS participation_id, c.subject_id AS subject_id,
         c.role_name AS role_name, c.amount_cents AS amount_cents, c.content AS content,
         c.status AS status, c.created_at AS created_at,
         s.name AS subject_name, v.version AS version, v.status AS version_status,
         g.signed_at AS signed_at, g.provider AS signature_provider,
         g.external_id AS signature_external_id
    FROM contracts AS c
    JOIN subjects AS s ON s.id = c.subject_id
    JOIN proposal_versions AS v ON v.id = c.version_id
    LEFT JOIN contract_signatures AS g ON g.contract_id = c.id`

/** 一个项目的全部合约。作废的排在后面。 */
export async function listContracts(database: D1Database, projectId: string): Promise<ContractRow[]> {
  const result = await database
    .prepare(
      `SELECT ${CONTRACT_COLUMNS}
        WHERE c.project_id = ?
        ORDER BY CASE c.status WHEN 'void' THEN 1 ELSE 0 END, c.created_at`
    )
    .bind(projectId)
    .all<ContractRow>()
  return result.results
}

/** 按编号找一份合约。 */
export async function findContract(
  database: D1Database,
  projectId: string,
  contractId: string
): Promise<ContractRow | null> {
  return await database
    .prepare(`SELECT ${CONTRACT_COLUMNS} WHERE c.project_id = ? AND c.id = ?`)
    .bind(projectId, contractId)
    .first<ContractRow>()
}

/** 生成一份合约要填的东西。 */
export type NewContract = {
  id: string
  projectId: string
  versionId: string
  participationId: string
  subjectId: string
  roleName: string
  amountCents: number
  content: string
  accountId: string
  at: string
}

/**
 * 生成一份合约。
 *
 * 条件写在 SQL 里而不是先查后写：项目还在、没终止，而且这一版方案还是当前那一版。
 * 方案刚被顶掉的那一瞬间来的请求，不会生成一份依据旧版的合约。
 */
export function insertContractStatement(database: D1Database, input: NewContract): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO contracts
         (id, project_id, version_id, participation_id, subject_id,
          role_name, amount_cents, content, status, created_at, created_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?
        WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND stage <> 'terminated')
          AND EXISTS (
            SELECT 1 FROM proposal_versions
             WHERE id = ? AND project_id = ? AND status = 'published'
          )`
    )
    .bind(
      input.id,
      input.projectId,
      input.versionId,
      input.participationId,
      input.subjectId,
      input.roleName,
      input.amountCents,
      input.content,
      input.at,
      input.accountId,
      input.projectId,
      input.versionId,
      input.projectId
    )
}

/**
 * 把依据旧版方案的待签合约作废。
 *
 * 只动 pending 的：**已签的碰不得**（触发器也拦着）。
 * 这就是「签字之前发起方一个人说了算，签字之后一个人说了不算」那条规矩的落地处。
 */
export function voidStaleContractsStatement(
  database: D1Database,
  projectId: string,
  keepVersionId: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE contracts SET status = 'void'
        WHERE project_id = ? AND version_id <> ? AND status = 'pending'`
    )
    .bind(projectId, keepVersionId)
}

/** 签一份合约：把状态改成已签。 */
export function markSignedStatement(
  database: D1Database,
  projectId: string,
  contractId: string
): D1PreparedStatement {
  return database
    .prepare(
      `UPDATE contracts SET status = 'signed'
        WHERE id = ? AND project_id = ? AND status = 'pending'
          AND version_id IN (SELECT id FROM proposal_versions WHERE status = 'published')`
    )
    .bind(contractId, projectId)
}

/** 记一条签署记录要填的东西。 */
export type NewSignature = {
  contractId: string
  projectId: string
  subjectId: string
  /** 哪家电子签机构。模拟实现时是 'simulated'。 */
  provider: string
  /** 外部机构那边的签署编号。平台只存这一个字符串。 */
  externalId: string
  signedAt: string
  accountId: string
}

/**
 * 记下一条签署记录。
 *
 * 只有当事方本人签得了：条件写在 SQL 里，顺带挡住「替别人签」。
 * 合约必须还是待签状态，触发器也拦着。
 */
export function insertSignatureStatement(database: D1Database, input: NewSignature): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO contract_signatures
         (id, contract_id, project_id, subject_id, provider, external_id, signed_at, signed_by_account_id)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM contracts AS c
            JOIN proposal_versions AS v ON v.id = c.version_id
           WHERE c.id = ? AND c.project_id = ? AND c.status = 'pending' AND c.subject_id = ?
             AND v.status = 'published'
        )`
    )
    .bind(
      newId(),
      input.contractId,
      input.projectId,
      input.subjectId,
      input.provider,
      input.externalId,
      input.signedAt,
      input.accountId,
      input.contractId,
      input.projectId,
      input.subjectId
    )
}
