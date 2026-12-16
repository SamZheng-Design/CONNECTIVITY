-- 积木 B14：广场与通知。
--
-- 两张表，回答两个不同的问题：
--
--   plaza_posts    「谁手上有什么、谁在找什么」——还没进项目的人之间怎么碰上
--   notifications  「有什么事等着**我**做」——已经在项目里的人怎么不漏事
--
-- **通知和项目动态是两回事，这一点最容易做错。**
--
-- `project_events`（B04 就有了）是项目的流水账：谁做了什么，项目里的人都看得到。
-- 通知不是它的副本——通知是**冲着某一个账户来的，而且带着一件待办**。
--
-- 要是把每条项目动态都变成一条通知，消息页立刻变成噪音：
-- 一个项目一天几十条，人就不看了；等到真有一条「你那份合约等你签」，
-- 它淹在里面，照样错过。所以这一块定死一条规矩：
--
--   **只有需要你亲自做的事，才给你发通知。**
--
-- 别人做了什么、项目走到哪一步，去项目页看动态，不往消息里塞。

-- 广场帖子：供给、需求、动态。
--
-- 为什么要有广场：项目页只对项目里的人开放（R12），Marketplace 只列在募资的项目。
-- 可是大量的碰头发生在更早——「我有个空场地」「我想找人一起干」，
-- 这时候连项目都还没有。广场就是这一步的地方。
CREATE TABLE plaza_posts (
  id TEXT PRIMARY KEY,
  -- supply 我有什么；demand 我要什么；update 进展和动态。
  kind TEXT NOT NULL CHECK (kind IN ('supply', 'demand', 'update')),
  -- 发帖的主体。企业和个人都能发，以谁的名义发就是谁的。
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  -- 可以关联到某个项目的某个角色（PRE-SETTING 第 3.4 节 J8）。
  --
  -- 这是广场和项目之间唯一的一条线，也是广场存在的意义所在：
  -- 一个帖子不只是「我有个场地」，而是「我这个场地可以去承担那个项目的房东角色」。
  -- 关联之后，看帖的人点一下就到了那个角色跟前，谈得拢就直接进项目。
  --
  -- 两个都可以为空：不关联任何项目的帖子也合法（那才是大多数）。
  project_id TEXT REFERENCES projects (id),
  role_id TEXT REFERENCES project_roles (id),
  -- open 还在找；closed 已经不找了。帖子不删除，只关闭——见下面的触发器。
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 关联角色就必须同时写上项目：只有 role_id 没有 project_id，
  -- 点过去就不知道该打开哪一页。
  CHECK (role_id IS NULL OR project_id IS NOT NULL)
);

CREATE INDEX plaza_posts_open ON plaza_posts (status, created_at);
CREATE INDEX plaza_posts_by_subject ON plaza_posts (subject_id);
CREATE INDEX plaza_posts_by_role ON plaza_posts (role_id);

-- 关联的角色必须真的属于关联的那个项目。
-- 不然帖子会把人带到一个风马牛不相及的角色上。
CREATE TRIGGER post_role_must_match_project
BEFORE INSERT ON plaza_posts
WHEN new.role_id IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM project_roles
    WHERE id = new.role_id AND project_id = new.project_id
 )
BEGIN
  SELECT RAISE(ABORT, 'that role does not belong to the linked project');
END;

-- 只能关联公开的项目。
--
-- 仅邀请的项目连存在都不该让外人知道（R12）。
-- 发帖的人自己是项目成员也不行——他一发帖，项目就泄露给整个广场了。
CREATE TRIGGER post_project_must_be_public
BEFORE INSERT ON plaza_posts
WHEN new.project_id IS NOT NULL
 AND NOT EXISTS (
   SELECT 1 FROM projects WHERE id = new.project_id AND visibility = 'public'
 )
BEGIN
  SELECT RAISE(ABORT, 'only a public project can be linked from the plaza');
END;

-- 帖子删不掉，只能关闭。
--
-- 和台账（R8）、互评（B13）同一条规矩。理由在这里更具体：
-- 别人可能已经根据这个帖子谈起来了，甚至已经进了项目。
-- 帖子一删，那条线索就断了——「我当初是看了什么才找上他的」没了下文。
CREATE TRIGGER plaza_posts_no_delete
BEFORE DELETE ON plaza_posts
BEGIN
  SELECT RAISE(ABORT, 'posts cannot be deleted; close them instead');
END;

-- 改帖子时换不了发帖人，也换不了关联的项目角色。
-- 换了就是另一个帖子了，应该重新发一个。
CREATE TRIGGER post_identity_frozen
BEFORE UPDATE ON plaza_posts
WHEN new.subject_id <> old.subject_id
  OR COALESCE(new.project_id, '') <> COALESCE(old.project_id, '')
  OR COALESCE(new.role_id, '') <> COALESCE(old.role_id, '')
BEGIN
  SELECT RAISE(ABORT, 'who posted and what it links to cannot be changed');
END;

-- 通知：有什么事等着**这个账户**去做。
--
-- 为什么挂在账户上而不是主体上：一个人可能既代表自己、又代表两家企业。
-- 待办分散在三个身份下面的话，他得挨个切换身份才能确认自己没漏事。
-- 挂在账户上，一个地方看全——这和个人主页的项目看板是同一个取舍。
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 这件事落在哪个身份头上。显示用：「以『某某建筑』的名义待签」。
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  -- 什么事。和各功能里的动作对应。
  kind TEXT NOT NULL CHECK (
    kind IN ('contract.to_sign', 'contribution.to_deliver', 'payout.to_confirm', 'proposal.to_confirm')
  ),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  -- 点过去落在哪一页。**必须有**——一条点不动的通知等于没通知：
  -- 它告诉你有事，却不告诉你去哪办，人还得自己翻。
  href TEXT NOT NULL CHECK (length(href) BETWEEN 1 AND 200),
  -- 相关的项目，用来去重和显示出处。
  project_id TEXT REFERENCES projects (id),
  created_at TEXT NOT NULL,
  -- 读过没有。读了就不再提醒，但记录留着。
  read_at TEXT,
  -- 事情办完了没有。办完的通知自动不再催——
  -- 签了约还在催你签约，是最让人不信任一个系统的那种细节。
  done_at TEXT
);

CREATE INDEX notifications_inbox ON notifications (account_id, read_at, created_at);

-- 同一件事只通知一次。
--
-- 「你有一份合约待签」发三遍，不会让人更想签，只会让人把消息页关掉。
-- 一件事由 账户 + 类型 + 项目 唯一确定。
CREATE UNIQUE INDEX notifications_one_per_thing
  ON notifications (account_id, kind, COALESCE(project_id, ''));

-- 通知删不掉。读过、办完都只是打个时间戳。
-- 删除的话，「这件事到底有没有通知过我」就成了死无对证的争议。
CREATE TRIGGER notifications_no_delete
BEFORE DELETE ON notifications
BEGIN
  SELECT RAISE(ABORT, 'notifications cannot be deleted');
END;

-- 改通知时换不了收件人和事由。
CREATE TRIGGER notification_target_frozen
BEFORE UPDATE ON notifications
WHEN new.account_id <> old.account_id OR new.kind <> old.kind
BEGIN
  SELECT RAISE(ABORT, 'a notification cannot be re-addressed');
END;
