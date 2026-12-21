/**
 * 数据库里应当有哪些表。
 *
 * 健康检查用它确认迁移已经执行：少了任何一张，站点就算不正常。
 * 每新增一张表，在这里加上它的名字。自动测试会核对这份清单与迁移文件建出来的表完全一致。
 */
export const REQUIRED_TABLES: readonly string[] = [
  'audit_logs',
  'accounts',
  'subjects',
  'representations',
  'login_codes',
  'sessions',
  'verification_requests',
  'staff',
  'sectors',
  'business_units',
  'sbus',
  'template_versions',
  'template_parameters',
  'template_roles',
  'template_quantities',
  'projects',
  'project_members',
  'project_invites',
  'project_events',
  'project_quantities',
  'project_parameters',
  'project_roles',
  'project_participations',
  'proposal_versions',
  'proposal_confirmations',
  'contracts',
  'contract_signatures',
  'funding_offers',
  'funding_subscriptions',
  'project_accounts',
  'contributions',
  'settlement_periods',
  'payout_lines',
  'payout_debts',
  'peer_ratings',
  'plaza_posts',
  'notifications',
  'project_listings',
  'ledger_entries',
  'demo_phones'
]
