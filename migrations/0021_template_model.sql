-- 生意库模板补全：让「从生意库选一个模型发起项目」这条主线走得通（docs/WORKFLOW.md DR-049）。
--
-- 起因：造演示数据时把「后台建模板 → 发布 → 发起项目 → 套用」实际走了一遍，断了五处。
-- 其中三处出在模板的表结构上，这个文件修的就是这三处：
--
-- 一、模板里写死了网球的词。
--     参数「跟着什么变」原先是 CHECK 枚举：courts、hours、coaches、area……
--     演唱会的「场次」填不进去。这违反第 1.1.1 节：业务词汇是数据，不是代码；
--     接一门新行业的生意要改代码，就还不是平台。
--     改法：模板自己定义规模项（template_quantities），参数的 driver 指向这一版里某个规模项的 key。
--     和项目那一侧（project_quantities，0009）是同一个做法，所以套用时可以原样抄过去。
--
-- 二、模板没存「这一项算在哪」。
--     套用时只好一律当成本，票房收入也被算成了成本。
--     改法：参数多一列 flow（收入、成本、一次性投入、备注），和项目那一侧取值相同；
--     再多一列 period（发生在第几期，为空表示每期都发生），一次性结清的生意要用。
--
-- 三、模板的角色只有一句文字说明，没有数。
--     套用过去固定报酬是 0 元。
--     改法：角色多四列——金额、千分数、分成基数、权重。可以不填：不填表示模板不给默认值，
--     由发起方自己定。

-- 规模项：这一版模板用什么描述规模。key 在同一版里唯一，参数靠它找到自己跟着谁变。
-- key 的写法与项目那一侧一致：小写字母开头，后面接小写字母和数字，2 到 24 位。
CREATE TABLE template_quantities (
  id TEXT PRIMARY KEY,
  template_version_id TEXT NOT NULL REFERENCES template_versions (id),
  position INTEGER NOT NULL,
  key TEXT NOT NULL CHECK (
    length(key) BETWEEN 2 AND 24 AND key GLOB '[a-z]*' AND key NOT GLOB '*[^a-z0-9]*'
  ),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 20),
  unit TEXT NOT NULL DEFAULT '',
  -- 基准规模：参数上的金额是在这个规模下填的。
  value REAL NOT NULL CHECK (value >= 0),
  UNIQUE (template_version_id, key)
);

CREATE INDEX template_quantities_by_version ON template_quantities (template_version_id, position);

-- 参数表要重建：SQLite 去不掉一列上的 CHECK，只能建新表、搬数据、换名字。
-- 搬的时候：
--   driver 一律清空（不随规模变）。原先那几个词（courts、hours……）在旧版本里并不指向任何规模项：
--   模板那时没有规模项这张表，套用时它们本来就不起作用。留着只会让页面显示一个不存在的依赖。
--   flow 金额一律记成本——这正是套用时原先的做法，所以旧版本的行为不变；
--   金额之外的形式（百分比、数量、文字）记备注：它们本来就不参与计算。
CREATE TABLE template_parameters_rebuilt (
  id TEXT PRIMARY KEY,
  template_version_id TEXT NOT NULL REFERENCES template_versions (id),
  position INTEGER NOT NULL,
  label TEXT NOT NULL,
  value_kind TEXT NOT NULL CHECK (value_kind IN ('money', 'percent', 'count', 'text')),
  amount_cents INTEGER,
  value_text TEXT,
  unit TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('fact', 'reference', 'assumption', 'todo')),
  -- 在账上算什么。取值与 project_parameters.flow 相同。
  flow TEXT NOT NULL CHECK (flow IN ('revenue', 'cost', 'investment', 'info')),
  -- 跟着哪个规模项变：写这一版里某个规模项的 key。为空表示不随规模变。
  driver TEXT,
  -- 发生在第几期。为空表示每期都发生。
  period INTEGER CHECK (period IS NULL OR period >= 0),
  CHECK ((value_kind = 'money') = (amount_cents IS NOT NULL)),
  CHECK ((value_kind = 'money') = (value_text IS NULL)),
  -- 只有金额参与计算。百分比、数量、文字只能是备注，免得一段文字被当成 0 元算进账里。
  CHECK (value_kind = 'money' OR flow = 'info')
);

