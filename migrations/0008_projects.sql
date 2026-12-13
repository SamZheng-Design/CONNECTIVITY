-- 项目骨架。由 src/features/projects/repo.ts 读写。
--
-- 一个项目是某一块场地上的某一家店、或者某一场演出：引用生意库的一个模板版本，属于一个发起方主体。
-- 这一块只建骨架：项目本身、谁在里面、怎么进来、发生过什么。
-- 经营账（B06）、角色与参与（B07）、方案（B08）、合约（B09）各自另起表，都指向这里的 projects.id。
--
-- 阶段流转的规矩写在 src/domain/lifecycle 里（纯计算，可单独测）；
-- 这里只在数据库一层拦住几件绝对不能发生的事。

-- 项目。
-- stage 对应 docs/PRE-SETTING.md 第 4.1 节的阶段总表，按先后排列。
-- visibility: invite_only 仅邀请（不出现在首页项目流）；public 公开到首页。草稿一律不公开。
-- terminated_reason 只有 terminated 阶段才有值，并且必须写明原因（第 4.3 节）。
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 4 AND 24),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  summary TEXT NOT NULL CHECK (length(summary) <= 200),
  background TEXT NOT NULL CHECK (length(background) <= 2000),
  template_version_id TEXT NOT NULL REFERENCES template_versions (id),
  initiator_subject_id TEXT NOT NULL REFERENCES subjects (id),
  stage TEXT NOT NULL CHECK (
    stage IN ('draft', 'forming', 'confirming', 'funding', 'signing', 'funded', 'operating', 'closed', 'terminated')
  ),
  visibility TEXT NOT NULL CHECK (visibility IN ('invite_only', 'public')),
  terminated_reason TEXT,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  created_at TEXT NOT NULL,
  published_at TEXT,
  updated_at TEXT NOT NULL,
  -- 草稿不公开：没发布的项目不会出现在首页。
  CHECK (stage <> 'draft' OR visibility = 'invite_only'),
  -- 发布过才有发布时间；反过来也成立。
  CHECK ((stage = 'draft') = (published_at IS NULL)),
  -- 终止必须写原因，没终止就不能有原因。
  CHECK ((stage = 'terminated') = (terminated_reason IS NOT NULL))
);

CREATE INDEX projects_by_stage ON projects (stage, published_at);

CREATE INDEX projects_by_initiator ON projects (initiator_subject_id);

CREATE INDEX projects_by_template ON projects (template_version_id);

-- 成员：一个主体在一个项目里的身份。
--   initiator 发起方（建项目的那个主体，有且只有一个）
--   member    成员（已经进来的参与方）
--   applicant 申请中（提了申请，等发起方审批）
--   follower  关注（只看，不参与）
-- 一个主体在一个项目里只有一种身份：换身份就是改这一行，不是加一行。
CREATE TABLE project_members (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  role TEXT NOT NULL CHECK (role IN ('initiator', 'member', 'applicant', 'follower')),
  -- 申请时写的一句话；其余身份为空。
  note TEXT NOT NULL DEFAULT '',
  joined_at TEXT NOT NULL,
  UNIQUE (project_id, subject_id)
);

CREATE INDEX project_members_by_subject ON project_members (subject_id, role);

CREATE INDEX project_members_by_project ON project_members (project_id, role);

-- 一个项目有且只有一个发起方。
CREATE UNIQUE INDEX project_one_initiator ON project_members (project_id) WHERE role = 'initiator';

-- 邀请：发起方发出的链接。
-- code 出现在网址里（/p/:projectId/join/:code），要够长、猜不到。
-- max_uses 为 NULL 表示不限次数；expires_at 为 NULL 表示不过期。
-- revoked_at 有值即作废，之后谁也用不了。
CREATE TABLE project_invites (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  code TEXT NOT NULL UNIQUE CHECK (length(code) >= 16),
  note TEXT NOT NULL DEFAULT '',
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses >= 1),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at TEXT,
  revoked_at TEXT,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  created_at TEXT NOT NULL
);

CREATE INDEX project_invites_by_project ON project_invites (project_id);

-- 动态：项目里发生过的事。只追加，和操作记录一样。
-- 操作记录（audit_logs）是给平台看的，这里是给项目成员看的：谁在项目里做了什么。
CREATE TABLE project_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  kind TEXT NOT NULL,
  -- 做这件事的主体。系统自动产生的事件为空。
  actor_subject_id TEXT REFERENCES subjects (id),
  summary TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE INDEX project_events_by_project ON project_events (project_id, occurred_at);

CREATE TRIGGER project_events_no_update
BEFORE UPDATE ON project_events
BEGIN
  SELECT RAISE(ABORT, 'project events are append-only');
END;

CREATE TRIGGER project_events_no_delete
BEFORE DELETE ON project_events
BEGIN
  SELECT RAISE(ABORT, 'project events are append-only');
END;

-- 项目只能引用已发布的模板版本：草稿随时会变，拿它发起项目，项目的依据就是不确定的。
-- 已停用的版本可以继续用在老项目上，但新项目选不到它——这一条由业务代码判断，不在这里拦。
CREATE TRIGGER projects_template_must_be_published
BEFORE INSERT ON projects
WHEN (SELECT status FROM template_versions WHERE id = new.template_version_id) = 'draft'
BEGIN
  SELECT RAISE(ABORT, 'a project cannot reference a draft template version');
END;

-- 项目一旦终止就不再接受任何改动（第 4.3 节：终止后项目页保留，全部记录可查，不再接受任何操作）。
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
