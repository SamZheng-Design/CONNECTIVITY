-- 台账补全：出资到位进流水，经营支出也进流水（docs/WORKFLOW.md DR-050）。
--
-- 起因：把平台除界面之外的东西逐项实测了一遍，台账这里有两处对不上设计：
--
-- 一、已核验的现金出资没有进流水。
--     ledger_entries 的种类里早就有 contribution（0016），但核验那一步只改了出资的状态，
--     没有记流水。结果「到位」页的余额是按出资表另算的，「结算」页的余额是按流水算的，
--     同一个账户两个数——正是 R8「余额由流水推算」要避免的事。
--
-- 二、成本里付给项目外的那一部分从来没有记成支出。
--     一期的成本 = 付给成本段角色的钱（房租、人工，在分账单上逐行列出）
--                + 付给项目外的钱（水电、物料、票务渠道费……）。
--     前一部分随分配记了流水，后一部分没有记，于是流水上的余额每结一期就虚高一截，
--     「账上够不够付」也就无从检查。
--     改法：种类加一个 expense，执行分配时把后一部分记成一笔支出。
--
-- 改完之后流水分得出设计里说的「两本台账」（PRE-SETTING 第 1 节「项目账户」）：
--     投入款    contribution
--     经营收款  revenue − payout − expense
-- 分配只从经营收款里出，不动投入款。
--
-- 这张表改的是 CHECK 约束，SQLite 改不了已有的约束，只能重建：
-- 新建一张、把旧的行原样抄过去、删旧表、改名、把索引和触发器建回来。
-- 没有别的表指向 ledger_entries，所以重建不牵连其他表。
-- 旧的行一条不少、一个字不改地抄过去——台账只追加（R8），重建不是修改的借口。
--
-- 新加的 contribution_id：这笔流水对应哪一项出资。带唯一索引，
-- 所以同一项出资最多进一次流水，重复核验、并发核验都不会记成两笔。
--
-- 由谁读写：
--   src/features/ledger      核验现金出资时追加一笔 contribution
--   src/features/settlement  执行分配时追加 revenue、payout、expense；读全部流水算余额
--   src/features/reputation  只读，汇总累计分配金额

CREATE TABLE ledger_entries_next (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  kind TEXT NOT NULL CHECK (kind IN ('contribution', 'revenue', 'payout', 'expense', 'correction')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 200),
  period_id TEXT REFERENCES settlement_periods (id),
  subject_id TEXT REFERENCES subjects (id),
  contribution_id TEXT REFERENCES contributions (id),
  external_id TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 只有「出资到位」这一种流水对应一项出资。
  CHECK (contribution_id IS NULL OR kind = 'contribution'),
  -- 经营收款和经营支出都是某一期的事，必须说得出是哪一期。
  CHECK (kind NOT IN ('revenue', 'expense') OR period_id IS NOT NULL)
);

INSERT INTO ledger_entries_next
  (id, project_id, direction, kind, amount_cents, summary,
   period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id)
SELECT id, project_id, direction, kind, amount_cents, summary,
       period_id, subject_id, NULL, external_id, occurred_at, created_by_account_id
  FROM ledger_entries;

DROP TABLE ledger_entries;

ALTER TABLE ledger_entries_next RENAME TO ledger_entries;

CREATE INDEX ledger_entries_by_project ON ledger_entries (project_id, occurred_at);

-- 同一项出资最多进一次流水。
CREATE UNIQUE INDEX ledger_entries_one_per_contribution
  ON ledger_entries (contribution_id) WHERE contribution_id IS NOT NULL;

-- 一期只收一次款、只记一次经营支出。执行分配被重复提交时，第二次在这里撞墙。
CREATE UNIQUE INDEX ledger_entries_one_revenue_per_period
  ON ledger_entries (period_id) WHERE kind = 'revenue';

CREATE UNIQUE INDEX ledger_entries_one_expense_per_period
  ON ledger_entries (period_id) WHERE kind = 'expense';

CREATE TRIGGER ledger_entries_no_update
BEFORE UPDATE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger entries are append-only; add a correction instead');
END;

CREATE TRIGGER ledger_entries_no_delete
BEFORE DELETE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger entries cannot be deleted; add a correction instead');
END;

-- 出资流水和它对应的出资必须属于同一个项目。
CREATE TRIGGER ledger_contribution_must_match_project
BEFORE INSERT ON ledger_entries
WHEN new.contribution_id IS NOT NULL
 AND (SELECT project_id FROM contributions WHERE id = new.contribution_id) <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'a contribution entry must belong to the same project as its contribution');
END;

-- 补记：此前已经核验的现金出资，各补一笔流水。
-- 这是追加，不是修改：这些钱确实到了，只是当时没有记。时间用当时核验的时间。
INSERT INTO ledger_entries
  (id, project_id, direction, kind, amount_cents, summary,
   period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2)
             || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
       c.project_id, 'in', 'contribution', c.amount_cents,
       substr(s.name || ' 的出资到位（' || c.role_name || '）', 1, 200),
       NULL, c.subject_id, c.id, c.external_id, c.verified_at, c.created_by_account_id
  FROM contributions AS c
  JOIN subjects AS s ON s.id = c.subject_id
 WHERE c.kind = 'cash' AND c.status = 'verified' AND c.amount_cents > 0;

-- 补记：此前已经分完的各期，成本里付给项目外的那一部分各补一笔支出。
INSERT INTO ledger_entries
  (id, project_id, direction, kind, amount_cents, summary,
   period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2)
             || '-8' || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
       p.project_id, 'out', 'expense',
       p.cost_cents - (SELECT COALESCE(SUM(l.amount_cents), 0) FROM payout_lines AS l
                        WHERE l.period_id = p.id AND l.stage = 'cost'),
       '第 ' || p.sequence || ' 期付给项目外的经营支出',
       p.id, NULL, NULL, '', p.settled_at, p.created_by_account_id
  FROM settlement_periods AS p
 WHERE p.status = 'settled'
   AND p.cost_cents > (SELECT COALESCE(SUM(l.amount_cents), 0) FROM payout_lines AS l
                        WHERE l.period_id = p.id AND l.stage = 'cost');