INSERT INTO template_parameters_rebuilt
  (id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source,
   flow, driver, period)
SELECT
  id, template_version_id, position, label, value_kind, amount_cents, value_text, unit, source,
  CASE WHEN value_kind = 'money' THEN 'cost' ELSE 'info' END,
  NULL,
  NULL
FROM template_parameters;

DROP TABLE template_parameters;

ALTER TABLE template_parameters_rebuilt RENAME TO template_parameters;

CREATE INDEX template_parameters_by_version ON template_parameters (template_version_id, position);

-- 角色的数。四列都可以为空：为空表示模板不给默认值。
--   amount_cents 固定报酬、债权用：每期（或整个项目）拿多少，整数分。
--   per_mille    收入分成用：千分数。5% 写成 50。
--   base         收入分成用：按哪个基数算。
--   weight       股权用：分剩下的那部分时的权重。
ALTER TABLE template_roles ADD COLUMN amount_cents INTEGER CHECK (amount_cents IS NULL OR amount_cents >= 0);

ALTER TABLE template_roles ADD COLUMN per_mille INTEGER
  CHECK (per_mille IS NULL OR per_mille BETWEEN 0 AND 1000);

ALTER TABLE template_roles ADD COLUMN base TEXT
  CHECK (base IS NULL OR base IN ('revenue', 'profit', 'distributable'));

ALTER TABLE template_roles ADD COLUMN weight INTEGER CHECK (weight IS NULL OR weight >= 0);

-- 「模板版本只增不改」的触发器。参数表重建时原来那两个跟着表一起没了，这里补回来；
-- 规模项是新表，同样要钉上。
--
-- 另外补上「改」这一路：0006 只拦了增和删，没拦改。那时模板里没有数，改一句文字说明无伤大雅；
-- 现在模板带着金额和比例，发布之后被人改掉一个数，已经照它发起的项目就对不上出处了。
CREATE TRIGGER template_parameters_draft_only_insert
BEFORE INSERT ON template_parameters
WHEN (SELECT status FROM template_versions WHERE id = new.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_parameters_draft_only_update
BEFORE UPDATE ON template_parameters
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_parameters_draft_only_delete
BEFORE DELETE ON template_parameters
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_quantities_draft_only_insert
BEFORE INSERT ON template_quantities
WHEN (SELECT status FROM template_versions WHERE id = new.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_quantities_draft_only_update
BEFORE UPDATE ON template_quantities
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_quantities_draft_only_delete
BEFORE DELETE ON template_quantities
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_roles_draft_only_update
BEFORE UPDATE ON template_roles
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

-- 参数指着的规模项必须在这一版里。业务代码的插入语句已经带着这个条件，这里是兜底：
-- 指向一个不存在的规模项，套用之后这一项就悄悄变成「不随规模变」，账算错了还看不出来。
CREATE TRIGGER template_parameters_driver_must_exist
BEFORE INSERT ON template_parameters
WHEN new.driver IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM template_quantities
    WHERE template_version_id = new.template_version_id AND key = new.driver)
BEGIN
  SELECT RAISE(ABORT, 'a template parameter must follow a quantity of the same version');
END;

-- 反过来：还有参数跟着它变的规模项删不掉。
CREATE TRIGGER template_quantities_in_use_no_delete
BEFORE DELETE ON template_quantities
WHEN EXISTS (
   SELECT 1 FROM template_parameters
    WHERE template_version_id = old.template_version_id AND driver = old.key)
BEGIN
  SELECT RAISE(ABORT, 'a template quantity still followed by parameters cannot be deleted');
END;

-- 项目记下「照哪一版套用的」时，那一版不能是草稿。
-- 0009 只在新建项目时拦了这一条；现在套用会回头改这一列，改的时候同样要拦。
CREATE TRIGGER projects_template_must_be_published_on_update
BEFORE UPDATE OF template_version_id ON projects
WHEN new.template_version_id IS NOT NULL
 AND (SELECT status FROM template_versions WHERE id = new.template_version_id) = 'draft'
BEGIN
  SELECT RAISE(ABORT, 'a project cannot reference a draft template version');
END;
