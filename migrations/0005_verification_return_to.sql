-- 认证申请多记一项：提交认证之前，这个人原本在哪一页。由 src/features/verification/repo.ts 读写。
-- 审核要等运营人员处理，中间可能隔着几天、换过设备；通过之后靠这一项把人送回原处。
-- 只存站内路径。读出来使用之前，仍要经过 src/platform/return-to.ts 的核对。

ALTER TABLE verification_requests ADD COLUMN return_to TEXT;
