-- 邀请带上角色意向：这封邀请是冲着哪个角色去的。
--
-- 解决的是这条真实路径上唯一一处卡顿：
--   管理人线下跟房东谈定 → 想立刻把这件事记下来 → 但房东还没注册，指派不了。
--
-- 为什么占位的是「邀请」而不是「人」：
--   平台里不存在一个本人从没登录过的「人」。凭空造一个待认领的主体，
--   它会一路污染实名、合同、打款的每一个下游——合同跟谁签？钱打给谁？
--   而邀请本来就是会过期、会被撤销、会被用完的轻量东西，
--   拿它承载「我打算让谁承担哪个角色」这个**意图**，正合适。
--
-- 为什么可空：
--   「随便拉个人进来看看」也是正当的邀请，不是每封邀请都冲着某个角色去。
--   空着就表示没有角色意向，加入之后由管理人另行指派。
--
-- 为什么接受邀请不自动指派：
--   链接一转发，谁点谁就成房东了。必须留发起方那一道确认（R13）。
--   这道确认不增加成本——他本来就要做指派这个动作，
--   只是从「搜人填表」变成「点一下确认」。
ALTER TABLE project_invites ADD COLUMN role_id TEXT REFERENCES project_roles (id);

-- 邀请指向的角色必须属于同一个项目。
-- 和参与那张表同一个道理：冗余字段的代价就是可能对不上，用触发器钉死，不靠调用方自觉。
-- 写成 BEFORE INSERT 而不是也管 UPDATE：邀请建出来之后 role_id 不再改——
-- 要换角色就作废这封、另发一封，这样「当初是冲着哪个角色发的」这个事实不会被抹掉。
CREATE TRIGGER invite_role_must_match_project
BEFORE INSERT ON project_invites
WHEN new.role_id IS NOT NULL
 AND (SELECT project_id FROM project_roles WHERE id = new.role_id) IS NOT new.project_id
BEGIN
  SELECT RAISE(ABORT, 'an invite role must belong to the same project as the invite');
END;
