-- 账户与主体。由 src/features/auth/repo.ts 读写。
-- 账户是登录的人；主体是签约、收款的个人或企业。参与项目的是主体。

-- 账户：一个手机号一个账户。
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

-- 主体：个人或企业。个人主体属于一个账户；企业主体不属于任何账户，由代表关系连接。
CREATE TABLE subjects (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('person', 'company')),
  name TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('registered', 'verified', 'onboarded')),
  owner_account_id TEXT REFERENCES accounts (id),
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((kind = 'person') = (owner_account_id IS NOT NULL))
);

-- 一个账户只有一个个人主体。
CREATE UNIQUE INDEX subjects_one_person_per_account ON subjects (owner_account_id) WHERE kind = 'person';

-- 同一个账户不能把同一个企业名称添加两次。
CREATE UNIQUE INDEX subjects_company_name_per_creator ON subjects (created_by_account_id, name) WHERE kind = 'company';

-- 代表关系：哪个账户可以代表哪个企业主体，权限范围是什么。
CREATE TABLE representations (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  scope TEXT NOT NULL CHECK (scope IN ('admin', 'operator')),
  created_at TEXT NOT NULL,
  UNIQUE (account_id, subject_id)
);

CREATE INDEX representations_by_subject ON representations (subject_id);

-- 登录验证码。只存验证码的摘要。
-- simulated_code 只在短信是模拟的时候有值，供页面把验证码显示出来。接入真实短信后这一列恒为空。
-- consumed_session_id 是这个验证码换成的那个会话。登录时“用掉验证码、建账户、建主体、建会话”在同一批里提交，
-- 后面几步靠这一列确认验证码正是被这一次请求用掉的。它不设外键：会话那一行在同一批里稍后才写入。
CREATE TABLE login_codes (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  simulated_code TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  consumed_session_id TEXT,
  revoked_at TEXT,
  CHECK ((consumed_at IS NULL) = (consumed_session_id IS NULL))
);

CREATE INDEX login_codes_by_phone ON login_codes (phone, created_at);

-- 会话：登录凭证。只存凭证的摘要。acting_subject_id 是“我现在代表谁”。
-- login_code_id 不许重复：一个验证码只能换一次登录，由数据库保证，不靠程序先查后写。
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  login_code_id TEXT NOT NULL UNIQUE REFERENCES login_codes (id),
  account_id TEXT NOT NULL REFERENCES accounts (id),
  acting_subject_id TEXT NOT NULL REFERENCES subjects (id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX sessions_by_account ON sessions (account_id);
