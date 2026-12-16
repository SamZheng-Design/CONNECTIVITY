-- 积木 B12：结算与分账。项目运营起来之后，每一期按合约把钱分下去。
--
-- 这一块回答的是整条链路最后一个问题：**钱到底怎么到各方手里。**
--
-- 和前面几块的关系：
--   B06 经营账算的是「这门生意**打算**怎么做」——计划的收入和成本。
--   这里算的是「这一期**实际**做成了什么样」——真实的收入和成本。
--   两者用的是同一个引擎（src/domain/terms），只是喂进去的数不同。
--   所以分账的口径和当初签约时看到的口径必然一致——那是同一段代码。
--
-- 三张表：
--   settlement_periods  一期结算。录实际经营数据，算出分账单，各方确认，执行分配。
--   payout_lines        分账明细。一行参与一行（R3），一经核算就冻住。
--   ledger_entries      台账流水。只追加、不修改、不删除（R8）。

-- 一期结算。
--
-- 为什么存快照：和方案版本（B08）同一个道理。核算那一刻把算出来的数整份存下来，
-- 之后项目里的角色条款再怎么改，这一期各方看着点头的那些数不会变。
-- 算法本身也会变——半年后引擎改了取整方式，重新算出来的和当时就对不上了。
CREATE TABLE settlement_periods (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  -- 第几期。从 1 开始，一个项目里不重复。
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  -- 这一期说的是哪一段，写给人看，例如「2027 年 3 月」。
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
  -- 这一期**实际**的营业收入和经营成本，整数分。
  --
  -- 为什么允许为零：一期做砸了、一分钱没收到，那也是事实，要能录进来。
  -- 零收入的那一期照样要出分账单——房东的租金该付还是该付，
  -- 只是可分配现金是负的，分配段分不到钱。这正是各方当初要看清楚的风险。
  revenue_cents INTEGER NOT NULL DEFAULT 0 CHECK (revenue_cents >= 0),
  cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  -- 这一期的数据怎么来的，写给人看（R10：每个参数都要标来源）。
  source TEXT NOT NULL DEFAULT '' CHECK (length(source) <= 200),
  -- collecting 在录经营数据；confirming 已核算、各方确认中；settled 已执行分配。
  --
  -- PRE-SETTING 第 4.2 节写的五步，在这里合成三个状态：
  --   汇集经营数据 + 核对 → collecting
  --   按合约核算 + 各方确认 → confirming
  --   执行分配并核对到账 → settled
  -- 合并的是「人在同一个状态里连着做的事」，没有合并任何一个需要等别人的节点。
  status TEXT NOT NULL CHECK (status IN ('collecting', 'confirming', 'settled')),
  -- 核算那一刻的整份快照（JSON）。collecting 时为空串。
  snapshot TEXT NOT NULL DEFAULT '',
  computed_at TEXT,
  settled_at TEXT,
  created_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 状态和时间戳必须对得上，不能出现「说是已结算但没有结算时间」。
  CHECK ((status = 'collecting') = (computed_at IS NULL)),
  CHECK ((status = 'settled') = (settled_at IS NOT NULL)),
  UNIQUE (project_id, sequence)
);

CREATE INDEX settlement_periods_by_project ON settlement_periods (project_id, sequence);

-- 分账明细：这一期谁该拿多少。
--
-- 一行参与一行（R3）。一个人既是房东又是投资人，就有两行，
-- 分开算、分开确认、分开付——因为这两笔钱的来源完全不同：
-- 一笔是成本段的固定租金，一笔是分配段的剩余分配，风险和顺序都不一样。
CREATE TABLE payout_lines (
  id TEXT PRIMARY KEY,
  period_id TEXT NOT NULL REFERENCES settlement_periods (id),
  project_id TEXT NOT NULL REFERENCES projects (id),
  participation_id TEXT NOT NULL REFERENCES project_participations (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  role_name TEXT NOT NULL,
  -- cost 成本段（房东、教练：不承担经营结果）；distribution 分配段（投资人、发起方）。
  stage TEXT NOT NULL CHECK (stage IN ('cost', 'distribution')),
  -- 这一行应得多少。允许为零：这一期分配段没钱可分时，投资人那一行就是零，
  -- 但这一行**必须在**——「这一期你分到 0」和「这一期没有你」是两件完全不同的事。
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  -- 这笔钱怎么来的，一句话。例如「营业收入的 5%」「可分配现金的 60%」。
  basis TEXT NOT NULL DEFAULT '',
  -- pending 等当事方确认；confirmed 当事方认了；disputed 当事方有异议；paid 已付。
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'disputed', 'paid')),
  -- 有异议时写的理由。平台不判谁对谁错，只把异议记下来并挡住这一期的分配。
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  responded_at TEXT,
  paid_at TEXT,
  -- 支付机构那边的流水号。平台只存号，真凭证在他们那里（第 12.0 节）。
  external_id TEXT NOT NULL DEFAULT '',
  -- 一期里一行参与只出一行分账。
  UNIQUE (period_id, participation_id)
);

