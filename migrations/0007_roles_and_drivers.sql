-- 生意库的三处扩充。起因：网球 BU 的真实财务模型（四份 Excel）接进来时，发现 0006 的结构装不下三件事。
--
-- 一、项目的每一方都是角色，不只是投资人。
--     原先房东的租金、教练的课时费、店长的工资都只是“成本里的一行数字”，没有条款、没有对手方、签不了约。
--     实际上它们都是一方当事人：房东在平台上签租约，每月从项目账户收租；教练按课时分成；店长拿固定工资。
--     租金是可以谈的——谈的时候房东、投资人、发起方同时在场，改一个数，各方的账一起变。
--     所以角色分两段结算（stage）：
--       cost         在算出可分配收入之前结算。房东、教练、员工。
--       distribution 从可分配收入里分。投资人、发起方。
--     两段加起来等于营业收入，不多不少（核心规则 R7）。
--
-- 二、角色的钱按什么算（basis），以及谁先拿（priority，核心规则 D8 的分配顺序）。
--
-- 三、经营账的参数是有驱动的：前台两人是“随营业时长”变，维护费是“随场地数”变，店长工资不随规模变。
--     没有驱动，发起项目时改一个场地数，成本不会跟着动，B06 的试算就无从谈起。

-- 结算模式：recurring 按月反复结算（网球馆这类长期经营）；one_off 一次性结清（演唱会这类单次项目）。
-- 已有的版本都是按月结算。
ALTER TABLE template_versions ADD COLUMN settlement_mode TEXT NOT NULL DEFAULT 'recurring'
  CHECK (settlement_mode IN ('recurring', 'one_off'));

-- 参数的数量驱动：改了场地数、营业时长、教练人数之后，哪些参数跟着变。
--   none     不随规模变（店长工资、系统年费）
--   courts   随场地数（维护费、面层造价）
--   hours    随营业时长（前台、场务、基础电费）
--   coaches  随教练人数（教练底薪）
--   area     随租赁面积（场地租金）
--   revenue  随营业收入（平台手续费）
--   volume   随业务量（电费按占用场时、耗材按课时）
ALTER TABLE template_parameters ADD COLUMN driver TEXT NOT NULL DEFAULT 'none'
  CHECK (driver IN ('none', 'courts', 'hours', 'coaches', 'area', 'revenue', 'volume'));

-- 角色在哪一段结算。cost 在可分配收入之前；distribution 从可分配收入里分。
ALTER TABLE template_roles ADD COLUMN stage TEXT NOT NULL DEFAULT 'distribution'
  CHECK (stage IN ('cost', 'distribution'));

-- 分配顺序。小的先拿。docs/PRE-SETTING.md 第 13 节 D8 的模板默认：
-- 固定报酬 10、债权 20、收入分成 30、股权 40。成本段的角色一律排在分配段之前。
ALTER TABLE template_roles ADD COLUMN priority INTEGER NOT NULL DEFAULT 30 CHECK (priority >= 0);

-- 这个角色的钱按什么算。写给人看的一句话，例如：
--   “每月固定 129,600 元”“课时 × 课时单价 × 60%”“分成基数 × 比例，回本前 4.92%、回本后 1.45% 永续”。
-- 真正的计算在 B06、B07 的引擎里；这里是模板给的默认口径。
ALTER TABLE template_roles ADD COLUMN basis TEXT NOT NULL DEFAULT '';
