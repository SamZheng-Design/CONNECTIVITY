-- 认证申请。由 src/features/verification/repo.ts 读写。
-- 一个主体（个人或企业）提交资料，运营人员审核；通过后主体的认证级别从“已注册”升为“已实名”。
--
-- 个人的证件号码不存原文：document_display 是打了码的样子，document_hash 是摘要，
-- 用来发现同一个证件被用了两次。企业的统一社会信用代码是公开信息，document_display 存完整的代码。
-- provider_name、provider_outcome 是外部核验服务的名字和它给的结论，只供审核的人参考。
-- review_id 是“审核”这个动作的编号。审核时“改状态、升级主体、写操作记录”在同一批里提交，
-- 后面几条靠它确认状态正是被这一次请求改掉的。

CREATE TABLE verification_requests (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  kind TEXT NOT NULL CHECK (kind IN ('person', 'company')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  legal_name TEXT NOT NULL,
  document_display TEXT NOT NULL,
  document_hash TEXT NOT NULL,
  legal_representative TEXT,
  provider_name TEXT NOT NULL,
  provider_outcome TEXT NOT NULL CHECK (provider_outcome IN ('needs_review', 'matched', 'mismatched', 'unavailable')),
  submitted_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  submitted_at TEXT NOT NULL,
  review_id TEXT,
  reviewed_by_account_id TEXT REFERENCES accounts (id),
  reviewed_at TEXT,
  review_note TEXT,
  CHECK ((kind = 'company') = (legal_representative IS NOT NULL)),
  CHECK ((status = 'pending') = (review_id IS NULL)),
  CHECK ((review_id IS NULL) = (reviewed_by_account_id IS NULL)),
  CHECK ((review_id IS NULL) = (reviewed_at IS NULL)),
  CHECK (status <> 'rejected' OR review_note IS NOT NULL)
);

-- 一个主体同一时间只有一份待审核的申请。
CREATE UNIQUE INDEX verification_one_pending_per_subject ON verification_requests (subject_id) WHERE status = 'pending';

-- 一个主体只能通过一次。
CREATE UNIQUE INDEX verification_one_approved_per_subject ON verification_requests (subject_id) WHERE status = 'approved';

-- 同一个证件只能认证一个主体。
CREATE UNIQUE INDEX verification_document_once ON verification_requests (kind, document_hash) WHERE status = 'approved';

CREATE INDEX verification_by_status ON verification_requests (status, submitted_at);

CREATE INDEX verification_by_subject ON verification_requests (subject_id, submitted_at);
