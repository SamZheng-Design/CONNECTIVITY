-- 生意库：Sector、BU、SBU 三层目录，以及每个 SBU 的模板版本。
-- 由 src/features/library/repo.ts 读写。站点上只有运营后台的模板管理能写，前台只读。
--
-- 三层目录按 slug 组成网址：/library/<sector>/<bu>，SBU 页用编号。
-- 模板版本只增不改（docs/PRE-SETTING.md 第 2.8 节 O1）：
--   草稿可以改；一经发布，内容就固定下来，要改只能基于它另起一版。
--   旧项目引用的是某一个版本，不会因为出了新版本而变。
-- 这条规矩由本文件末尾的触发器在数据库一层拦住，不只靠业务代码自觉。

-- 行业大类。
CREATE TABLE sectors (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*'),
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 一类生意，属于一个 Sector。slug 在同一个 Sector 下不重复。
CREATE TABLE business_units (
  id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL REFERENCES sectors (id),
  slug TEXT NOT NULL CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*'),
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (sector_id, slug)
);

CREATE INDEX business_units_by_sector ON business_units (sector_id, position);

-- 具体店型，属于一个 BU。
CREATE TABLE sbus (
  id TEXT PRIMARY KEY,
  bu_id TEXT NOT NULL REFERENCES business_units (id),
  slug TEXT NOT NULL CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*'),
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (bu_id, slug)
);

CREATE INDEX sbus_by_bu ON sbus (bu_id, position);

-- 模板版本：一个 SBU 的建议经营账参数和默认角色，成套地出一版。
-- version 从 1 开始，同一个 SBU 下递增。
-- status: draft 草稿，还能改；published 已发布，内容固定；retired 已停用，不再给新项目用，老项目照旧。
CREATE TABLE template_versions (
  id TEXT PRIMARY KEY,
  sbu_id TEXT NOT NULL REFERENCES sbus (id),
  version INTEGER NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
  summary TEXT NOT NULL,
  note TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  created_at TEXT NOT NULL,
  published_at TEXT,
  retired_at TEXT,
  UNIQUE (sbu_id, version),
  CHECK ((status = 'draft') = (published_at IS NULL)),
  CHECK ((status = 'retired') = (retired_at IS NOT NULL))
);

CREATE INDEX template_versions_by_sbu ON template_versions (sbu_id, version);

-- 同一个 SBU 同一时间只有一份草稿：避免两份草稿各改一半。
CREATE UNIQUE INDEX template_versions_one_draft_per_sbu ON template_versions (sbu_id) WHERE status = 'draft';

-- 建议经营账参数。每一项标明来源（核心规则 R10）：
--   fact 事实、reference 外部参考、assumption 假设、todo 待补。待补的不当作零，页面上写“待补”。
-- 金额一律按整数“分”存（核心规则 R7），存在 amount_cents 里；其余形式存在 value_text 里。
CREATE TABLE template_parameters (
  id TEXT PRIMARY KEY,
  template_version_id TEXT NOT NULL REFERENCES template_versions (id),
  position INTEGER NOT NULL,
  label TEXT NOT NULL,
  value_kind TEXT NOT NULL CHECK (value_kind IN ('money', 'percent', 'count', 'text')),
  amount_cents INTEGER,
  value_text TEXT,
  unit TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('fact', 'reference', 'assumption', 'todo')),
  CHECK ((value_kind = 'money') = (amount_cents IS NOT NULL)),
  CHECK ((value_kind = 'money') = (value_text IS NULL))
);

CREATE INDEX template_parameters_by_version ON template_parameters (template_version_id, position);

-- 默认角色及条款。category 是角色类别，reward 是收益形式（docs/PRE-SETTING.md 第 13 节 D7 的四种）。
CREATE TABLE template_roles (
  id TEXT PRIMARY KEY,
  template_version_id TEXT NOT NULL REFERENCES template_versions (id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('capital', 'labor', 'resource', 'coordination')),
  reward TEXT NOT NULL CHECK (reward IN ('fixed', 'revenue_share', 'debt', 'equity')),
  contribution TEXT NOT NULL,
  benefit TEXT NOT NULL
);

CREATE INDEX template_roles_by_version ON template_roles (template_version_id, position);

-- 下面六个触发器把“模板版本只增不改”这条规矩钉死在数据库里。

-- 已发布或已停用的版本，内容不能再改；只有状态和两个时间戳可以动（发布、停用）。
CREATE TRIGGER template_versions_frozen_after_publish
BEFORE UPDATE ON template_versions
WHEN old.status <> 'draft'
 AND (new.sbu_id <> old.sbu_id
   OR new.version <> old.version
   OR new.summary <> old.summary
   OR new.note <> old.note
   OR new.created_by_account_id <> old.created_by_account_id
   OR new.created_at <> old.created_at)
BEGIN
  SELECT RAISE(ABORT, 'published template version is immutable');
END;

-- 发布之后不能退回草稿，停用之后不能复活。
CREATE TRIGGER template_versions_status_forward_only
BEFORE UPDATE OF status ON template_versions
WHEN (old.status = 'published' AND new.status NOT IN ('published', 'retired'))
  OR (old.status = 'retired' AND new.status <> 'retired')
BEGIN
  SELECT RAISE(ABORT, 'template version status moves forward only');
END;

-- 发布过的版本不能删：旧项目引用着它。草稿可以丢弃，因为还没有谁引用它。
CREATE TRIGGER template_versions_no_delete_after_publish
BEFORE DELETE ON template_versions
WHEN old.status <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'published template versions are never deleted');
END;

-- 参数和角色只能挂在草稿上：发布之后增、改、删一律拒绝。
CREATE TRIGGER template_parameters_draft_only_insert
BEFORE INSERT ON template_parameters
WHEN (SELECT status FROM template_versions WHERE id = new.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_parameters_draft_only_delete
BEFORE DELETE ON template_parameters
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_roles_draft_only_insert
BEFORE INSERT ON template_roles
WHEN (SELECT status FROM template_versions WHERE id = new.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;

CREATE TRIGGER template_roles_draft_only_delete
BEFORE DELETE ON template_roles
WHEN (SELECT status FROM template_versions WHERE id = old.template_version_id) <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'template content changes only while draft');
END;
