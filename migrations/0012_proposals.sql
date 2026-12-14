-- 方案版本与确认记录（B08）。
--
-- 方案版本是「把谈定的条件定格成一个版本」：发布那一刻，把经营账、角色条款、
-- 各方参与整份抄成一个快照。核心规则 R5：**一经发布不可修改，要改就出新版本。**
--
-- 为什么存成一整份 JSON 快照，而不是外键指回那几张表：
--   指回去的话，发起方第二天改一个参数，上个月大家确认过的那一版就跟着变了。
--   「他确认的到底是哪一版」这个问题就永远说不清。
--   快照一旦落下来就冻住，和项目当前的数字各走各的——
--   这跟「apply 一个模型是抄一份进来」是同一条道理。
CREATE TABLE proposal_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  -- 第几版。从 1 开始，同一个项目里不重复。
  version INTEGER NOT NULL CHECK (version >= 1),
  -- 这一版和上一版比改了什么，写给要确认的人看。
  summary TEXT NOT NULL DEFAULT '' CHECK (length(summary) <= 500),
  -- 快照本身：发布那一刻的两本账和各方条款，整份 JSON。
  content TEXT NOT NULL,
  -- published 当前在用的那一版；superseded 已被新版本顶掉。
  status TEXT NOT NULL CHECK (status IN ('published', 'superseded')),
  published_at TEXT NOT NULL,
  published_by_subject_id TEXT NOT NULL REFERENCES subjects (id),
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  UNIQUE (project_id, version)
);

CREATE INDEX proposal_versions_by_project ON proposal_versions (project_id, version DESC);

-- R5 的前半句：一经发布不可修改。
-- 只允许把 status 从 published 改成 superseded（出新版本时顶掉旧版本），
-- 其余任何一列都不许动。
CREATE TRIGGER proposal_versions_frozen
BEFORE UPDATE ON proposal_versions
WHEN old.content <> new.content
  OR old.version <> new.version
  OR old.summary <> new.summary
  OR old.project_id <> new.project_id
  OR old.published_at <> new.published_at
  OR new.status <> 'superseded'
BEGIN
  SELECT RAISE(ABORT, 'a published proposal version cannot be changed; publish a new version instead');
END;

-- 发布过的版本删不掉：确认记录指着它，而且「当时确认的是什么」必须一直查得到。
CREATE TRIGGER proposal_versions_no_delete
BEFORE DELETE ON proposal_versions
BEGIN
  SELECT RAISE(ABORT, 'a published proposal version cannot be deleted');
END;

-- 双确认：每个成员对一个版本分别确认「认可事」和「认可利」。
--
--   work     认可事：这门生意这么做，我认。看的是经营账——规模、收支、可分配现金。
--   benefit  认可利：我这一份，我认。看的是参与账——我承担什么角色、拿多少。
--
-- 为什么拆成两条而不是一个「同意」按钮：
--   这两件事会分开出问题。有人觉得生意能做但自己这份不合理，
--   也有人觉得自己这份划算但整个盘子不靠谱。合成一个按钮就看不出是哪一种，
--   发起方也就不知道该改模型还是改条款。
--
-- R5 的后半句：确认记录绑定版本号。所以「出新版本时旧确认全部失效」不需要删任何东西——
-- 新版本自带零条确认。旧确认留着，作为「他当时确认过 v1」这个事实的凭据。
CREATE TABLE proposal_confirmations (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES proposal_versions (id),
  project_id TEXT NOT NULL REFERENCES projects (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  kind TEXT NOT NULL CHECK (kind IN ('work', 'benefit')),
  -- 确认时写的话，可以不写。不同意的人不在这里表态，去讨论区说（R13：改方案只能由发起方）。
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  confirmed_at TEXT NOT NULL,
  confirmed_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 同一个人对同一版的同一件事只确认一次。再点一次不另开一行。
  UNIQUE (version_id, subject_id, kind)
);

CREATE INDEX proposal_confirmations_by_version ON proposal_confirmations (version_id);

-- 确认必须对着这个项目自己的版本。冗余字段的代价就是可能对不上，用触发器钉死。
CREATE TRIGGER confirmation_version_must_match_project
BEFORE INSERT ON proposal_confirmations
WHEN (SELECT project_id FROM proposal_versions WHERE id = new.version_id) <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'a confirmation must belong to the same project as its proposal version');
END;

-- 只能确认当前那一版。已经被顶掉的版本不再接受确认——
-- 否则会出现「有人在确认一份已经作废的方案」这种说不清的状态。
CREATE TRIGGER confirmation_version_must_be_current
BEFORE INSERT ON proposal_confirmations
WHEN (SELECT status FROM proposal_versions WHERE id = new.version_id) <> 'published'
BEGIN
  SELECT RAISE(ABORT, 'only the current proposal version can be confirmed');
END;

-- 确认是一个事实，不能改也不能撤。改主意了就等发起方出新版本，在新版本上不确认。
CREATE TRIGGER confirmations_no_update
BEFORE UPDATE ON proposal_confirmations
BEGIN
  SELECT RAISE(ABORT, 'a confirmation cannot be changed');
END;

CREATE TRIGGER confirmations_no_delete
BEFORE DELETE ON proposal_confirmations
BEGIN
  SELECT RAISE(ABORT, 'a confirmation cannot be deleted');
END;
