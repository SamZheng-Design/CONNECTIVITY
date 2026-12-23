-- 股东决议：分红和清算（docs/PRE-SETTING.md 第 4.5 节，DR-057、DR-058、DR-061、DR-063）。
--
-- 归股东的钱平时留在项目里（DR-057）。要拿出来只有两条路，走的是同一套流程：
--   dividend     分红：从以前各期留给股东的钱里拿出一笔，按持股分。不动本金。
--   liquidation  清算：项目结束时把账上的钱全部分掉——先还借款的本金，剩下的按持股分。分完项目进入「已结束」。
-- 流程：发起方提出 → 每个股东本人确认 → 发起方执行。有一个股东不同意，这一次作废；发起方也可以撤回。
--
-- 两张表：
--   equity_resolutions       一次决议：哪一种、一共分多少、现在到哪一步。
--   equity_resolution_lines  决议里的一行：谁、凭什么（principal 还借款本金；equity 按持股分）、多少钱、认没认、付没付。
--                            还本金的那几行不用确认，建出来就是 confirmed。
--
-- 同一个项目同一时间只有一次没了结的决议。金额提出之后改不了：要改就撤回重提。
-- 由谁读写：src/features/settlement（resolutions.repo.ts）。

CREATE TABLE equity_resolutions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  kind TEXT NOT NULL CHECK (kind IN ('dividend', 'liquidation')),
  -- 这一次一共分出去多少。清算时就是账上全部的钱。
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  -- proposed 等股东确认；done 已经分完；void 作废（有人不同意，或者发起方撤回）。
  status TEXT NOT NULL CHECK (status IN ('proposed', 'done', 'void')),
  void_reason TEXT NOT NULL DEFAULT '' CHECK (length(void_reason) <= 200),
  created_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  closed_at TEXT,
  CHECK ((status = 'proposed') = (closed_at IS NULL))
);

CREATE INDEX equity_resolutions_by_project ON equity_resolutions (project_id, created_at);

CREATE UNIQUE INDEX equity_resolutions_one_open ON equity_resolutions (project_id) WHERE status = 'proposed';

CREATE TABLE equity_resolution_lines (
  id TEXT PRIMARY KEY,
  resolution_id TEXT NOT NULL REFERENCES equity_resolutions (id),
  project_id TEXT NOT NULL REFERENCES projects (id),
  participation_id TEXT NOT NULL REFERENCES project_participations (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  role_name TEXT NOT NULL,
  claim TEXT NOT NULL CHECK (claim IN ('principal', 'equity')),
  -- 持多少股。还本金的那一行是 0。
  units INTEGER NOT NULL CHECK (units >= 0),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected', 'paid')),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  responded_at TEXT,
  paid_at TEXT,
  external_id TEXT NOT NULL DEFAULT '',
  UNIQUE (resolution_id, participation_id, claim)
);

CREATE INDEX equity_resolution_lines_by_resolution ON equity_resolution_lines (resolution_id);

-- 决议和它的各行都留着可查，不删。
CREATE TRIGGER resolutions_no_delete
BEFORE DELETE ON equity_resolutions
BEGIN
  SELECT RAISE(ABORT, 'a resolution cannot be deleted');
END;

CREATE TRIGGER resolution_lines_no_delete
BEFORE DELETE ON equity_resolution_lines
BEGIN
  SELECT RAISE(ABORT, 'a resolution line cannot be deleted');
END;

-- 了结了的决议改不动；金额和种类从头到尾改不动。
CREATE TRIGGER resolutions_closed_is_final
BEFORE UPDATE ON equity_resolutions
WHEN old.status <> 'proposed' OR new.amount_cents <> old.amount_cents OR new.kind <> old.kind
BEGIN
  SELECT RAISE(ABORT, 'a closed resolution cannot be changed, and its amount is fixed once proposed');
END;

-- 各行的钱是股东看着点头的数，改不了；付过的、拒绝过的那一行就定了。
-- 两个执行请求同时来时，后到的那一个在这里整批失败，不会付第二遍。
CREATE TRIGGER resolution_line_is_final
BEFORE UPDATE ON equity_resolution_lines
WHEN old.status IN ('paid', 'rejected')
  OR new.amount_cents <> old.amount_cents
  OR new.claim <> old.claim
  OR new.subject_id <> old.subject_id
BEGIN
  SELECT RAISE(ABORT, 'a resolution line is fixed once proposed, and final once paid or rejected');
END;

-- 一行必须和它的决议在同一个项目里。
CREATE TRIGGER resolution_line_must_match_project
BEFORE INSERT ON equity_resolution_lines
WHEN (SELECT project_id FROM equity_resolutions WHERE id = new.resolution_id) <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'a resolution line must belong to the same project as its resolution');
END;
