-- 合约与签署记录（B09）。
--
-- **一行参与 = 一份合约。** 核心规则 R3：一个主体兼任多个角色时，
-- 每个角色分开计算、分开签约、在分账单上分行显示。
-- 房东同时当投资人，就是两份合约、分开签——合并成一份的话，
-- 事后说不清他签的是租约还是投资协议，违约了也不知道违的哪一条。
--
-- **经济条款取自方案版本（R6）。** 所以这里存 version_id，而且存的是
-- 从那一版快照里抄出来的条款正文，不是指回项目当前的角色表：
-- 项目的数随时会改，合约上写的必须是签字那一刻双方看到的那一份。
--
-- **平台不存签名。** 签约效力在外部机构那里（易签宝一类），
-- 平台这一侧只存条款正文、签署状态，以及外部机构给的那个编号
-- （docs/PRE-SETTING.md 第 12.0 节）。真要查凭证，拿 external_id 去他们那里查。
CREATE TABLE contracts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects (id),
  -- 这份合约依据哪一版方案。R6：经济条款取自它。
  version_id TEXT NOT NULL REFERENCES proposal_versions (id),
  -- 对应的那一行参与。一行参与一份合约（R3）。
  participation_id TEXT NOT NULL REFERENCES project_participations (id),
  -- 当事方。冗余自参与那一行，方便「我的合约」直接查。
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  -- 角色名和金额也抄一份下来：角色以后改名、改价，这份合约上的字不能跟着变。
  role_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  -- 合约正文。从方案快照里生成，生成之后就固定。
  content TEXT NOT NULL,
  -- pending 待签；signed 已签；void 已作废（方案出了新版本，这一份不再有效）。
  status TEXT NOT NULL CHECK (status IN ('pending', 'signed', 'void')),
  created_at TEXT NOT NULL,
  created_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 一行参与在一版方案下只有一份合约。重复生成不另开一份。
  UNIQUE (version_id, participation_id)
);

CREATE INDEX contracts_by_project ON contracts (project_id, status);
-- 「我签过哪些合约」：个人主页和签约方通道要用。
CREATE INDEX contracts_by_subject ON contracts (subject_id, project_id);

-- 合约正文和金额一经生成不可修改。要改就作废这一份、按新方案重新生成。
-- 只允许改 status：pending → signed（签了）或 pending → void（方案换版了）。
CREATE TRIGGER contracts_content_frozen
BEFORE UPDATE ON contracts
WHEN old.content <> new.content
  OR old.amount_cents <> new.amount_cents
  OR old.role_name <> new.role_name
  OR old.version_id <> new.version_id
  OR old.participation_id <> new.participation_id
  OR old.subject_id <> new.subject_id
BEGIN
  SELECT RAISE(ABORT, 'a contract cannot be rewritten; void it and generate a new one');
END;

-- **签了的合约不能再改状态。** 这是 Sam 要的那条治理规矩的数据库底座：
-- 签字之前发起方一个人说了算（R13）；签字之后一个人说了不算——
-- 已签的合约既不能被作废、也不能被重新置为待签，
-- 要变更只能走授权流程另出文书。
CREATE TRIGGER contracts_signed_is_final
BEFORE UPDATE ON contracts
WHEN old.status = 'signed' AND new.status <> 'signed'
BEGIN
  SELECT RAISE(ABORT, 'a signed contract cannot be changed; it takes an authorized amendment');
END;

-- 合约删不掉：签过的东西要一直查得到。
CREATE TRIGGER contracts_no_delete
BEFORE DELETE ON contracts
BEGIN
  SELECT RAISE(ABORT, 'a contract cannot be deleted');
END;

-- 签署记录：谁、什么时候、经由哪家机构签的。
--
-- 平台这一侧只有这些。**签名本身、人脸识别的结果、证书、存证都不在这里**——
-- 它们在外部机构那边，这里存的 external_id 是去那边查的钥匙。
CREATE TABLE contract_signatures (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL REFERENCES contracts (id),
  project_id TEXT NOT NULL REFERENCES projects (id),
  -- 以谁的名义签的。
  subject_id TEXT NOT NULL REFERENCES subjects (id),
  -- 哪家电子签机构。模拟实现时是 'simulated'，界面上要带「示意」。
  provider TEXT NOT NULL,
  -- 外部机构那边的签署编号。平台只存这一个字符串。
  external_id TEXT NOT NULL,
  signed_at TEXT NOT NULL,
  signed_by_account_id TEXT NOT NULL REFERENCES accounts (id),
  -- 一份合约只签一次。
  UNIQUE (contract_id)
);

CREATE INDEX contract_signatures_by_project ON contract_signatures (project_id);

-- 签署记录是一个事实：不能改，也不能删。
CREATE TRIGGER signatures_no_update
BEFORE UPDATE ON contract_signatures
BEGIN
  SELECT RAISE(ABORT, 'a signature record cannot be changed');
END;

CREATE TRIGGER signatures_no_delete
BEFORE DELETE ON contract_signatures
BEGIN
  SELECT RAISE(ABORT, 'a signature record cannot be deleted');
END;

-- 只能签当前那一版方案下的合约。方案换版之后旧合约作废，签它没有意义。
CREATE TRIGGER signature_contract_must_be_pending
BEFORE INSERT ON contract_signatures
WHEN (SELECT status FROM contracts WHERE id = new.contract_id) <> 'pending'
BEGIN
  SELECT RAISE(ABORT, 'only a pending contract can be signed');
END;
