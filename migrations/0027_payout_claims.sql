-- 分账行记下：凭什么拿钱、其中本金多少、持股对应多少（docs/PRE-SETTING.md 第 4.5 节，DR-059、DR-060）。
--
-- 结算切到三类投资权益之后，一行分账要多说三件事：
--
--   claim            凭什么拿钱：cost 经营成本；debt 债权的本息；share 收入分成；equity 只持股，这一期不付。
--                    为空的是切换之前照旧算法算的分账，那些行照它所在的段（stage）来读。
--   principal_cents  债权那一行里本金是多少，其余是利息。台账上两种钱分开记。别的行是 0。
--   equity_cents     本期归股东的结果里，按这一方的持股对应多少。亏的那一期是负数；不持股的为空。
--                    **这个数不付**，它留在项目里；但本人要确认（DR-060）。
--
-- 只加列，不重建表：已付的分账行改不了（payout_paid_is_final），所以旧行不回填，三项都是「没有」。
-- 线上还没有数据；本机的演示数据会按新规则重造。
--
-- 由谁读写：src/features/settlement（核算时写，页面和执行分配时读）。

ALTER TABLE payout_lines ADD COLUMN claim TEXT
  CHECK (claim IS NULL OR claim IN ('cost', 'debt', 'share', 'equity'));

ALTER TABLE payout_lines ADD COLUMN principal_cents INTEGER NOT NULL DEFAULT 0
  CHECK (
    principal_cents BETWEEN 0 AND amount_cents
    AND (principal_cents = 0 OR (claim IS NOT NULL AND claim = 'debt'))
  );

ALTER TABLE payout_lines ADD COLUMN equity_cents INTEGER
  -- 只持股的那一行这一期不付，而且必须写明持股对应多少。
  CHECK (claim IS NULL OR claim <> 'equity' OR (amount_cents = 0 AND equity_cents IS NOT NULL));

-- 这三项和应得的金额一样，是各方看着点头的数：核算之后改不了。数变了就退回重算。
CREATE TRIGGER payout_claim_frozen
BEFORE UPDATE ON payout_lines
WHEN new.claim IS NOT old.claim
  OR new.principal_cents <> old.principal_cents
  OR new.equity_cents IS NOT old.equity_cents
BEGIN
  SELECT RAISE(ABORT, 'a payout claim cannot be changed; recompute the period instead');
END;

-- 一期算出来的两个数，页面上和经营结余分开显示（R9）：
--   distributable_cents  可分配收入 = 经营结余 − 旧欠 − 当期应还的债务本息，小于零按零算
--   to_equity_cents      本期归股东的结果，亏了是负数。留在项目里，不在这一期付
-- 还没核算的、以及切换之前算的各期为空。
ALTER TABLE settlement_periods ADD COLUMN distributable_cents INTEGER;

ALTER TABLE settlement_periods ADD COLUMN to_equity_cents INTEGER;
