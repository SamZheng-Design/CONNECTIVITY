-- 积木 B10：募资。资金角色开放认购，资金方自己认领份数。
--
-- 这一块只有一个核心判断：**认购就是自助版的指派。**
--
--   B07 里，是发起方把人指派到角色上（谁承担、担几份）。
--   募资只是把这件事反过来做：发起方先挂一个要约——每份多少钱、
--   总共几份、什么时候截止——资金方自己认领份数。
--
--   所以认购一旦成立，立刻写一行 project_participations，
--   和发起方手工指派出来的那一行**完全一样**。由此：
--     R1 条款仍然只挂在角色上。认购人只选份数，选不了条件。
--     R2 同一个角色里按份数线性换算。认 2 份就是认 1 份的两倍，没有另议。
--     R3 一个人既认购又当房东，仍然是两行、两份合约。
--     B09 不用改一行代码：它从参与生成合约，而认购产出的就是参与。
--
--   「自助」这件事看起来和 R13（发起方说了算）冲突，其实不冲突：
--   要约本身是发起方挂出来的，条件、总量、截止日都是他定的。
--   认购人能做的只是在他划定的范围内认领，**这是一次预先授权，不是绕过他**。
--   这也是全站唯一一条「自己把自己加进项目」的路。

-- 一个资金角色的募资要约。
--
-- 为什么单独一张表、不往 project_roles 上加几列：
--   角色是「这一项按什么条件拿钱」，长期有效；
--   要约是「现在开始募、募到哪天为止」，是一段有头有尾的事情。
--   并在一起的话，关掉一次募资就要把角色上的几列清空，
--   而角色本身并没有变——条款还是那个条款。
CREATE TABLE funding_offers (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  role_id TEXT NOT NULL REFERENCES project_roles (id),
  -- 每份多少钱。**一份就是 R2 里的那个「份」**，所以这个数一旦有人认了就不能改：
  -- 改了的话，先认的人和后认的人单位条件不一样，R2 当场破掉。
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  -- 总共开放几份。认购的硬上限就是它（PRE-SETTING 第 2.4 节 BE3）。
  total_units INTEGER NOT NULL CHECK (total_units > 0),
  -- 起认几份。想要更细的颗粒度，就把每份金额调小，而不是在这里填小数。
  min_units INTEGER NOT NULL DEFAULT 1 CHECK (min_units >= 1),
  closes_at TEXT NOT NULL,
  -- open 认购中；closed 已关闭，不再接受认购。关闭不等于募满。
  status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
  -- 写给认购人看的话，例如「优先分配，年化不低于 8%，具体见角色条款」。
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  created_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  CHECK (min_units <= total_units),
  -- 一个角色同时只有一份要约。要换条件就把这一份关掉之后再改。
  UNIQUE (role_id)
);

CREATE INDEX funding_offers_by_project ON funding_offers (project_id, status);

