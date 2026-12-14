-- 积木 B07：谁承担了哪个角色。
--
-- 为什么单独一张表，不并进 project_roles：
--
--   条款只挂在角色上（R1）。角色是「房东这一方按什么条件拿钱」，
--   和「哪家公司当这个房东」是两件事。并在一起会出两个问题：
--     一、角色就没法先于人存在了。而真实路径恰恰是条款先定——
--        线下谈好 → 管理人填条款出合同 → 对方再注册登录签字。
--     二、同一个角色由几方分担就写不下（R2）。
--
-- 一个主体兼几个角色，在这里就是几行，各自分开算、分开出合同、
-- 分账单上分开列（R3）。所以唯一约束是 (role_id, subject_id)，
-- 不是 (project_id, subject_id)——房东同时当投资人是允许的，而且必须分开记。

CREATE TABLE project_participations (
  id TEXT PRIMARY KEY,
  -- 冗余存一份项目编号。角色本来就带着项目，但查「这个人在这个项目里承担了什么」
  -- 要是每次都绕一圈 join 角色表，读起来累，索引也不好建。
  project_id TEXT NOT NULL REFERENCES projects (id),
  role_id TEXT NOT NULL REFERENCES project_roles (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  -- 承担的份数。两方各担一半就是 1 和 1；按出资额分就填出资额。
  -- 同一角色内按份数线性换算（R2），所以必须是正数：担 0 份等于没承担，
  -- 那种情况应该把这一行删掉，而不是留一行 0。
  units INTEGER NOT NULL DEFAULT 1 CHECK (units > 0),
  -- 这一方是怎么进来的，写给人看，例如「线下谈定，2026-12-01 口头确认」。
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  created_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 同一个主体在同一个角色上只占一行。要改份数就改这一行，不另开一行。
  UNIQUE (role_id, subject_id)
);

-- 「这个项目有哪些人承担了角色」：项目页·角色与分配要用。
CREATE INDEX project_participations_by_project ON project_participations (project_id, role_id);

-- 「我在哪些项目里承担了角色」：个人主页「我的权益」要用（B12）。
CREATE INDEX project_participations_by_subject ON project_participations (subject_id, project_id);

-- 角色和参与必须属于同一个项目。
-- 冗余字段的代价就是可能对不上，所以用触发器把它钉死，不靠调用方自觉。
CREATE TRIGGER participation_role_must_match_project
BEFORE INSERT ON project_participations
WHEN (SELECT project_id FROM project_roles WHERE id = new.role_id) <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'a participation must belong to the same project as its role');
END;

-- 终止的项目不能再添人。
CREATE TRIGGER participation_project_must_be_live
BEFORE INSERT ON project_participations
WHEN (SELECT stage FROM projects WHERE id = new.project_id) = 'terminated'
BEGIN
  SELECT RAISE(ABORT, 'a terminated project cannot take new participations');
END;
