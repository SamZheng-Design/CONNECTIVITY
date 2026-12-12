-- 运营人员名单：哪些手机号是 DeepConnect 的运营人员，可以进运营后台。
-- 由 src/features/auth/repo.ts 读（认出访问者是不是运营人员）；由命令 npm run staff 写（ops/staff.ts）。
-- 按手机号登记，所以可以先登记、后注册。站点上没有任何页面可以改这张表。

CREATE TABLE staff (
  phone TEXT PRIMARY KEY CHECK (length(phone) = 11),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);