-- 一笔认购。认购人只选份数，金额由份数乘每份金额算出来，不让他自己填
-- （填了就可能和 units × unit_price 对不上，R7 当场破掉）。
CREATE TABLE funding_subscriptions (
  id TEXT PRIMARY KEY,
  offer_id TEXT NOT NULL REFERENCES funding_offers (id),
  project_id TEXT NOT NULL REFERENCES projects (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  units INTEGER NOT NULL CHECK (units > 0),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  -- 这笔认购产出的那一行参与。认购和参与是一一对应的，
  -- 撤回认购就是把那一行参与一起去掉。
  participation_id TEXT NOT NULL REFERENCES project_participations (id),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  subscribed_at TEXT NOT NULL,
  subscribed_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 同一个人在同一份要约上只占一行。要加认就先撤回再重认。
  -- 这条和 project_participations 的 UNIQUE (role_id, subject_id) 是同一回事，
  -- 两边必须一致，否则认购写得进去、参与写不进去。
  UNIQUE (offer_id, subject_id)
);

CREATE INDEX funding_subscriptions_by_offer ON funding_subscriptions (offer_id);

CREATE INDEX funding_subscriptions_by_subject ON funding_subscriptions (subject_id, project_id);

-- 要约和角色必须属于同一个项目。冗余字段的代价就是可能对不上。
CREATE TRIGGER offer_role_must_match_project
BEFORE INSERT ON funding_offers
WHEN (SELECT project_id FROM project_roles WHERE id = new.role_id) <> new.project_id
BEGIN
  SELECT RAISE(ABORT, 'an offer must belong to the same project as its role');
END;

-- 只有资金角色能开放认购。
--
-- 房东、教练、运营人也在项目里拿钱，但他们出的是房子、时间、手艺，
-- 不是钱——「认购 3 份房东」是句没有意义的话。限制写在这里而不是只在界面上，
-- 是因为界面挡不住直接构造的请求。
CREATE TRIGGER offer_role_must_be_capital
BEFORE INSERT ON funding_offers
WHEN (SELECT category FROM project_roles WHERE id = new.role_id) <> 'capital'
BEGIN
  SELECT RAISE(ABORT, 'only a capital role can be opened for subscription');
END;

-- 终止的项目不能再开要约。
CREATE TRIGGER offer_project_must_be_live
BEFORE INSERT ON funding_offers
WHEN (SELECT stage FROM projects WHERE id = new.project_id) = 'terminated'
BEGIN
  SELECT RAISE(ABORT, 'a terminated project cannot open an offer');
END;

-- 已经有人认购之后，每份金额和总份数就不能改了。
--
-- 每份金额改了，先认的人和后认的人单位条件不一样（R2 破）。
-- 总份数改小了，已经认出去的份可能超过新的上限（BE3 破）。
-- 要改就得先让认购人撤回——这件事应该是明着谈的，不是发起方单方面改个数。
CREATE TRIGGER offer_terms_frozen_once_subscribed
BEFORE UPDATE ON funding_offers
WHEN (new.unit_price_cents <> old.unit_price_cents OR new.total_units <> old.total_units)
 AND EXISTS (SELECT 1 FROM funding_subscriptions WHERE offer_id = old.id)
BEGIN
  SELECT RAISE(ABORT, 'an offer with subscriptions cannot change its price or size');
END;

-- 要约删不掉。关掉它用 status，记录要一直查得到。
CREATE TRIGGER offers_no_delete
BEFORE DELETE ON funding_offers
BEGIN
  SELECT RAISE(ABORT, 'offers cannot be deleted');
END;

-- 认购只能对着还开着的要约。
CREATE TRIGGER subscription_offer_must_be_open
BEFORE INSERT ON funding_subscriptions
WHEN (SELECT status FROM funding_offers WHERE id = new.offer_id) <> 'open'
BEGIN
  SELECT RAISE(ABORT, 'a closed offer cannot take subscriptions');
END;

-- **总量封顶，就钉在这里。**（PRE-SETTING 第 2.4 节 BE3）
--
-- 服务层也算一遍剩余份数，但那是为了给人一句看得懂的话。
-- 真正的保证在这条触发器上：两个人同一秒认走最后三份，
-- 先写进去的那个成功，后一个被数据库拒掉。
-- 「先查再写」挡不住这一种，查和写之间隔着的时间就是漏洞。
CREATE TRIGGER subscription_must_not_exceed_total
BEFORE INSERT ON funding_subscriptions
WHEN (SELECT COALESCE(SUM(units), 0) FROM funding_subscriptions WHERE offer_id = new.offer_id)
     + new.units
   > (SELECT total_units FROM funding_offers WHERE id = new.offer_id)
BEGIN
  SELECT RAISE(ABORT, 'subscriptions cannot exceed the total units of the offer');
END;

-- 认购的份数改不了。要加认或减认就撤回之后重认——
-- 改一个数的话，那一行参与、以及按它生成的合约都会跟着对不上。
CREATE TRIGGER subscriptions_no_update
BEFORE UPDATE ON funding_subscriptions
BEGIN
  SELECT RAISE(ABORT, 'a subscription cannot be modified; withdraw and subscribe again');
END;
