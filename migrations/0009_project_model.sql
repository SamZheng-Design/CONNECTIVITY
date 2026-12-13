-- 项目自己的模型：量、参数、角色。由 src/features/model/repo.ts 读写。
--
-- 这一张迁移改掉了一个根上的错误。
--
-- 原先 projects.template_version_id 是 NOT NULL 的外键：一个项目必须挂在某个模板版本下面，
-- 参数和角色都住在模板里，项目只是指过去。那样做出来的不是协作平台，是连锁加盟的模板分发系统：
-- SBU 成了 SP 的父亲，项目自己没有东西。
--
-- 正确的做法是 apply 即复制（docs/PRE-SETTING.md 第 1.2 节）：
--   apply 一个已认证的 SBU → 把那一版的参数和角色抄一份进项目自己的表，并记下出处；
--   从零建一个项目       → 一条都不抄，自己添；没有 certificate。
-- 抄完之后各走各的：SBU 改版不动已有项目（R5），项目改参数也不会回头改 SBU。
--
-- 另一件事：规模的量由数据定义，不写在代码里。
-- 网球的量是场地数、教练人数；演唱会的量是场数、场馆座位、票价。
-- 原先这套词写死在 0007 的 CHECK 约束里（driver IN ('courts','hours','coaches',...)），
-- 接一门新行业就要改数据库。现在量存进 project_quantities，参数的 driver 指向量的 key。

-- 一、重建 projects：template_version_id 改为可空，并补上几列。
--
-- SQLite 改不了列的约束，只能重建。重建会连带删掉 0008 建在这张表上的索引和触发器，
-- 所以下面逐一重新建起来。四种深度里的第一档「只解决一次多方合作」要求项目能凭空建，
-- 留着 NOT NULL 的话这种项目根本插不进来。

CREATE TABLE projects_rebuilt (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 4 AND 24),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  summary TEXT NOT NULL CHECK (length(summary) <= 200),
  background TEXT NOT NULL CHECK (length(background) <= 2000),
  -- 出处：从哪一版模板抄来的。为空表示这个项目是从零建的。
  -- 这是「出处」不是「依赖」：抄完之后两边各走各的。
  template_version_id TEXT REFERENCES template_versions (id),
  initiator_subject_id TEXT NOT NULL REFERENCES subjects (id),
  stage TEXT NOT NULL CHECK (
    stage IN ('draft', 'forming', 'confirming', 'funding', 'signing', 'funded', 'operating', 'closed', 'terminated')
  ),
  visibility TEXT NOT NULL CHECK (visibility IN ('invite_only', 'public')),
  terminated_reason TEXT,
  -- 是不是认证项目。apply 已认证 SBU 的继承认证；自建的没有。
  -- 认证只说明「依据一套认证过的体系」，不是对经营结果的任何保证。
  certified INTEGER NOT NULL DEFAULT 0 CHECK (certified IN (0, 1)),
  -- 演示项目标记（第 1.6 节）。与「示意」不是一回事：
  -- 「示意」说的是某个环节是模拟的（电子签、支付），这一列说的是整个项目是演示示例。
  -- 必须在数据层标死，项目流、统计、搜索、Marketplace 都要据此与真实项目分开。
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  -- 接线级别（第 1.5 节）。一级报流水，二级归集账户，三级虚拟 SPV 受控账户。
  -- 默认一级：平台不假设每个项目都有 SPV。
  wiring_level INTEGER NOT NULL DEFAULT 1 CHECK (wiring_level IN (1, 2, 3)),
  -- recurring 按月反复结算（网球馆）；one_off 一次性结清（演唱会）。
  settlement_mode TEXT NOT NULL DEFAULT 'recurring'
    CHECK (settlement_mode IN ('recurring', 'one_off')),
  -- 一共几期。按月经营的填 12、24；一次性的填演出前后那几期。
  period_count INTEGER NOT NULL DEFAULT 1 CHECK (period_count >= 1),
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  created_at TEXT NOT NULL,
  published_at TEXT,
  updated_at TEXT NOT NULL,
  -- 没有认证的体系，就不会有认证的项目。
  CHECK (certified = 0 OR template_version_id IS NOT NULL),
  -- 草稿不公开：没发布的项目不会出现在首页。
  CHECK (stage <> 'draft' OR visibility = 'invite_only'),
  -- 发布过才有发布时间；反过来也成立。
  CHECK ((stage = 'draft') = (published_at IS NULL)),
  -- 终止必须写原因，没终止就不能有原因。
  CHECK ((stage = 'terminated') = (terminated_reason IS NOT NULL))
);

INSERT INTO projects_rebuilt (
  id, code, name, summary, background, template_version_id, initiator_subject_id,
  stage, visibility, terminated_reason, created_by_account_id, created_at, published_at, updated_at
)
SELECT
  id, code, name, summary, background, template_version_id, initiator_subject_id,
  stage, visibility, terminated_reason, created_by_account_id, created_at, published_at, updated_at
FROM projects;

DROP TABLE projects;

ALTER TABLE projects_rebuilt RENAME TO projects;

CREATE INDEX projects_by_stage ON projects (stage, published_at);

CREATE INDEX projects_by_initiator ON projects (initiator_subject_id);

