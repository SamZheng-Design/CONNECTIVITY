-- 积木 B13：声誉。一个主体做过什么、守没守约、别人怎么评价他。
--
-- 这一块最该先说清楚的是：**它几乎不需要新表。**
--
-- 履约事实早就记在那儿了，而且记的时候谁也没想着要拿来算分：
--   contracts.status = 'signed'        签没签（B09）
--   contributions.status = 'verified'  到没到位（B11）
--   contributions 被打回                说交了但其实没到（B11）
--   payout_lines.status                认不认那一笔账（B12）
--
-- 这正是声誉能站得住的理由：这些记录当初是为了把事办成而留下的，
-- 不是为了打分而填的。**为打分填的东西会被优化，办事留下的痕迹不会。**
--
-- 所以这一份迁移只建一张表：互评。互评是唯一一件「专门为了评价而做」的事，
-- 也正因为如此，它在总分里只占三分之一（见 src/domain/reputation）。

-- 成员互评：项目里的人互相评价。
--
-- 几条克制的设计，每一条都是防着互评被玩坏：
--
--   **只能评同一个项目里的人。** 外人评不了——没共事过的评价没有依据。
--   **一个项目里对一个人只能评一次。** 不能刷。要改就改那一行。
--   **不能评自己。** 自评不是评价。
--   **评价绑在角色类别上。** 评的是「他出钱靠不靠谱」，不是「他这个人好不好」。
CREATE TABLE peer_ratings (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  -- 评价人和被评价人。
  rater_subject_id TEXT NOT NULL REFERENCES subjects (id),
  rated_subject_id TEXT NOT NULL REFERENCES subjects (id),
  -- 被评的是他在这个项目里承担的那个角色类别，不是他这个人。
  -- 一个人在同一个项目里兼两类角色，就分两行评（和 R3 同一个道理）。
  category TEXT NOT NULL CHECK (category IN ('capital', 'labor', 'resource', 'coordination')),
  -- 1 到 5 颗星。
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  -- 评语，可以不写。平台不判对错，只如实记下来。
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 不能评自己。
  CHECK (rater_subject_id <> rated_subject_id),
  -- 一个项目里，一个人对另一个人的某一类角色只评一次。改就改这一行，不另开一行。
  UNIQUE (project_id, rater_subject_id, rated_subject_id, category)
);

CREATE INDEX peer_ratings_by_rated ON peer_ratings (rated_subject_id);
CREATE INDEX peer_ratings_by_project ON peer_ratings (project_id);

-- 评价人必须是这个项目里的成员。外人评不了——没共事过的评价没有依据。
CREATE TRIGGER rating_rater_must_be_member
BEFORE INSERT ON peer_ratings
WHEN NOT EXISTS (
  SELECT 1 FROM project_members
   WHERE project_id = new.project_id AND subject_id = new.rater_subject_id
)
BEGIN
  SELECT RAISE(ABORT, 'only a member of this project can rate');
END;

-- 被评价人也必须真的在这个项目里**承担过角色**。
-- 只是进来看看的关注者不该被评——他没做过事，评什么。
CREATE TRIGGER rating_rated_must_participate
BEFORE INSERT ON peer_ratings
WHEN NOT EXISTS (
  SELECT 1 FROM project_participations
   WHERE project_id = new.project_id AND subject_id = new.rated_subject_id
)
BEGIN
  SELECT RAISE(ABORT, 'the rated subject does not hold a role in this project');
END;

-- 评价删不掉。
--
-- 和台账（R8）同一条规矩：改主意了就改星数，不是把历史抹掉。
-- 允许删除的话，一个人可以在被回评差评之后把自己给出的好评撤走，
-- 互评就变成了讨价还价的筹码。
CREATE TRIGGER peer_ratings_no_delete
BEFORE DELETE ON peer_ratings
BEGIN
  SELECT RAISE(ABORT, 'ratings cannot be deleted; change the stars instead');
END;

-- 改评价时，评价人、被评价人、项目、类别都不能改——那等于换了一条评价。
CREATE TRIGGER rating_subjects_frozen
BEFORE UPDATE ON peer_ratings
WHEN new.project_id <> old.project_id
  OR new.rater_subject_id <> old.rater_subject_id
  OR new.rated_subject_id <> old.rated_subject_id
  OR new.category <> old.category
BEGIN
  SELECT RAISE(ABORT, 'who rated whom cannot be changed');
END;
