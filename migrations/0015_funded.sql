-- 积木 B11：到位与项目账户。合约签完之后，钱和东西真正进场。
--
-- 这一块的边界由 PRE-SETTING 第 12.0 节定死：**平台不碰钱。**
-- 虚拟账户开在第三方支付机构，资金划转由他们执行，平台只发指令、接结果。
-- 所以下面这两张表里：
--   项目账户存的是「开户指令发出去之后，对方给的账户编号」，不是余额；
--   到位记录存的是「这一笔该是多少、打没打」，不是付款凭证本身。
-- 真凭证在支付机构那里，平台存的是它的号。
--
-- 为什么没有单独的流水表：
--
--   PRE-SETTING 第 11 节写的是「两本台账：投入款、经营收款」。
--   投入款这一本在这一步是 1:1 的——一行应到位对应一笔钱，没有第二种来源。
--   同一笔钱存两处就一定会有对不上的那一天，所以台账由到位记录推算，不另存。
--   等 B12 真的有经营收款了——那一本是多对多、反复发生的——再建流水表。

-- 虚拟 SPV：项目的那个账户。一个项目一个。
CREATE TABLE project_accounts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE REFERENCES projects (id),
  -- 哪家支付机构。现阶段是 'simulated'，界面上要带「示意」。
  provider TEXT NOT NULL,
  -- 对方给的账户编号。平台只存这一个字符串。
  external_id TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opened_by_account_id TEXT NOT NULL REFERENCES accounts (id)
);

-- 应到位的每一项。一行参与一行，和合约同一个粒度（R3）。
--
-- 为什么和合约同粒度：一个人既出钱又出房子，这是两件事——
-- 钱打到账户上是一件，房子交付是另一件，各自有各自的完成时点。
-- 合成一行的话，「他到位了没有」这个问题就答不出来。
CREATE TABLE contributions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  participation_id TEXT NOT NULL REFERENCES project_participations (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  -- 冗余存一份角色名，和合约一样：清单要能单独读懂，不必回头 join。
  role_name TEXT NOT NULL,
  -- cash 出钱；in_kind 出房子、出时间、出手艺。两者的完成方式完全不同。
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'in_kind')),
  -- 出钱的金额。**只能来自认购**（见 service 里的说明）：
  -- 发起方随口填一个数的话，签约时双方看到的和实际要打的就对不上了。
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  -- 非现金贡献交付的是什么，写给人看，例如「场地交付并可使用」。
  what TEXT NOT NULL DEFAULT '' CHECK (length(what) <= 200),
  -- pending 还没到位；delivered 贡献方说交了；verified 发起方核验过了。
  --
  -- 为什么现金也要走「交了 → 核过了」两步：
  -- 打款是贡献方做的，到账是发起方（或者支付机构）确认的。
  -- 合成一步的话，钱在路上的那几天就没有地方表示。
  status TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'verified')),
  delivered_at TEXT,
  delivered_note TEXT NOT NULL DEFAULT '' CHECK (length(delivered_note) <= 200),
  -- 现金那一笔由支付机构给的流水号。平台只存号，不存凭证。
  external_id TEXT NOT NULL DEFAULT '',
  verified_at TEXT,
  verified_by_subject_id TEXT REFERENCES subjects (id),
  created_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 出钱的那几行必须有金额；出房子出时间的那几行不许挂金额。
  CHECK (kind <> 'cash' OR amount_cents > 0),
  CHECK (kind <> 'in_kind' OR amount_cents = 0),
  -- 状态和时间戳必须对得上，不能出现「说是已核验但没有核验时间」。
  CHECK ((status = 'pending') = (delivered_at IS NULL)),
  CHECK ((status = 'verified') = (verified_at IS NOT NULL)),
  -- 一行参与只有一行应到位。
  UNIQUE (participation_id)
);

CREATE INDEX contributions_by_project ON contributions (project_id, status);

CREATE INDEX contributions_by_subject ON contributions (subject_id, project_id);

-- 账户开了就不改、不删。它只是一个外部编号的存根，改它等于改凭据。
CREATE TRIGGER project_accounts_no_update
BEFORE UPDATE ON project_accounts
BEGIN
  SELECT RAISE(ABORT, 'a project account cannot be modified');
END;

CREATE TRIGGER project_accounts_no_delete
BEFORE DELETE ON project_accounts
BEGIN
  SELECT RAISE(ABORT, 'a project account cannot be deleted');
END;

-- 到位记录和参与必须属于同一个项目。
CREATE TRIGGER contribution_participation_must_match_project
BEFORE INSERT ON contributions
WHEN (SELECT project_id FROM project_participations WHERE id = new.participation_id)
     <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'a contribution must belong to the same project as its participation');
END;

-- **核验过的到位改不动了。** 这是 B09 那条治理规矩在钱这一侧的落点：
-- 发起方核验过「这 60 万到账了」，之后谁也不能把它改回「没到」。
-- 真要撤，得在台账上记一笔反向的，而不是把历史抹掉。
CREATE TRIGGER contributions_verified_is_final
BEFORE UPDATE ON contributions
WHEN old.status = 'verified'
BEGIN
  SELECT RAISE(ABORT, 'a verified contribution cannot be modified');
END;

-- 金额和种类在生成之后就定了。要改金额就得回去改认购。
CREATE TRIGGER contributions_amount_frozen
BEFORE UPDATE ON contributions
WHEN new.amount_cents <> old.amount_cents OR new.kind <> old.kind
BEGIN
  SELECT RAISE(ABORT, 'a contribution cannot change its kind or amount');
END;

-- 到位记录删不掉：谁出了多少、什么时候到的，要一直查得到。
CREATE TRIGGER contributions_no_delete
BEFORE DELETE ON contributions
BEGIN
  SELECT RAISE(ABORT, 'contributions cannot be deleted');
END;

-- 没有项目账户就谈不上到位：钱打到哪里去？
CREATE TRIGGER contribution_requires_account
BEFORE INSERT ON contributions
WHEN NOT EXISTS (SELECT 1 FROM project_accounts WHERE project_id = new.project_id)
BEGIN
  SELECT RAISE(ABORT, 'a project must have an account before contributions are listed');
END;
