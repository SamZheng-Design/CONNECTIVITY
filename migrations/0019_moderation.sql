-- 积木 B15：运营后台的收尾——平台能把不该展示的东西拿下来。
--
-- 这一块回答的问题很窄：**平台自己的橱窗里，出现了不该出现的东西怎么办。**
--
-- 先说清楚它不做什么，因为这里最容易越界：
--
--   **平台不审批一门生意好不好。** 项目能不能干、条件合不合算，
--   是各方自己在线下谈的事（R13：发起方有主导权）。
--   要是项目开了要约还得等运营点头才看得见，平台就成了审批机关，
--   而且没人值班的那几天，项目就死在队列里。
--
-- 它做的是另一件事：Marketplace 和广场是**平台主动把东西推到陌生人面前**的地方。
-- 真冒出一个明显是假的项目、一条明显是广告的帖子，平台的名字就在上面。
-- 所以平台要有**把它拿下来**的权力——只有拿下来的权力，没有放上去的权力。
--
-- 由此定下这张表的形状：**默认就是展示，表里只记例外。**
-- 绝大多数项目一辈子不需要运营插手，不该为此在库里占一行。

-- 项目在 Marketplace 上的展示状态。
--
-- 没有这一行 = 正常展示。有这一行才说明运营动过手。
CREATE TABLE project_listings (
  project_id TEXT PRIMARY KEY REFERENCES projects (id),
  -- removed 平台下架了，不在 Marketplace 上出现；listed 下架之后又恢复了。
  --
  -- 为什么恢复不是把这一行删掉：删了就看不出「这个项目被下架过」。
  -- 下架又恢复，和从来没被下架过，是两件不同的事实（同 R8 的道理）。
  status TEXT NOT NULL CHECK (status IN ('listed', 'removed')),
  -- 为什么下架、为什么恢复。**必须写**——
  -- 一个没有理由的下架，对发起方来说和平台耍脾气没有区别。
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  decided_at TEXT NOT NULL,
  decided_by_account_id TEXT NOT NULL REFERENCES accounts (id)
);

CREATE INDEX project_listings_removed ON project_listings (status);

-- 这一行删不掉。改状态可以，抹掉不行——理由同上。
CREATE TRIGGER project_listings_no_delete
BEFORE DELETE ON project_listings
BEGIN
  SELECT RAISE(ABORT, 'a listing decision cannot be deleted; change its status instead');
END;

-- 换不了项目：这一行就是为那个项目记的。
CREATE TRIGGER listing_project_frozen
BEFORE UPDATE ON project_listings
WHEN new.project_id <> old.project_id
BEGIN
  SELECT RAISE(ABORT, 'a listing decision belongs to one project');
END;

-- 广场帖子被平台拿下来。
--
-- **下架不是关闭，这两个词不能混。**
-- 关闭（status = 'closed'）是发帖人自己说「我不找了」。
-- 下架是平台说「这条不该挂在这里」。
-- 要是共用一个词，发帖人打开一看自己的帖子"已关闭"，
-- 会以为是自己手滑点的——他连申诉的由头都找不到。
ALTER TABLE plaza_posts ADD COLUMN removed_at TEXT;

-- 为什么下架。和上面一样，没有理由的下架等于耍脾气。
ALTER TABLE plaza_posts ADD COLUMN removed_reason TEXT;

ALTER TABLE plaza_posts ADD COLUMN removed_by_account_id TEXT REFERENCES accounts (id);

CREATE INDEX plaza_posts_removed ON plaza_posts (removed_at);
