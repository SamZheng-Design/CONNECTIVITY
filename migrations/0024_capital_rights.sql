-- 三类投资权益的数据：角色的一份带什么权益，项目的债权条款和收入分成条款。
-- 由 src/features/model/repo.ts 读写。规则见 docs/PRE-SETTING.md 第 4.5 节，
-- 决策见 docs/WORKFLOW.md DR-052 到 DR-056；算法在 src/domain/terms/rights.ts。
--
-- 这一张迁移只放数据，不改结算：结算现在用的还是角色上原来那几列
-- （reward、amount_cents、per_mille、weight）。新旧两套并存到结算切换的那一步为止。
--
-- 一、角色的一份带着什么。
--   lends         这个角色出的钱是借给项目的：照项目的债权条款还本付息。
--   share_units   每一份带几份收入分成。0 就是不带。
--   equity_units  每一份带几股。0 就是不带。
-- 三项都是 0 的就是不参与分配的角色：场地、人工这些拿成本的。
--
-- 债权不和另外两类合在同一份里（DR-056）：借的钱要还，买股权和分成的钱不退，
-- 各种投资方式各有各的协议。这一条写成 CHECK，页面漏拦时数据库兜着。
--
-- 拿固定报酬的角色也可以带权益：运营团队每月拿管理费，同时以劳务入股，是常见的安排。
-- 所以这里不按结算的段限制。
--
-- 已有的角色三项都记 0，不按原来的收益形式猜：
-- 原来的「分剩下的」是整个角色一个权重、角色内再按份数分；新的是每一份带几股。
-- 两种算法换算要知道每个人认了几份，迁移里猜不出来，猜错了就是有人的持股比例不对。

ALTER TABLE project_roles ADD COLUMN lends INTEGER NOT NULL DEFAULT 0 CHECK (lends IN (0, 1));

ALTER TABLE project_roles ADD COLUMN share_units INTEGER NOT NULL DEFAULT 0
  CHECK (share_units BETWEEN 0 AND 9999);

ALTER TABLE project_roles ADD COLUMN equity_units INTEGER NOT NULL DEFAULT 0
  CHECK (
    equity_units BETWEEN 0 AND 9999
    AND (lends = 0 OR (share_units = 0 AND equity_units = 0))
  );

-- 二、项目一级的两组条款。
--
-- 一个项目一行，所以债权、收入分成各最多一组条款：同一类的投资人条款必然一致，
-- 没有地方给其中一个人单开条件（R1、R2）。股权没有条款，每一股都一样。
-- 没有哪一类，那一组就整组为空。
--
--   debt_rate_bp           年利率，万分数。8% 写成 800。
--   debt_periods_per_year  一年折合几期。按月结算是 12。
--   debt_periods           分几期还完。
--   debt_method            bullet 按期付息、到期还本；equal_principal 等额本金。
--   share_per_mille        全部认满时，合计分可分配收入的千分之几。
--   share_total_units      收入分成一共多少份。没认满时只分认掉的那几份对应的比例。
--
-- 取值范围和 src/domain/terms/capital.ts 里引擎接受的范围相同：
-- 存得进来的条款，引擎一定算得了。
CREATE TABLE project_capital_terms (
  project_id TEXT PRIMARY KEY REFERENCES projects (id),
  debt_rate_bp INTEGER CHECK (debt_rate_bp IS NULL OR debt_rate_bp BETWEEN 0 AND 1000000),
  debt_periods_per_year INTEGER
    CHECK (debt_periods_per_year IS NULL OR debt_periods_per_year BETWEEN 1 AND 1200),
  debt_periods INTEGER CHECK (debt_periods IS NULL OR debt_periods BETWEEN 1 AND 1200),
  debt_method TEXT CHECK (debt_method IS NULL OR debt_method IN ('bullet', 'equal_principal')),
  share_per_mille INTEGER CHECK (share_per_mille IS NULL OR share_per_mille BETWEEN 0 AND 1000),
  share_total_units INTEGER CHECK (share_total_units IS NULL OR share_total_units >= 1),
  updated_at TEXT NOT NULL,
  -- 债权的四项同有同无：只填了利率、没填期数的条款算不出还款计划。
  CHECK (
    (debt_rate_bp IS NULL) = (debt_periods_per_year IS NULL)
    AND (debt_rate_bp IS NULL) = (debt_periods IS NULL)
    AND (debt_rate_bp IS NULL) = (debt_method IS NULL)
  ),
  -- 收入分成的两项同有同无。
  CHECK ((share_per_mille IS NULL) = (share_total_units IS NULL))
);

-- 条款跟着项目走。项目不删（0009 的 projects_no_delete），它的条款也不删：
-- 不要哪一类，是把那一组清空，这一行留着。
CREATE TRIGGER capital_terms_no_delete
BEFORE DELETE ON project_capital_terms
BEGIN
  SELECT RAISE(ABORT, 'capital terms are cleared, never deleted');
END;
