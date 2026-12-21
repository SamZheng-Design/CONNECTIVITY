-- 钱不够付时怎么办：付款顺位、各方谈定的实付方案、没付完留下的欠款、给各方的提醒（DR-051）。
--
-- 之前（DR-050）钱不够时只有一条路：整期不付，退回重算。
-- 这一份补上三件事：
--   一、分账单上每一行有付款顺位，钱不够时平台能说出「照顺序付的话谁付得到、谁付不到」。
--   二、各方商量出办法之后，发起方把它录成一份实付方案：每一行这一期实付多少、
--       没付的那部分是记欠款还是不要了、要不要动用投入款。每一方确认之后照方案付。
--   三、记了欠款的，以后可以补付，也可以由本人放弃。
--
-- 平台不替各方决定谁少拿：没有方案时照旧整期不付。

-- 付款顺位：数字小的先付。同一个角色的几方是同一个顺位，钱不够时按应得的比例分。
-- 旧数据是 0，排序时退回到原来的「成本段在前、按角色名」。
ALTER TABLE payout_lines ADD COLUMN position INTEGER NOT NULL DEFAULT 0;

-- 实付方案里这一行这一期付多少。空着就是照应得的全额付。
ALTER TABLE payout_lines ADD COLUMN pay_cents INTEGER;

-- 没付的那部分怎么办：deferred 记欠款、以后补；waived 本人不要了。付足了就空着。
ALTER TABLE payout_lines ADD COLUMN rest TEXT;

-- 方案里的数必须说得通：实付在零和应得之间；少付了就必须说清差额的去向，付足了就不能有去向。
CREATE TRIGGER payout_plan_must_fit
BEFORE UPDATE ON payout_lines
WHEN (new.pay_cents IS NOT NULL AND (new.pay_cents < 0 OR new.pay_cents > new.amount_cents))
  OR (new.rest IS NOT NULL AND new.rest NOT IN ('deferred', 'waived'))
  OR ((COALESCE(new.pay_cents, new.amount_cents) < new.amount_cents) <> (new.rest IS NOT NULL))
BEGIN
  SELECT RAISE(ABORT, 'a payout plan must pay between zero and the amount due, and say what happens to the rest');
END;

-- 一期的实付方案：各方是怎么谈的、要不要动用投入款、什么时候录的。plan_at 为空就是没有方案。
ALTER TABLE settlement_periods ADD COLUMN plan_note TEXT NOT NULL DEFAULT '' CHECK (length(plan_note) <= 500);
ALTER TABLE settlement_periods ADD COLUMN plan_uses_capital INTEGER NOT NULL DEFAULT 0;
ALTER TABLE settlement_periods ADD COLUMN plan_at TEXT;

-- 这一期先拿出多少利润补以前的欠款。欠款排在分配之前：有欠着没付的，先补上，剩下的才分。
-- 核算时定下来，退回重算时清零。
ALTER TABLE settlement_periods ADD COLUMN repay_cents INTEGER NOT NULL DEFAULT 0;

-- 欠款：一期照方案付完之后，记了「以后补」的那部分。
--
-- 一行分账最多留下一笔欠款。它只有三个状态：open 还欠着；paid 补完了；waived 本人放弃了。
-- 后两个是终点，定了就不能再改。可以分几期补：paid_cents 记已经补了多少。
CREATE TABLE payout_debts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  period_id TEXT NOT NULL REFERENCES settlement_periods (id),
  payout_id TEXT NOT NULL UNIQUE REFERENCES payout_lines (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  role_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  -- 已经补了多少。补满了状态就是 paid。
  paid_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('open', 'paid', 'waived')),
  created_at TEXT NOT NULL,
  closed_at TEXT,
  CHECK (paid_cents BETWEEN 0 AND amount_cents),
  CHECK ((status = 'paid') = (paid_cents = amount_cents)),
  CHECK ((status = 'open') = (closed_at IS NULL))
);

CREATE INDEX payout_debts_by_project ON payout_debts (project_id, status);

-- 欠款必须对得上它出自的那一行分账：同一个项目、同一期、同一方。
CREATE TRIGGER debt_must_match_payout
BEFORE INSERT ON payout_debts
WHEN NOT EXISTS (
  SELECT 1 FROM payout_lines
   WHERE id = new.payout_id AND project_id = new.project_id
     AND period_id = new.period_id AND subject_id = new.subject_id
)
BEGIN
  SELECT RAISE(ABORT, 'a debt must belong to the payout line it comes from');
END;

-- 补付了或者放弃了，这笔欠款就定了；金额任何时候都不能改。
CREATE TRIGGER debts_closed_is_final
BEFORE UPDATE ON payout_debts
WHEN old.status <> 'open' OR new.amount_cents <> old.amount_cents
BEGIN
  SELECT RAISE(ABORT, 'a closed debt cannot be modified, and its amount never changes');
END;

CREATE TRIGGER debts_no_delete
BEFORE DELETE ON payout_debts
BEGIN
  SELECT RAISE(ABORT, 'debts cannot be deleted');
END;

-- 通知多一种：period.attention「这一期有情况，要商量」。
-- 钱不够付时发给分账单上的每一方和发起方；有人提异议时发给发起方。
-- kind 的取值写在 CHECK 里，SQLite 改不了 CHECK，所以重建这张表，数据原样搬过去。
CREATE TABLE notifications_next (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  kind TEXT NOT NULL CHECK (
    kind IN (
      'contract.to_sign', 'contribution.to_deliver', 'payout.to_confirm',
      'proposal.to_confirm', 'period.attention'
    )
  ),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  href TEXT NOT NULL CHECK (length(href) BETWEEN 1 AND 200),
  project_id TEXT REFERENCES projects (id),
  created_at TEXT NOT NULL,
  read_at TEXT,
  done_at TEXT
);

INSERT INTO notifications_next
  (id, account_id, subject_id, kind, title, href, project_id, created_at, read_at, done_at)
SELECT id, account_id, subject_id, kind, title, href, project_id, created_at, read_at, done_at
  FROM notifications;

DROP TABLE notifications;

ALTER TABLE notifications_next RENAME TO notifications;

CREATE INDEX notifications_inbox ON notifications (account_id, read_at, created_at);

CREATE UNIQUE INDEX notifications_one_per_thing
  ON notifications (account_id, kind, COALESCE(project_id, ''));

CREATE TRIGGER notifications_no_delete
BEFORE DELETE ON notifications
BEGIN
  SELECT RAISE(ABORT, 'notifications cannot be deleted');
END;

CREATE TRIGGER notification_target_frozen
BEFORE UPDATE ON notifications
WHEN new.account_id <> old.account_id OR new.kind <> old.kind
BEGIN
  SELECT RAISE(ABORT, 'a notification cannot be re-addressed');
END;
