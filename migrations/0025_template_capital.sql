-- 模板带上三类投资权益：默认角色的一份带什么，模板的债权条款和收入分成条款。
-- 由 src/features/library/repo.ts 读写。规则见 docs/PRE-SETTING.md 第 4.5 节；
-- 项目那一侧是 0024_capital_rights.sql，两边的列名、取值范围、约束都相同，套用时原样抄过去。
--
-- 一、默认角色的一份带着什么。和 project_roles 的三列是同一个意思。
-- 已有的角色三项都记 0：模板没给，由发起方在项目里定。已发布的版本从此就是「没给」，
-- 不回头替它们猜——发布过的版本内容不能改（0006、0021 的触发器钉着）。

ALTER TABLE template_roles ADD COLUMN lends INTEGER NOT NULL DEFAULT 0 CHECK (lends IN (0, 1));

ALTER TABLE template_roles ADD COLUMN share_units INTEGER NOT NULL DEFAULT 0
  CHECK (share_units BETWEEN 0 AND 9999);

ALTER TABLE template_roles ADD COLUMN equity_units INTEGER NOT NULL DEFAULT 0
  CHECK (
    equity_units BETWEEN 0 AND 9999
    AND (lends = 0 OR (share_units = 0 AND equity_units = 0))
  );

-- 二、模板一级的两组条款。一个版本一行，所以债权、收入分成各最多一组。
--
-- 不加在 template_versions 上：那张表「发布之后哪几列不能动」是逐列写在触发器里的
-- （0006 的 template_versions_frozen_after_publish），往里加列就得重写那个触发器。
-- 单独一张表，照参数、角色的办法钉：只有草稿能增、改、删。
CREATE TABLE template_capital_terms (
  template_version_id TEXT PRIMARY KEY REFERENCES template_versions (id),
  debt_rate_bp INTEGER CHECK (debt_rate_bp IS NULL OR debt_rate_bp BETWEEN 0 AND 1000000),
  debt_periods_per_year INTEGER
    CHECK (debt_periods_per_year IS NULL OR debt_periods_per_year BETWEEN 1 AND 1200),
  debt_periods INTEGER CHECK (debt_periods IS NULL OR debt_periods BETWEEN 1 AND 1200),
  debt_method TEXT CHECK (debt_method IS NULL OR debt_method IN ('bullet', 'equal_principal')),
  share_per_mille INTEGER CHECK (share_per_mille IS NULL OR share_per_mille BETWEEN 0 AND 1000),
  share_total_units INTEGER CHECK (share_total_units IS NULL OR share_total_units >= 1),
  CHECK (
    (debt_rate_bp IS NULL) = (debt_periods_per_year IS NULL)
    AND (debt_rate_bp IS NULL) = (debt_periods IS NULL)
    AND (debt_rate_bp IS NULL) = (debt_method IS NULL)
  ),
  CHECK ((share_per_mille IS NULL) = (share_total_units IS NULL))
);

CREATE TRIGGER template_capital_terms_draft_only_insert
BEFORE INSERT ON template_capital_terms
WHEN (SELECT status FROM template_versions WHERE id = new.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_capital_terms_draft_only_update
BEFORE UPDATE ON template_capital_terms
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

-- 草稿可以丢弃，丢弃时这一行跟着删；发布之后删不掉。
CREATE TRIGGER template_capital_terms_draft_only_delete
BEFORE DELETE ON template_capital_terms
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;
