-- 操作记录：谁、以哪个主体的身份、对什么、做了什么、何时。
-- 全平台共用，由 src/platform/repo.ts 写入。只追加：下面两个触发器拒绝一切修改和删除。
-- 这张表不设外键：操作记录要比它提到的任何数据都活得久。

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  account_id TEXT,
  subject_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  detail TEXT NOT NULL,
  request_id TEXT NOT NULL
);

CREATE INDEX audit_logs_by_target ON audit_logs (target_type, target_id, occurred_at);

CREATE INDEX audit_logs_by_account ON audit_logs (account_id, occurred_at);

CREATE TRIGGER audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;
