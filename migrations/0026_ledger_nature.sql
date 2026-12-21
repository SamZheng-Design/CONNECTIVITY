-- 台账的每一笔记下钱的性质（docs/PRE-SETTING.md 第 4.5 节，docs/WORKFLOW.md DR-052 到 DR-059）。
--
-- 起因：三类投资权益要求分清「这笔钱是什么钱」。
--     进来的钱：投资款（买股权、收入分成的，不退）和借款（要照债权条款还）是两回事，
--               现在都记成 contribution，分不出来。
--     出去的钱：付给项目里拿成本的角色、还债的利息、还债的本金、收入分成、分红，
--               现在都记成 payout，也分不出来。
-- 分不出来，下面几件事就都算不了：还欠债权人多少本金、股东的留存是多少、清算时谁先拿。
--
-- 改法：加一列 nature。kind 不动——已有的读法（投入款那一本 = contribution 的加总，等等）照旧成立。
--
--   kind          nature        意思
--   contribution  investment    投资款到位：买股权、收入分成的钱，不退
--   contribution  loan          借款到位：债权人借给项目的，要还
--   revenue       revenue       一期的经营收款
--   payout        cost          经营成本里付给项目内角色的（场地、人工、按业务量提成）
--   expense       expense       经营成本里付给项目外的
--   payout        distribution  旧算法下分配段角色拿的钱。结算切换之后不再新记这一种
--   payout        interest      债务利息        ┐
--   payout        principal     归还借款本金    │ 这四种现在还没有地方写。
--   payout        share         收入分成        │ 结算切到三类权益、做分红入口时才开始记。
--   payout        dividend      分红            ┘ 一次建全，是为了不再重建这张表。
--   correction    correction    冲正
--
-- **性质记在流水上，不到用的时候再去角色上查。** 角色带什么权益以后可能改；
-- 这一笔钱进来时是借款，就一直是借款。流水只追加（R8），记下的就定了。
--
-- 这张表加的是带约束的列，而且旧行要补上性质；表上有「不许改」的触发器，补不了。
-- 所以和 0022 一样重建：新建一张、把旧的行抄过去、删旧表、改名、把索引和触发器建回来。
-- 没有别的表指向 ledger_entries。旧行原有的各列一个字不改。
--
-- 旧行的性质怎么来：
--   contribution  看它对应的那项出资所在的角色是不是借款（project_roles.lends）。
--   payout        看它对应的那一行分账在哪一段：先按支付流水号对上分账行；
--                 对不上的是补付欠款，再按欠款对上它出自的那一行分账。
--                 （补付的流水号里带着欠款的编号，这是现阶段模拟支付的写法；线上还没有数据。）
--   其余三种      性质只有一种。
-- **推不出来的不猜**：那一行的 nature 会是空，NOT NULL 拦住，整个迁移失败。
-- 宁可停在这里让人来看，也不给一笔钱安一个性质。
-- 本机实测（wrangler d1 migrations apply --local）：失败时整份迁移回滚，旧表原样留着，
-- 这份迁移也不会被记成「已执行」。线上 D1 失败时是不是同样整体回滚，没有验证过。
--
-- 由谁读写：
--   src/features/ledger      核验现金出资时追加一笔 contribution，性质取自角色
--   src/features/settlement  执行分配时追加 revenue、payout、expense，性质取自分账行所在的段；读全部流水
--   src/features/reputation  只读，汇总累计分配金额

CREATE TABLE ledger_entries_next (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  kind TEXT NOT NULL CHECK (kind IN ('contribution', 'revenue', 'payout', 'expense', 'correction')),
  -- 这笔钱的性质。没有默认值：给默认值就是替它猜。
  nature TEXT NOT NULL CHECK (
    nature IN (
      'investment', 'loan', 'revenue',
      'cost', 'expense', 'distribution',
      'interest', 'principal', 'share', 'dividend',
      'correction'
    )
  ),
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
  CHECK (kind NOT IN ('revenue', 'expense') OR period_id IS NOT NULL),
  -- 种类和性质要对得上：出资到位只能是投资款或借款，分给各方的钱只能是那六种之一。
  CHECK (
    (kind = 'contribution' AND nature IN ('investment', 'loan'))
    OR (kind = 'revenue' AND nature = 'revenue')
    OR (kind = 'expense' AND nature = 'expense')
    OR (kind = 'payout' AND nature IN ('cost', 'distribution', 'interest', 'principal', 'share', 'dividend'))
    OR (kind = 'correction' AND nature = 'correction')
  )
);

INSERT INTO ledger_entries_next
  (id, project_id, direction, kind, nature, amount_cents, summary,
   period_id, subject_id, contribution_id, external_id, occurred_at, created_by_account_id)
SELECT e.id, e.project_id, e.direction, e.kind,
       CASE e.kind
         WHEN 'contribution' THEN
           CASE (SELECT r.lends
                   FROM contributions AS c
                   JOIN project_participations AS p ON p.id = c.participation_id
                   JOIN project_roles AS r ON r.id = p.role_id
                  WHERE c.id = e.contribution_id)
             WHEN 1 THEN 'loan'
             WHEN 0 THEN 'investment'
           END
         WHEN 'payout' THEN
           COALESCE(
             (SELECT l.stage FROM payout_lines AS l
               WHERE l.period_id = e.period_id AND l.external_id = e.external_id AND e.external_id <> ''),
             (SELECT l.stage FROM payout_debts AS d
                JOIN payout_lines AS l ON l.id = d.payout_id
               WHERE d.project_id = e.project_id AND d.subject_id = e.subject_id
                 AND instr(e.external_id, d.id) > 0)
           )
         WHEN 'revenue' THEN 'revenue'
         WHEN 'expense' THEN 'expense'
         WHEN 'correction' THEN 'correction'
       END,
       e.amount_cents, e.summary,
       e.period_id, e.subject_id, e.contribution_id, e.external_id, e.occurred_at, e.created_by_account_id
  FROM ledger_entries AS e;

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

-- 出资流水的性质必须和那项出资所在的角色对得上：借款的角色出的钱是借款，其余的是投资款。
-- 程序写入时就是照角色取的；这里拦的是绕过程序、把借款记成投资款（或者反过来）。
CREATE TRIGGER ledger_contribution_nature_must_match_role
BEFORE INSERT ON ledger_entries
WHEN new.contribution_id IS NOT NULL
 AND (new.nature = 'loan') <> (
       (SELECT r.lends
          FROM contributions AS c
          JOIN project_participations AS p ON p.id = c.participation_id
          JOIN project_roles AS r ON r.id = p.role_id
         WHERE c.id = new.contribution_id) = 1
     )
BEGIN
  SELECT RAISE(ABORT, 'a contribution entry must carry the nature of its role: loan or investment');
END;