CREATE INDEX projects_by_template ON projects (template_version_id);

-- 项目只能依据已发布的模板版本：草稿随时会变，拿它发起项目，项目的依据就是不确定的。
-- 不依据任何模板（从零建）是允许的，所以只在填了模板时才检查。
CREATE TRIGGER projects_template_must_be_published
BEFORE INSERT ON projects
WHEN new.template_version_id IS NOT NULL
 AND (SELECT status FROM template_versions WHERE id = new.template_version_id) = 'draft'
BEGIN
  SELECT RAISE(ABORT, 'a project cannot reference a draft template version');
END;

-- 项目一旦终止就不再接受任何改动（第 4.3 节）。
CREATE TRIGGER projects_terminated_is_final
BEFORE UPDATE ON projects
WHEN old.stage = 'terminated'
BEGIN
  SELECT RAISE(ABORT, 'a terminated project is final');
END;

-- 项目不能删：它的记录要比它活得久，终止了也保留。
CREATE TRIGGER projects_no_delete
BEFORE DELETE ON projects
BEGIN
  SELECT RAISE(ABORT, 'projects are never deleted');
END;

-- 二、量：这个项目用什么来描述规模。
--
-- key 是机器用的标识（courts、shows、seatsPerShow），label 是人看的叫法。
-- 平台不预设有哪些量：网球的项目建网球的量，演唱会的项目建演唱会的量。
-- 这是「接一门新行业要不要改代码」的分界线。
CREATE TABLE project_quantities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  key TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 40),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
  unit TEXT NOT NULL DEFAULT '',
  -- 基准值：参数上的金额是在这个规模下填的。
  base_value REAL NOT NULL,
  -- 当前值：拉参数试算时动的就是它。
  current_value REAL NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, key)
);

CREATE INDEX project_quantities_by_project ON project_quantities (project_id, position);

-- 三、参数：这个项目的经营账由哪些数构成。
--
-- flow 是它在账上的位置（收入、成本、一次性投入、备注）——模板原先没有这一项，
-- 只有一堆标了来源的数字，算不出任何指标。
-- driver 指向 project_quantities.key，不再是写死的枚举；为空表示不随规模变。
-- origin 记它和抄来那一版的关系，用来显示「标准假设 → 本案」的差异（R10）。
CREATE TABLE project_parameters (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  position INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  flow TEXT NOT NULL CHECK (flow IN ('revenue', 'cost', 'investment', 'info')),
  amount_cents INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT '',
  -- 来源。标着 todo 的不当作零，页面上写「待补」（R10）。
  source TEXT NOT NULL CHECK (source IN ('fact', 'reference', 'assumption', 'todo')),
  -- 跟着哪个量变。为空表示不随规模变。
  driver TEXT,
  -- 发生在第几期。为空表示每期都发生。
  period INTEGER CHECK (period IS NULL OR period >= 0),
  -- 和抄来那一版的关系。自建项目一律是 added。
  origin TEXT NOT NULL DEFAULT 'added' CHECK (origin IN ('inherited', 'modified', 'added')),
  -- 抄过来时那一版的原值，用来显示改了多少。没抄过来的为空。
  origin_amount_cents INTEGER,
  note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX project_parameters_by_project ON project_parameters (project_id, position);

-- 四、角色：这个项目有哪几方，各自什么条款。
--
-- 条款只存在于角色上（R1），所以这张表不出现任何主体编号。
-- 谁承担这个角色是 project_participations 的事（B07），两件事分开。
-- 这样才接得住「线下谈好 → 管理人填条款出合同 → 对方再注册签字」这条真实路径：
-- 角色可以先于人存在。
CREATE TABLE project_roles (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  position INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  category TEXT NOT NULL CHECK (category IN ('capital', 'labor', 'resource', 'coordination')),
  -- 在哪一段结算。cost 在算出可分配现金之前（房东、教练、艺人）；distribution 从可分配现金里分。
  stage TEXT NOT NULL CHECK (stage IN ('cost', 'distribution')),
  -- 怎么拿钱。fixed 固定金额；share_of_base 按基数的千分数；residual 分剩下的。
  reward TEXT NOT NULL CHECK (reward IN ('fixed', 'share_of_base', 'residual')),
  amount_cents INTEGER,
  per_mille INTEGER CHECK (per_mille IS NULL OR per_mille >= 0),
  base TEXT CHECK (base IS NULL OR base IN ('revenue', 'profit', 'distributable')),
  weight INTEGER CHECK (weight IS NULL OR weight >= 0),
  priority INTEGER NOT NULL DEFAULT 30 CHECK (priority >= 0),
  contribution TEXT NOT NULL DEFAULT '',
  benefit TEXT NOT NULL DEFAULT '',
  basis TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'added' CHECK (origin IN ('inherited', 'modified', 'added')),
  -- 三种收益形式各自要配齐自己的那一项，不能漏填。
  CHECK (reward <> 'fixed' OR amount_cents IS NOT NULL),
  CHECK (reward <> 'share_of_base' OR per_mille IS NOT NULL)
);

CREATE INDEX project_roles_by_project ON project_roles (project_id, stage, priority, position);
