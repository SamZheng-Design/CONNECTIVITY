/**
 * 工程图登记表：积木。
 * 与 docs/PRE-SETTING.md 第 11 节一致。每完成一块，把这里的状态改成 built。
 */
import type { BrickDefinition } from './types'

export const BRICKS: BrickDefinition[] = [
  {
    id: 'B00',
    name: '工程底座',
    scope:
      '依赖安装；两步构建；三套类型检查；自动测试；模块边界检查；统一错误格式；健康检查；黑白灰设计变量；工程图第一版；工作模式；浏览器走查；覆盖率门槛；体积预算；冒烟检查；运行验收；代码同步。',
    outcome: '一条命令完成格式检查、类型检查、测试和构建；站点能打开工程图。',
    status: 'built'
  },
  {
    id: 'B01',
    name: '设计底座',
    scope: '黑白灰通用组件；整页骨架、页头、页脚；空状态和加载状态；调试开关。',
    outcome: '一个陈列页，能看到全部通用组件。',
    status: 'built'
  },
  {
    id: 'B02',
    name: '账户',
    scope: '注册登录；会话；账户、主体、代表关系；身份切换；“回到原处”；操作记录；平台首页第一版。',
    outcome: '打开网站是平台首页；能注册、登录、切换身份。',
    status: 'built'
  },
  {
    id: 'B03',
    name: '认证',
    scope: '个人实名；企业认证；经办人授权；认证级别门槛；后台审核。',
    outcome: '未实名时做受限动作会被带去认证，通过后回到原处。',
    status: 'built'
  },
  {
    id: 'B04',
    name: '生意库',
    scope: 'Sector、BU、SBU、模板版本；四个页面；后台模板管理。',
    outcome: '能在后台建一个模板，并从 Sector 一路点到它的模型摘要。',
    status: 'built'
  },
  {
    id: 'B05',
    name: '项目骨架',
    scope: '项目、成员、邀请、申请；阶段流转；项目页骨架；首页项目流；个人主页看板。',
    outcome: '能建一个空项目、邀请成员加入，看板按参与方式和进度切换。',
    status: 'built'
  },
  {
    id: 'B06',
    name: '经营账',
    scope: '计算引擎；参数来源标注；试算；发起向导前三步。',
    outcome: '调一个参数，各项指标当场变化。',
    status: 'built'
  },
  {
    id: 'B07',
    name: '角色与参与账',
    scope: '角色条款；参与；参与账；各方并排展示；发起向导后两步。',
    outcome: '能从模板发起一个完整项目；改一个角色的条件，各方的账同步变化。',
    status: 'built'
  },
  {
    id: 'B08',
    name: '方案与确认',
    scope: '方案版本快照；双确认；新版本清零旧确认；资料上传；纪要转方案草稿。',
    outcome: '发布方案后各成员逐人确认；改方案后确认清零。',
    status: 'built'
  },
  {
    id: 'B09',
    name: '合约',
    scope: '按方案生成合约；一句话修改；经济条款回流到方案；签署；签前核对。',
    outcome: '一人三个角色得到三张合约，逐张签署。',
    status: 'built'
  },
  {
    id: 'B10',
    name: '募资与 Marketplace',
    scope: '认购；总量封顶；项目对比；Marketplace 页。',
    outcome: '两个人按同一条件共同认满一个资金角色。',
    status: 'built'
  },
  {
    id: 'B11',
    name: '到位与项目账户',
    scope: '虚拟 SPV；两本台账；出资；非现金贡献交付和核验；支出计划。',
    outcome: '出资后项目账户出现流水，全部到位后进入运营。',
    status: 'built'
  },
  {
    id: 'B12',
    name: '结算与分账',
    scope: '结算期五步；分账单；差异处理；我的权益。',
    outcome: '推进三期经营，每期生成分账单，各方之和等于可分配金额。',
    status: 'built'
  },
  {
    id: 'B13',
    name: '声誉',
    scope: '履约事件；互评；积分；公开名片；Track record 页。',
    outcome: '完成的项目进入 Track record，名片上显示分项积分。',
    status: 'built'
  },
  {
    id: 'B14',
    name: '广场与通知',
    scope: '供需帖；帖子关联项目角色；通知；消息页。',
    outcome: '从广场帖子点进对应项目的角色。',
    status: 'built'
  },
  {
    id: 'B15',
    name: '运营后台与收尾',
    scope: '内容管理；上架审核；关于页；首页的广场最新供需和最近分账。',
    outcome: '运营人员能把不该挂的项目和帖子拿下来；关于页讲清平台是什么、不做什么。',
    status: 'built'
  },
  {
    id: 'B16',
    name: '演示数据',
    scope: '演示标记；生意库模板；各类参与方；铺满各阶段的演示项目；广场帖子与互评；演示路线。',
    outcome: '打开平台就看得出它是干什么的：有人、有项目、有分账记录，而且每一条都标着 Demo。',
    status: 'building'
  },
  {
    id: 'B17',
    name: '部署',
    scope: '选定部署方式；创建线上数据库；线上核对本地验证不了的几项。',
    outcome: '一个可以分享的链接。',
    status: 'planned'
  }
]
