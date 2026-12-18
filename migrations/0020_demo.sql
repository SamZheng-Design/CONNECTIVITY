-- 演示数据的标记（docs/PRE-SETTING.md 第 1.6 节）。
--
-- 「示意」说的是某个环节是模拟的（短信、电子签、支付）；「演示」说的是这个人、这个项目
-- 整个是演示示例，不是真实在发生的交易。两件事分开标、分开存。
--
-- 平台要对外演示，库里就得有人、有项目、有分账记录。这些东西一旦和真实数据混在一起，
-- Track record 上的每一个数都说不清是业绩还是样品。所以标记必须落在数据层，
-- 而且不能只靠写入的代码「记得打标」——总有一条路径会忘。
--
-- 做法是只留一个源头：一份演示手机号的名单。
--   名单上的号码注册出来的账户，它建的每一个主体（自己、它添加的企业）是演示主体；
--   演示主体发起的每一个项目是演示项目；
--   演示主体发的帖子、拿到的分账，读的时候跟着主体和项目走。
--
-- 标记由插入语句自己算出来（src/features/auth/subjects.repo.ts、src/features/projects/repo.ts），
-- 本文件的触发器负责**核对**：插进来的标记和源头对不上，整条插入被拒绝。
-- 所以新写一条插入路径而忘了算标记，结果是当场报错，不是悄悄混进真实数据。
--
-- 为什么不让触发器在插入之后自己补上标记：那样一条插入会报告「改了两行」，
-- 而业务代码靠「改了几行」判断写没写进去，演示账户的写入会被误判成失败。实测过，行不通。
--
-- 名单由演示数据的脚本写入（积木 B16），站点上没有任何页面可以改它，和运营人员名单是同一个做法。
-- 必须先登记、后注册：标记是在主体建出来的那一刻定下来的，补登记不会回头去改已有的主体。

CREATE TABLE demo_phones (
  phone TEXT PRIMARY KEY CHECK (length(phone) = 11),
  -- 这个号码演的是谁，写给维护的人看。
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 60),
  created_at TEXT NOT NULL
);

-- 名单只增不减：拿掉一个号码不会把它已经建出来的演示主体变回真实的，
-- 反而会让它之后建的东西混进真实数据里。所以干脆不让删、不让改号。
CREATE TRIGGER demo_phones_no_delete
BEFORE DELETE ON demo_phones
BEGIN
  SELECT RAISE(ABORT, 'demo phones are never removed');
END;

CREATE TRIGGER demo_phones_phone_is_final
BEFORE UPDATE OF phone ON demo_phones
WHEN old.phone <> new.phone
BEGIN
  SELECT RAISE(ABORT, 'a demo phone cannot be changed');
END;

-- 主体是不是演示的。项目那一列在 0009 里已经有了（projects.is_demo）。
ALTER TABLE subjects ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1));

-- 主体的标记必须和建它的账户对得上：演示账户建的是演示主体，别的账户建的不是。
CREATE TRIGGER subjects_demo_must_match_account
BEFORE INSERT ON subjects
WHEN new.is_demo <> EXISTS (
  SELECT 1
    FROM demo_phones AS d
    JOIN accounts AS a ON a.phone = d.phone
   WHERE a.id = new.created_by_account_id
)
BEGIN
  SELECT RAISE(ABORT, 'a subject is demo exactly when its account is a demo account');
END;

-- 项目的标记必须和发起它的主体对得上。
CREATE TRIGGER projects_demo_must_match_initiator
BEFORE INSERT ON projects
WHEN new.is_demo <> COALESCE((SELECT is_demo FROM subjects WHERE id = new.initiator_subject_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'a project is demo exactly when its initiator is a demo subject');
END;

-- 标记定下来就不能改，两个方向都不行。
-- 把演示的改成真实的，是把样品说成业绩；把真实的改成演示的，是把一笔真实的分账从累计里抹掉。
CREATE TRIGGER subjects_demo_is_final
BEFORE UPDATE OF is_demo ON subjects
WHEN old.is_demo <> new.is_demo
BEGIN
  SELECT RAISE(ABORT, 'the demo flag of a subject is final');
END;

CREATE TRIGGER projects_demo_is_final
BEFORE UPDATE OF is_demo ON projects
WHEN old.is_demo <> new.is_demo
BEGIN
  SELECT RAISE(ABORT, 'the demo flag of a project is final');
END;