CREATE INDEX payout_lines_by_period ON payout_lines (period_id, stage);

CREATE INDEX payout_lines_by_subject ON payout_lines (subject_id, project_id);

-- 台账流水：项目账户上每一笔钱的进出。
--
-- **只追加、不修改、不删除（R8）。** 余额由流水推算，更正靠追加一条冲正记录。
-- B11 没有建这张表，因为那一步的投入款是 1:1 的——一行应到位对应一笔钱。
-- 到了这里经营收款是反复发生的、而且一笔收入要分给好几方，所以必须有流水。
CREATE TABLE ledger_entries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  -- in 进账户；out 出账户。不用正负数：负数在求和里太容易看错符号。
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  -- contribution 出资到位（B11）；revenue 经营收款；payout 分账付出；correction 冲正。
  kind TEXT NOT NULL CHECK (kind IN ('contribution', 'revenue', 'payout', 'correction')),
  -- 金额，整数分，恒为正。方向由 direction 表示。
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  -- 这一笔是什么，一句话写给人看。
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 200),
  -- 关联的那一期。和项目无关的流水为空。
  period_id TEXT REFERENCES settlement_periods (id),
  -- 收款或付款的对方。平台内部的记账没有对方时为空。
  subject_id TEXT REFERENCES subjects (id),
  -- 支付机构那边的流水号。
  external_id TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id)
);

CREATE INDEX ledger_entries_by_project ON ledger_entries (project_id, occurred_at);

-- 台账只追加：改不了、删不掉（R8）。
--
-- 这是整个平台最硬的一条。账一旦可以改，之前所有的签约、确认、核验就都失去意义了——
-- 谁都能事后把数字调成自己想要的样子。要更正就追加一条 correction，让两条都留着。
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

-- 结算期和项目必须对得上。
CREATE TRIGGER period_project_must_be_live
BEFORE INSERT ON settlement_periods
WHEN (SELECT stage FROM projects WHERE id = new.project_id) = 'terminated'
BEGIN
  SELECT RAISE(ABORT, 'a terminated project cannot open a settlement period');
END;

-- **结算完的那一期改不动了。** 和「核验过的到位」「签过的合约」是同一条规矩：
-- 钱已经分下去了，这一期的数就是事实，不能事后再调。
CREATE TRIGGER periods_settled_is_final
BEFORE UPDATE ON settlement_periods
WHEN old.status = 'settled'
BEGIN
  SELECT RAISE(ABORT, 'a settled period cannot be modified');
END;

-- 核算过之后，这一期的经营数据就冻住了。
--
-- 为什么：各方确认的是「按这组数算出来的分账单」。
-- 偷偷改掉收入再让大家确认，确认就没有意义了。要改就退回 collecting 重新核算。
CREATE TRIGGER periods_figures_frozen_after_compute
BEFORE UPDATE ON settlement_periods
WHEN old.status <> 'collecting'
 AND new.status <> 'collecting'
 AND (new.revenue_cents <> old.revenue_cents OR new.cost_cents <> old.cost_cents)
BEGIN
  SELECT RAISE(ABORT, 'figures are frozen once the period has been computed');
END;

CREATE TRIGGER periods_no_delete
BEFORE DELETE ON settlement_periods
BEGIN
  SELECT RAISE(ABORT, 'settlement periods cannot be deleted');
END;

-- 分账明细和结算期必须属于同一个项目。
CREATE TRIGGER payout_period_must_match_project
BEFORE INSERT ON payout_lines
WHEN (SELECT project_id FROM settlement_periods WHERE id = new.period_id) <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'a payout line must belong to the same project as its period');
END;

-- 分账的金额一经核算就改不动。要改就退回去重新核算整一期。
--
-- 单独改一行的话，各方之和就不再严格等于总额了（R7）。
CREATE TRIGGER payout_amount_frozen
BEFORE UPDATE ON payout_lines
WHEN new.amount_cents <> old.amount_cents
BEGIN
  SELECT RAISE(ABORT, 'a payout amount cannot be changed; recompute the period instead');
END;

-- 付过的那一行就定了。
CREATE TRIGGER payout_paid_is_final
BEFORE UPDATE ON payout_lines
WHEN old.status = 'paid'
BEGIN
  SELECT RAISE(ABORT, 'a paid payout line cannot be modified');
END;

-- 付过的那一行删不掉。
-- 还没付的那一行可以删：退回重算、重新核算时，旧的那一份分账单本来就该整份作废
-- ——留着一份算错的旧单子，只会让人以为它还作数。
CREATE TRIGGER payout_lines_no_delete
BEFORE DELETE ON payout_lines
WHEN old.status = 'paid'
BEGIN
  SELECT RAISE(ABORT, 'a paid payout line cannot be deleted');
END;
