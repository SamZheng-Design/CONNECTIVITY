# DeepConnect 平台 · 功能拆解清单

## 0. 这份文件怎么用

**用途**：把平台现有的全部功能一层层拆到"一个动作"为止，供按新的开发框架重新归位。本文只陈述"现在有什么"，不含评价和建议。

**来源**：2026-12-23 从代码里抽出来的——路由、表单字段、输入限制、提示文案、数据表结构、纯计算的规则。对应提交 `bf5b91b`。

**层级**：域 → 模块 → 功能 → 动作。每个动作尽量写全六项：

- 入口：网址。`GET` 是打开页面，`POST` 是提交表单。
- 谁能做
- 前提：阶段、认证级别、别的条件
- 输入：表单字段和限制
- 结果：改了什么数据、之后发生什么
- 办不成的情形

**编号**：每一条有稳定编号，例如 `PRJ-8.3.2`。归位时请保留编号，方便核对有没有漏。

**状态标记**：

| 标记 | 意思 |
|---|---|
| （无标记） | 已做，有自动测试 |
| 【模拟】 | 已做，但对接的外部服务是假的 |
| 【部分】 | 做了一部分，缺什么写在条目里 |
| 【占位】 | 页面在，内容没有 |
| 【没做】 | 登记过或定义过，没有代码 |

**没有逐条核实的**：每个动作的"办不成的情形"取自各功能的提示文案，没有逐条在浏览器里触发过；个别动作的前提是照路由代码读出来的，标了"照代码判断"。

**全书目录**

| 域 | 编号前缀 | 内容 |
|---|---|---|
| 词表 | `DIC` | 全站通用的概念和枚举值 |
| 公开区 | `PUB` | 首页、生意库、Marketplace、广场、名片、关于 |
| 账户区 | `ACC` | 登录、身份、认证、个人主页、消息 |
| 项目区 | `PRJ` | 项目骨架和八个页签 |
| 运营后台 | `OPS` | 审核、模板、下架 |
| 规则引擎 | `ENG` | 不碰数据库的纯计算 |
| 平台底座 | `PLT` | 请求、数据、外部服务、界面 |
| 工程支撑 | `DEV` | 工程图、测试、运维、演示数据 |
| 规则 | `RUL` | 核心规则和数据库把关 |
| 数据 | `DAT` | 44 张表 |
| 缺口 | `GAP` | 没做的、定义了没接上的 |

**按平台的五个模块看**

上面的编号是按“公开区、账户区、项目区……”排的，没有改。照平台的五个模块（身份、商业、利益、合约、清结算）和 Connectivity 底座来看，每一段归在这里。站内工程图 `/blueprint` 用的是同一套分法（`WORKFLOW.md` DR-067）。

| 模块 | 回答什么问题 | 对应的编号 |
|---|---|---|
| 身份 | 他是谁、能代表谁、守不守约 | ACC-1 登录和注册；ACC-2 账户与身份；ACC-3 认证；PUB-5 公开名片（含互评）；PUB-6 Track record |
| 商业 | 这门生意本身成不成立 | PUB-2 生意库；PRJ-2 生意里的经营账（PRJ-2.1 到 2.9） |
| 利益 | 几方参与、各出什么、各得什么 | PRJ-2 生意里的角色和投资权益（PRJ-2.10 到 2.17）；PRJ-3 各方；PRJ-4 方案和确认；PRJ-5 募资；PUB-3 Marketplace |
| 合约 | 谈定的条件落成约定，投入兑现 | PRJ-6 合约；PRJ-7 到位和项目账户 |
| 清结算 | 实际发生了什么、该分多少、付没付到 | PRJ-8 结算 |
| Connectivity 底座 | 五个模块共用的部分 | PRJ-1 项目骨架；ACC-4 个人主页；ACC-5 消息；PUB-1 首页；PUB-4 广场；PUB-7 关于；OPS 运营后台；PLT 平台底座 |
| 规则引擎 | 各模块背后的算法 | ENG-1 经营账计算（商业）；ENG-2 条款和分账（利益、清结算）；ENG-3 阶段流转（底座）；ENG-4 权限判定（身份）；ENG-5 积分计算（身份） |
| 工程支撑 | 不是产品功能 | DEV |

几处跨着两个模块的：

- “生意”那一页（PRJ-2）同时放着经营账和分配条款。页面没有拆，页内各段标了属于商业还是利益；代码目录 `features/model` 在工程图上登记在商业下。
- 运营后台（OPS）整个归在底座。它的栏目各自服务于一个模块：认证审核（OPS-2）是身份，模板管理（OPS-3）是商业，上架审核（OPS-4）是利益。
- “我的权益”（ACC-4.2）在个人主页里，显示的是清结算的结果。

---

## DIC 词表

归位时这些概念要原样带走，它们贯穿所有功能。

### DIC-1 人和身份

| 编号 | 概念 | 说明 |
|---|---|---|
| DIC-1.1 | 账户 | 登录的人，一个手机号一个 |
| DIC-1.2 | 主体 | 签约、出钱、收钱的一方。两种：个人、企业 |
| DIC-1.3 | 代表关系 | 账户能代表哪个企业。两种范围：管理员、经办人 |
| DIC-1.4 | 当前身份 | 一个账户此刻以哪个主体的名义在操作，可以切换 |
| DIC-1.5 | 认证级别 | 已注册 → 已实名 → 已开户，挂在主体上 |
| DIC-1.6 | 运营人员 | 按手机号登记的名单，站点上没有页面可以改 |
| DIC-1.7 | 演示标记 | 账户、主体、项目上都有，定了不能改 |

### DIC-2 认证级别对应能做的事

| 要求的级别 | 动作 |
|---|---|
| 已注册 | 关注项目、在广场发帖、（在项目里讨论【没做】） |
| 已实名 | 发起项目、看 Marketplace 详情、认购、评价共事过的人、（确认方案——定义了但入口上没有查，见 GAP-2.1） |
| 已开户 | 签约、出资、收款 |

### DIC-3 项目里的五种关系

发起方、成员、申请中、关注、项目外。

各自能做的动作（13 种）：看摘要、看全部内容、关注、申请加入、讨论【没做】、改生意怎么算、发布方案、确认方案、发布项目、邀请、审批申请、推进阶段、终止项目。

| 关系 | 草稿阶段 | 进行中的阶段 | 结束或已终止 |
|---|---|---|---|
| 发起方 | 看、改生意、发布项目、邀请、终止 | 看、确认方案、改生意、发布方案、邀请、审批、推进、终止 | 只能看 |
| 成员 | 看不到 | 看全部、确认方案 | 只能看 |
| 申请中 | 看不到 | 看摘要 | 看摘要 |
| 关注 | 看不到 | 看摘要、申请加入 | 看摘要 |
| 项目外 | 看不到 | 公开项目：看摘要、申请加入、关注；仅邀请的项目：看不到 | 公开项目看摘要 |

### DIC-4 项目的九个阶段

草稿 → 组局 → 确认 → 募资 → 签约 → 到位 → 运营 → 结束；另有"已终止"。

允许的流转：

| 从 | 可以到 |
|---|---|
| 草稿 | 组局 |
| 组局 | 确认 |
| 确认 | 募资、签约（跳过募资）、退回组局 |
| 募资 | 签约、退回确认 |
| 签约 | 到位、退回组局、退回募资 |
| 到位 | 运营、退回签约 |
| 运营 | 结束 |
| 任何没结束的阶段 | 已终止 |

四类事只能在对应的阶段办：募资和认购在"募资"；生成和签署合约在"签约"；出资到位和核验在"到位"；结算和分配在"运营"。

阶段对到平台状态机的六个项目状态上，阶段条下面一行显示：

| 阶段 | 项目状态 |
|---|---|
| 草稿、组局、确认 | 共创 |
| 募资 | 方案就绪 |
| 签约、到位 | 投资参与确认 |
| 运营 | 经营（进入运营那一步同时跨过"投入落地"） |
| 结束 | 完成 |

状态只由阶段推出来，不另外存。已终止不在这条线上。

### DIC-5 生意和角色

| 编号 | 概念 | 取值 |
|---|---|---|
| DIC-5.1 | 生意库三层 | 行业 → 业务 → 店型 |
| DIC-5.2 | 模板版本状态 | 草稿、已发布、已停用（只能往前走） |
| DIC-5.3 | 规模项 | 由数据定义的量，例如场地数、场次、学员数 |
| DIC-5.4 | 参数的流向 | 收入、成本、投入、说明 |
| DIC-5.5 | 参数的来源 | 事实、外部参考、假设、待补 |
| DIC-5.6 | 和模板的关系 | 沿用、已修改、新增 |
| DIC-5.7 | 角色类别 | 出钱、出力、出资源、统筹 |
| DIC-5.8 | 角色在哪一段拿钱 | 成本段、分配段 |
| DIC-5.9 | 成本段的拿钱办法 | 固定金额、按基数分成、分剩下的 |
| DIC-5.10 | 分成的基数 | 收入、利润、可分配收入 |
| DIC-5.11 | 参与 | 一个主体在一个角色上承担几份。全站以"一行参与"为最小单位 |

### DIC-6 三类投资权益

| 编号 | 概念 | 说明 |
|---|---|---|
| DIC-6.1 | 一份带什么 | 是不是借款、带几份收入分成、带几股。分成和持股可以合并持有 |
| DIC-6.2 | 债权条款 | 年利率、一年几期、共几期、还款方式（按期付息到期还本 / 等额本金） |
| DIC-6.3 | 收入分成条款 | 分可分配收入的百分之几、共几份 |
| DIC-6.4 | 股权 | 剩下的归股东，留在项目里 |
| DIC-6.5 | 留存 | 账上的钱 − 各方投进来的钱 − 还没补的欠款 |
| DIC-6.6 | 约束 | 借钱的角色不能同时分成或持股；至少一个角色持股 |

### DIC-7 钱和账

| 编号 | 概念 | 取值 |
|---|---|---|
| DIC-7.1 | 金额 | 一律存整数"分"，页面上填"元" |
| DIC-7.2 | 台账方向 | 进、出 |
| DIC-7.3 | 台账种类 | 出资到位、经营收款、付款、经营支出、更正【没做】 |
| DIC-7.4 | 钱的性质 | 投资款、借款、收入、成本、支出、分配、利息、本金、分成、分红、更正 |
| DIC-7.5 | 结算期状态 | 录数据、各方确认、已分配 |
| DIC-7.6 | 分账行状态 | 待确认、已确认、有异议、已付 |
| DIC-7.7 | 欠款状态 | 还欠着、已补完、本人已放弃 |
| DIC-7.8 | 股东决议种类 | 分红、清算 |
| DIC-7.9 | 决议状态 | 等确认、已执行、作废 |
| DIC-7.10 | 决议行状态 | 待确认、已确认、不同意、已付 |

### DIC-8 其它状态

| 编号 | 对象 | 状态 |
|---|---|---|
| DIC-8.1 | 认证申请 | 待审核、已通过、已驳回 |
| DIC-8.2 | 方案版本 | 当前版、已被取代 |
| DIC-8.3 | 方案确认 | 认可事、认可利 |
| DIC-8.4 | 合约 | 待签、已签、作废 |
| DIC-8.5 | 募资要约 | 开着、已停 |
| DIC-8.6 | 应到位 | 待交、已交待核验、已核验；两种：现金、非现金 |
| DIC-8.7 | 帖子 | 种类：我有、我要、动态；状态：开着、已关闭 |
| DIC-8.8 | 上架 | 挂着、已拿下 |
| DIC-8.9 | 项目公开范围 | 仅邀请、公开 |
| DIC-8.10 | 通知种类 | 待签约、待出资或交付、待确认分账（分红清算也用它）、结算要商量、待确认方案【没做】 |

---

## PUB 公开区

### PUB-1 首页

- **PUB-1.1 打开首页** `GET /` · 所有人
  - PUB-1.1.1 平台介绍。
  - PUB-1.1.2 当前该做的那一件事：没登录显示"登录或注册"，登录后显示"账户与身份"。
  - PUB-1.1.3 公开项目的卡片流，最多 24 张。
  - PUB-1.1.4 广场最新供需，最多 4 条。
  - PUB-1.1.5 最近分账，最多 4 条。
  - PUB-1.1.6 协作步骤的说明。
  - PUB-1.1.7 全部入口及各自开没开。
- **PUB-1.2 按行业和阶段筛选项目**【没做】

### PUB-2 生意库

- **PUB-2.1 生意库首页** `GET /library` · 所有人 · 列出全部行业。
- **PUB-2.2 行业页** `GET /library/:行业` · 所有人 · 列出这个行业下的业务。
- **PUB-2.3 业务页** `GET /library/:行业/:业务` · 所有人 · 列出这类生意下的店型。
- **PUB-2.4 店型页** `GET /library/sbu/:店型编号` · 所有人看摘要
  - PUB-2.4.1 模型摘要：规模项、参数。
  - PUB-2.4.2 默认角色和各自的条款。
  - PUB-2.4.3 投资权益的默认条款。
  - PUB-2.4.4 版本记录。
  - PUB-2.4.5 用这个店型发起的项目。
  - PUB-2.4.6 结算方式：按期循环 / 一次性。（只记录和显示，结算时没有用到，见 GAP-2.4）

### PUB-3 Marketplace

- **PUB-3.1 列表** `GET /marketplace` · 所有人
  - PUB-3.1.1 只列还开着要约、还收得进钱的公开项目。
  - PUB-3.1.2 按还差多少排，差得多的在前。
  - PUB-3.1.3 被运营后台拿下的项目不显示。
- **PUB-3.2 看详情** · 要已实名；没达到时带去认证。
- **PUB-3.3 项目对比**【没做】

### PUB-4 广场

- **PUB-4.1 广场** `GET /plaza` · 所有人 · 列出还开着的帖子；被拿下的不显示。
- **PUB-4.2 帖子页** `GET /plaza/:帖子编号` · 所有人
- **PUB-4.3 发帖** `POST /plaza/posts`
  - 谁：已登录、已注册。
  - 输入：种类（我有 / 我要 / 动态）；标题 1–60 字；正文最多 2000 字；可选关联的项目和角色。
  - 结果：新建一条帖子，以当前身份的名义。
  - 办不成：标题不对；正文太长；没选种类；关联的角色不属于公开项目。
- **PUB-4.4 关闭自己的帖子** `POST /plaza/close`
  - 谁：发帖人本人。
  - 办不成：没找到；不是你发的。
- PUB-4.5 帖子不能删除，发帖人和种类不能改（数据库把关）。

### PUB-5 公开名片

- **PUB-5.1 名片页** `GET /u/:主体编号` · 所有人，不登录也能看
  - PUB-5.1.1 做过哪些项目、承担过什么角色。
  - PUB-5.1.2 总分、信用分、分项能力分、评级分。没有样本显示"暂无"。
  - PUB-5.1.3 收到的评价。
  - PUB-5.1.4 不显示任何项目里的金额。
- **PUB-5.2 评价共事过的人** `POST /p/:项目编号/ratings`
  - 谁：已实名，是这个项目的成员。入口放在项目的"各方"页上。
  - 输入：被评的主体、角色类别、1–5 星、评语最多 300 字。
  - 结果：记一条评价；再评一次是改星数，不新增。
  - 办不成：没找到这个人；你做不了这个评价；这个人在项目里没有承担角色。
  - 评价不能删除，评价人和被评人不能改（数据库把关）。

### PUB-6 Track record

- **PUB-6.1 累计页** `GET /track-record` · 所有人
  - PUB-6.1.1 平台累计：分出去的钱、分过钱的项目、结算过的期数、分到钱的各方。
  - PUB-6.1.2 已完成的项目列表。
  - PUB-6.1.3 演示项目单独累计、单独标出。
  - PUB-6.1.4 只统计走到分账的项目。

### PUB-7 关于

- **PUB-7.1 关于页** `GET /about` · 所有人 · 平台是什么、怎么运转、不做什么、"示意"的含义。

---

## ACC 账户区

### ACC-1 登录和注册

- **ACC-1.1 填手机号** `GET /login` · 所有人
- **ACC-1.2 发验证码** `POST /login` 【模拟】
  - 输入：11 位大陆手机号。
  - 结果：生成 6 位验证码，10 分钟有效；之前没用的验证码作废；跳到第二步。
  - 办不成：同一个号码 10 分钟内超过 5 次，提示太频繁；验证码没发出去。
  - 模拟：不发短信，验证码直接显示在第二步的页面上。
- **ACC-1.3 填验证码** `GET /login/code` · 页面上手机号打码显示。
- **ACC-1.4 核对并登录** `POST /login/code`
  - 输入：验证码。最多试 5 次。
  - 结果：新号码同时注册——建账户、建个人主体；建会话，30 天有效；回到原来那一页。四步同一批提交。
  - 办不成：验证码不对（显示剩余次数）；已用过；已过期；试错次数用完。
- **ACC-1.5 退出登录** `POST /logout`
- **ACC-1.6 回到原处** · 被带去登录或认证后回到原页面；只接受站内地址。
- ACC-1.7 验证码和登录凭证在数据库里只存摘要。

### ACC-2 账户与身份

- **ACC-2.1 账户与身份页** `GET /me/account` · 已登录 · 当前身份、可以代表的全部主体、各自的认证级别。
- **ACC-2.2 切换身份** `POST /identity`
  - 输入：要切到的主体。
  - 前提：只能切到自己有权代表的主体。
  - 结果：会话的当前身份改掉，回到原处。
- **ACC-2.3 添加企业** `POST /me/account/companies`
  - 输入：企业名称 2–60 字。
  - 结果：新建企业主体，添加的人成为管理员。
  - 限制：一个账户最多 20 家；同一个人不能建两家同名的。
- **ACC-2.4 改个人称呼** `POST /me/account/name`
  - 输入：1–30 字。
  - 前提：还没实名。实名之后以认证的姓名为准，不能改。
- ACC-2.5 每一次写入记一条操作记录。

### ACC-3 认证

- **ACC-3.1 认证页** `GET /verify` · 已登录
  - ACC-3.1.1 当前身份的级别。
  - ACC-3.1.2 办理入口。
  - ACC-3.1.3 三个级别各自能做什么。
  - ACC-3.1.4 企业的代表名单。
  - ACC-3.1.5 示例号码，供看演示的人用。
  - ACC-3.1.6 通过之后给出"回到之前那一页"。
- **ACC-3.2 提交个人实名** `POST /verify/person` 【模拟】
  - 前提：当前身份是个人。
  - 输入：姓名 2–30 字；18 位身份证号（核对格式和校验位）。
  - 结果：建一份待审核的申请。证件号原文不存，只存打码的写法和摘要。
  - 办不成：当前身份是企业；已有一份在审；已经通过；24 小时内超过 5 次。
- **ACC-3.3 提交企业认证** `POST /verify/company` 【模拟】
  - 前提：当前身份是企业；提交人是管理员；提交人本人已实名。
  - 输入：企业名称；18 位统一社会信用代码；法定代表人姓名。
  - 办不成：当前身份是个人；不是管理员；本人没实名；其余同上。
- **ACC-3.4 授权经办人** `POST /verify/operators`
  - 前提：企业的管理员；企业已认证；被授权的人已实名。
  - 输入：对方的手机号、范围。
  - 限制：一家企业最多 20 个。
- **ACC-3.5 撤销经办人** `POST /verify/operators/revoke` · 企业的管理员。
- **ACC-3.6 办理开户** `POST /verify/onboard` 【模拟】
  - 前提：已实名；企业只能由管理员办。
  - 结果：主体升为"已开户"。
  - 办不成：没认证；不是管理员；现在办不了。
  - 模拟：点一下即视为办完。只有电子签和支付都是模拟实现时才允许；接入真实服务后这个入口自己关上。
- **ACC-3.7 门槛** · 一件事要求某个级别而没达到时：没登录带去登录，级别不够带去认证，并记下原处。
- ACC-3.8 约束：同一个证件只能认证一个主体；一个主体同一时间只有一份待审的申请、只有一份通过的申请（数据库把关）。

### ACC-4 个人主页

- **ACC-4.1 个人主页** `GET /me` · 已登录
  - ACC-4.1.1 待办【占位】：页面写着"现在没有待办"。
  - ACC-4.1.2 项目看板：我发起的、我参与的、我关注的、我代表的企业的；最多 50 个。
  - ACC-4.1.3 按进度看。
- **ACC-4.2 我的权益** `GET /me/holdings` · 已登录 · 每个项目每个角色应得多少、已得多少。

### ACC-5 消息

- **ACC-5.1 消息页** `GET /me/messages` · 已登录
  - ACC-5.1.1 列出需要本人亲自办的事，每条能点过去。
  - ACC-5.1.2 一个账户代表几个身份，在这里一起看。
- **ACC-5.2 全部标为已读** `POST /me/messages/read`
- **ACC-5.3 页头的未读数**
- **ACC-5.4 发通知的规则**
  - ACC-5.4.1 通知和那件事同一批写入。
  - ACC-5.4.2 办完就销掉，不再催。
  - ACC-5.4.3 同一件事只通知一次（数据库唯一索引）。
  - ACC-5.4.4 通知不能删除，目标不能改。
- **ACC-5.5 谁在发**
  - ACC-5.5.1 合约生成时 → 每个当事方"待签约"。
  - ACC-5.5.2 列出应到位清单时 → 每个当事方"待出资或交付"。
  - ACC-5.5.3 分账单算出来时 → 每一行的当事方"待确认分账"。
  - ACC-5.5.4 这一期钱不够付 → 分账单上的每一方和发起方"结算要商量"。
  - ACC-5.5.5 有人提异议 → 其他各方和发起方"结算要商量"。
  - ACC-5.5.6 提出分红或清算 → 每个股东"待确认"。
  - ACC-5.5.7 方案发布 → 每个成员"待确认方案"【没做】。

---

## PRJ 项目区

一个项目一个编号（形如 `P-XXXXXX`），项目页有八个页签：概览、生意、各方、方案、募资、合约、到位、结算。八个页面共用同一条页签，按模块分组：商业（生意）、利益（各方、方案、募资）、合约（合约、到位）、清结算（结算）；概览不归组。

### PRJ-1 项目骨架

- **PRJ-1.1 发起项目页** `GET /projects/new` · 要已实名
- **PRJ-1.2 建立项目** `POST /projects/new`
  - 谁：已实名的当前身份。
  - 输入：名称 1–60 字；一句话简介 1–200 字；背景最多 2000 字。
  - 结果：新建项目，阶段是"草稿"，范围是"仅邀请"；当前身份成为发起方；生成项目编号；记一条动态。
  - 办不成：模板不能用来发起项目。
- **PRJ-1.3 项目页 · 概览** `GET /p/:项目编号`
  - PRJ-1.3.1 谁能看：公开项目所有人看摘要，成员看全部；不是成员的人打开未公开的项目，按"页面不存在"处理。
  - PRJ-1.3.2 阶段条：九个阶段，标出现在在哪。下面一行是项目状态（DIC-4），项目外的人也看得到；已终止的项目没有这一行。
  - PRJ-1.3.3 八个页签，按商业、利益、合约、清结算分组。只列出这个身份打得开的：发起方和成员看到八个，项目外的人只看到概览和募资。
  - PRJ-1.3.4 行动面板：这个身份在这个阶段现在该做的那一件事。
  - PRJ-1.3.5 成员名单、待审批的申请。
  - PRJ-1.3.6 动态：最近 30 条。
  - PRJ-1.3.7 下一阶段的入口，以及推不动时还差什么。
- **PRJ-1.4 发布项目** `POST /p/:项目编号/publish`
  - 谁：发起方，草稿阶段。
  - 输入：公开范围（仅邀请 / 公开）。
  - 结果：阶段从"草稿"到"组局"；记下发布时间；记一条动态。
- **PRJ-1.5 关注** `POST /p/:项目编号/follow` · 要已注册 · 项目外的人。
- **PRJ-1.6 申请加入** `POST /p/:项目编号/apply`
  - 谁：已登录；项目外的人或关注的人。
  - 输入：留言最多 200 字。
  - 结果：成为"申请中"；记一条动态。
- **PRJ-1.7 审批申请** `POST /p/:项目编号/applications`
  - 谁：发起方。
  - 输入：哪一方、接受还是拒绝。
  - 结果：接受则成为成员。
  - 办不成：这件事刚才已经被办过了。
- **PRJ-1.8 生成邀请链接** `POST /p/:项目编号/invites`
  - 谁：发起方。
  - 输入：说明最多 60 字；可选一个角色（表示这封邀请是冲着哪个角色去的）。
  - 结果：生成一个邀请码。
  - 照代码判断：表里有"最多用几次""哪天过期"两个字段，入口上没有输入，一律不限。
- **PRJ-1.9 邀请入口** `GET /p/:项目编号/join/:邀请码` · 所有人 · 显示项目是什么、谁发起的、发起方的说明。
- **PRJ-1.10 凭邀请加入** `POST /p/:项目编号/join/:邀请码`
  - 谁：已登录。
  - 结果：直接成为成员，不用审批；邀请的已用次数加一。
  - 办不成：邀请链接不能用了（已撤销、已过期、次数用完）。
- **PRJ-1.11 推进阶段** `POST /p/:项目编号/advance`
  - 谁：发起方。
  - 输入：目标阶段。只能是 DIC-4 允许的流转。
  - 结果：阶段改掉，记一条动态。
  - 办不成：条件没满足，逐条说出还差什么（PRJ-1.12）。
- **PRJ-1.12 进入各阶段的条件**（往回退不查）
  - PRJ-1.12.1 进"确认"：有一版发布的方案；非资金角色都有人承担。
  - PRJ-1.12.2 进"募资"：有方案，且每个成员都对当前版做完两项确认；非资金角色都有人承担；项目里有资金角色（没有就提示直接去签约）。
  - PRJ-1.12.3 进"签约"：有方案且全员确认；每个角色都有人承担；没有还开着的要约。
  - PRJ-1.12.4 进"到位"：至少有一行参与；每一行参与都签完了依据当前方案的合约。
  - PRJ-1.12.5 进"运营"：开了项目账户；列了应到位清单；每一项都核验了。
  - PRJ-1.12.6 进"结束"：至少完成过一期结算；没有未分完的期；没有未了结的欠款；项目账上没有钱。
- **PRJ-1.13 终止项目** `POST /p/:项目编号/terminate`
  - 谁：发起方，任何没结束的阶段。
  - 输入：原因 10–200 字。
  - 结果：阶段变为"已终止"；之后只能看；不可恢复（数据库把关）。
- **PRJ-1.14 项目卡片** · 首页、Marketplace、个人看板共用同一张。
- **PRJ-1.15 讨论**【没做】
- PRJ-1.16 项目不能删除；一个项目只有一个发起方（数据库把关）。

### PRJ-2 生意（经营账和条款）

页面 `GET /p/:项目编号/model` · 成员能看。下面的写入都要求：发起方，且项目没结束。

**经营账**

- **PRJ-2.1 套用模板** `POST …/model/apply`
  - 输入：一个已发布的模板版本。
  - 结果：把那一版的规模项、参数、角色、投资权益条款原样抄进项目，并记下出处。抄完两边各走各的。
  - 办不成：项目已经有内容了；选的这一版不能用。
- **PRJ-2.2 加一个规模项** `POST …/model/quantities` · 输入：名字 1–20 字；标识（小写字母开头，2–24 位）；取值 0–999999 的整数；单位最多 12 字。
- **PRJ-2.3 改规模项的取值** `POST …/model/quantities/set` · 结果：跟着它变的参数一起按比例变。
- **PRJ-2.4 删规模项** `POST …/model/quantities/remove` · 办不成：还有参数跟着这个量变。
- **PRJ-2.5 加一条参数** `POST …/model/parameters`
  - 输入：名字 1–40 字；流向（DIC-5.4）；金额（元，最多两位小数；"待补"可以不填）；单位；来源（DIC-5.5）；跟着哪个规模项变（可选）；第几期发生（0–999，不填表示每期都发生）。
- **PRJ-2.6 改参数金额** `POST …/model/parameters/set` · 结果：从模板抄来的那一条标成"已修改"，并保留原来的数。
- **PRJ-2.7 删参数** `POST …/model/parameters/remove`
- **PRJ-2.8 经营账的显示**
  - PRJ-2.8.1 收入、成本、利润、可分配收入分开显示。
  - PRJ-2.8.2 每条参数标来源，以及和模板的关系。
  - PRJ-2.8.3 "待补"的参数单独列出，不当作 0。
  - PRJ-2.8.4 试算：改规模项后收入成本跟着动。
- **PRJ-2.9 由上传的资料生成参数草稿**【没做】

**角色**

- **PRJ-2.10 加一个角色** `POST …/model/roles`
  - 输入：名字 1–20 字；类别（DIC-5.7）；在哪一段（成本段 / 分配段）；拿钱办法（DIC-5.9）；金额或比例（0–100%，一位小数）；基数（DIC-5.10）；付款顺位 0–999；算法说明最多 120 字；贡献条款、收益条款各最多 200 字。
- **PRJ-2.11 改一个角色拿多少** `POST …/model/roles/set`
- **PRJ-2.12 删角色** `POST …/model/roles/remove` · 办不成：这个角色已经在用了。

**投资权益**

- **PRJ-2.13 定一个角色的一份带什么** `POST …/model/roles/rights`
  - 输入：是不是借款；带几份收入分成（0–9999）；带几股（0–9999）。
  - 办不成：债权不能和收入分成、股权合在同一份里。
- **PRJ-2.14 定下或取消债权条款** `POST …/model/capital/debt`
  - 输入：年利率（%，两位小数，可以是 0）；一年几期；共几期（1–1200）；还款方式（DIC-6.2）；或者清空。
- **PRJ-2.15 定下或取消收入分成条款** `POST …/model/capital/share`
  - 输入：分可分配收入的百分之几；共几份（1–100 万）；或者清空。
- **PRJ-2.16 "还差什么"**
  - PRJ-2.16.1 权益没填齐时，分配段不硬算，页面逐条列出差什么。
  - PRJ-2.16.2 这张单子和发布方案、结算用的是同一张。
- **PRJ-2.17 这一页的试算** · 只照条款算，不看谁认了多少，所以借款的本息没有扣，页面上写明。

### PRJ-3 各方（参与）

页面 `GET /p/:项目编号/roles` · 成员能看。写入要求：发起方，且项目没结束。

- **PRJ-3.1 指派** `POST …/roles/participations`
  - 输入：角色；一位已加入的成员；份数（1–9999999 的整数）；说明最多 200 字。
  - 结果：新增一行参与。
  - 办不成：这一方已经在这个角色上了。
- **PRJ-3.2 改份数** `POST …/roles/units`
- **PRJ-3.3 去掉一方** `POST …/roles/remove`
- **PRJ-3.4 冲着一个角色发邀请** · 同 PRJ-1.8，带上角色。
- **PRJ-3.5 参与账的显示**
  - PRJ-3.5.1 每个角色：条款、总量、已有哪些人承担、各几份。
  - PRJ-3.5.2 每一行参与试算能拿多少，写明凭什么。
  - PRJ-3.5.3 借款的本息照这一方认购的金额和填的年利率算，算还款计划的第 1 期。
  - PRJ-3.5.4 一人兼两个角色就是两行。
- **PRJ-3.6 评价入口** · 见 PUB-5.2。
- PRJ-3.7 已终止的项目不能新增参与（数据库把关）。

### PRJ-4 方案和确认

页面 `GET /p/:项目编号/proposal` · 成员能看：当前这一版、确认进度、历史版本。

- **PRJ-4.1 发布一版方案** `POST …/proposal/versions`
  - 谁：发起方。
  - 输入：改动说明最多 500 字。
  - 结果：版本号加一；把经营账、角色条款、参与、投资权益条款、试算结果整份抄成快照；上一版标成"已被取代"；记一条动态。快照之后不能改。
  - 办不成：项目还没有角色；投资权益没填齐（逐条说清差什么）。
- **PRJ-4.2 确认** `POST …/proposal/confirmations`
  - 谁：发起方和成员。
  - 输入：版本；确认哪一件（认可事 / 认可利）；一句话最多 200 字。
  - 结果：记一条确认。记下就撤不回。
  - 办不成：这一件你已经认过了；只能确认当前版。
- **PRJ-4.3 快照的显示**
  - PRJ-4.3.1 收入分成全部认满时合计分多少。
  - PRJ-4.3.2 每一行参与的持股和试算所得。
  - PRJ-4.3.3 借款本息的算法说明。
- PRJ-4.4 确认绑定版本号：出新版本后所有人重新确认。
- PRJ-4.5 方案版本和确认记录不能改、不能删（数据库把关）。
- **PRJ-4.6 资料的上传与查看**【没做】
- **PRJ-4.7 由线下纪要生成方案草稿**【没做】
- **PRJ-4.8 发布后提醒成员去确认**【没做】

### PRJ-5 募资

页面 `GET /p/:项目编号/funding` · 看得到这个项目的人都能看条件和剩余份数；已认名单只有成员能看。

- **PRJ-5.1 开一份要约** `POST …/funding/offers`
  - 谁：发起方，"募资"阶段。
  - 输入：一个资金角色；每份多少元；共几份；起认几份；截止日；说明最多 500 字。
  - 办不成：这个角色不能开放认购；这个角色已经在募资了。
- **PRJ-5.2 停止认购** `POST …/funding/close`
  - 谁：发起方。不看阶段，还开着的要约随时可以停。
  - 结果：已认下的份数不受影响。
- **PRJ-5.3 认购** `POST …/funding/subscribe`
  - 谁：已实名，"募资"阶段。
  - 输入：哪份要约；几份；附言最多 200 字。
  - 结果：记一笔认购；自动新增一行参与，和手工指派的完全一样；认购人还不是成员的话成为成员；记一条动态。四步同一批提交。
  - 办不成：已经停止认购；过了截止日；低于起认份数；剩下的份数不够；你在这一份上已经认过了。
- **PRJ-5.4 撤回认购** `POST …/funding/withdraw`
  - 谁：本人。
  - 办不成：要约已经停了。
- **PRJ-5.5 要约卡片上写的权益** · 借款显示年利率、期数、还款方式；分成加持股显示每份带几份分成、几股，以及全部认满时合计分多少。
- PRJ-5.6 规则
  - PRJ-5.6.1 认购只选份数，选不了条件。
  - PRJ-5.6.2 总量封顶、先到先得，由数据库把关。
  - PRJ-5.6.3 有人认购之后要约的条件不能改；要约不能删。
  - PRJ-5.6.4 认购不是付款。

### PRJ-6 合约

页面 `GET /p/:项目编号/contracts` · 成员能看：合约清单、签署进度、每份的全文。

- **PRJ-6.1 生成合约** `POST …/contracts/generate`
  - 谁：发起方，"签约"阶段。
  - 结果：按当前这版方案，给每一行参与生成一份待签的合约；给每个当事方发"待签约"的通知。
  - 办不成：还没有发布过方案；没有需要新生成的。
- **PRJ-6.2 签署** `POST …/contracts/sign` 【模拟】
  - 谁：当事方本人，要已开户，"签约"阶段。
  - 结果：合约变成"已签"；记一条签署记录，带电子签服务给的编号；销掉对应的通知。
  - 办不成：这一份不是你的；已经签过了；方案出了新版，这一份是照旧方案出的。
  - 模拟：点一下即视为签署。
- **PRJ-6.3 合约文本的内容**
  - PRJ-6.3.1 经济条款从方案快照里抄，不读项目当前的数。
  - PRJ-6.3.2 写明计算依据、持股多少、借款的年利率和还款方式。
  - PRJ-6.3.3 写明归股东的钱留在项目里，不在当期支付。
- PRJ-6.4 规则
  - PRJ-6.4.1 一行参与一份；一人两角就是两份，分开签。
  - PRJ-6.4.2 出新方案时待签的作废；已签的不动，留着可查，但不算进签署进度。
  - PRJ-6.4.3 合约内容生成后不能改；已签的不能再变；合约和签署记录不能删（数据库把关）。
- **PRJ-6.5 用一句话提出修改**【没做】
- **PRJ-6.6 签署前核对合约与角色条款是否一致**【没做】

### PRJ-7 到位和项目账户

页面 `GET /p/:项目编号/ledger` · 成员能看：账户、应到位清单、到位进度。下面的动作都在"到位"阶段办。

- **PRJ-7.1 开立项目账户** `POST …/ledger/account` 【模拟】
  - 谁：发起方。
  - 结果：记下支付机构给的账户编号。
  - 办不成：这个项目已经有账户了。
- **PRJ-7.2 按合约列清单** `POST …/ledger/list`
  - 谁：发起方。
  - 结果：每一行参与一项应到位。出钱的金额取自认购，不让手填；出场地出时间的写明要交付什么。给每个当事方发"待出资或交付"的通知。
  - 办不成：项目还没有账户；还有合约没签完；没有新的要列。
- **PRJ-7.3 交付** `POST …/ledger/deliver` 【模拟】
  - 谁：本人，要已开户。
  - 输入：说明最多 200 字。
  - 结果：这一项变成"已交待核验"。
  - 办不成：这一项你已经标过了。
- **PRJ-7.4 核验** `POST …/ledger/verify`
  - 谁：发起方。
  - 结果：这一项变成"已核验"，之后改不动。现金出资同时往台账追加一笔"出资到位"，性质照角色记成投资款或借款。同一批提交。
  - 办不成：已经核验过了；还没人说交了。
- **PRJ-7.5 打回** `POST …/ledger/return` · 发起方 · 结果：这一项回到"待交"，让本人重新交。
- PRJ-7.6 规则
  - PRJ-7.6.1 "已到位多少"由台账加总，不单独存。
  - PRJ-7.6.2 非现金贡献不走项目账户，不记流水。
  - PRJ-7.6.3 同一项出资最多记一次流水；金额列出后不能改（数据库把关）。
- **PRJ-7.7 支出计划**【没做】

### PRJ-8 结算

页面 `GET /p/:项目编号/settlement` · 成员能看。下面的动作都在"运营"阶段办。

**PRJ-8.1 页面上显示的**

- PRJ-8.1.1 账户概要：账上余额、其中投入款、投入款里借来的、经营收款结余、还欠各方。
- PRJ-8.1.2 当前这一期。
- PRJ-8.1.3 股东的钱：留存、现在最多能分红多少、正在等确认的决议、以前的决议。
- PRJ-8.1.4 已结算的期：每期的收入、成本、经营结余、可分配收入、本期归股东、每一行分账。
- PRJ-8.1.5 欠款。
- PRJ-8.1.6 台账：每一笔的日期、种类、性质、摘要、金额、流水号。

**PRJ-8.2 一期的流程**

- **PRJ-8.2.1 开一期** `POST …/settlement/periods`
  - 谁：发起方。 输入：期次名称 1–40 字。
  - 办不成：上一期还没结算完；有一次分红或清算还等着股东确认。
- **PRJ-8.2.2 录经营数据** `POST …/settlement/figures`
  - 谁：发起方。 输入：实际收入、实际成本（元）；数据来源最多 200 字。
  - 办不成：这一期已经核算过了。
- **PRJ-8.2.3 核算** `POST …/settlement/compute`
  - 谁：发起方。
  - 结果：算出分账单，一行参与一行，写明凭什么、第几顺位、多少钱；经营数据冻住；记下可分配收入和本期归股东；给每一行的当事方发"待确认分账"的通知；钱不够时当场提醒每一方。
  - 办不成：还没有人承担角色；投资权益还没填齐（逐条说清差什么）。
- **PRJ-8.2.4 认可或提异议** `POST …/settlement/respond`
  - 谁：这一行的当事方本人，要已开户。 输入：哪一行；认可还是有异议；说明最多 500 字。
  - 结果：这一行变成"已确认"或"有异议"；提异议时提醒其他各方和发起方。
  - 办不成：这一期现在不在确认中。
- **PRJ-8.2.5 退回重算** `POST …/settlement/reopen`
  - 谁：发起方。 结果：回到"录数据"；之前的确认全部作废；相关的提醒一起销掉。
- **PRJ-8.2.6 执行分配** `POST …/settlement/settle` 【模拟】
  - 谁：发起方。
  - 结果：台账记一笔经营收款、一笔付给项目外的经营支出、每一行一笔付款（带钱的性质）；先补以前的欠款；这一期变成"已分配"，之后不能改。
  - 办不成：有人有异议；还有人没确认；项目账上的钱不够付（说出差多少，整期不付）。

**PRJ-8.3 分账单怎么算**（算法在 ENG-2）

- PRJ-8.3.1 成本段：照各角色的条款算。
- PRJ-8.3.2 分配段：只按债权、收入分成、股权拿钱。
- PRJ-8.3.3 借款：利息和本金分开记；本金照实际到位的算。
- PRJ-8.3.4 股东：每人一行待确认的数，这一期不付，到手是 0 也要确认。
- PRJ-8.3.5 每一行有付款顺位。

**PRJ-8.4 钱不够付的时候**

- PRJ-8.4.1 够不够看的是：账上现有的钱加这一期的收入。
- PRJ-8.4.2 页面显示差多少，以及"照顺位付的话付得到多少"作参考。
- **PRJ-8.4.3 录实付方案** `POST …/settlement/plan`
  - 谁：发起方。 输入：每一行实付多少；没付的部分记欠款还是本人不要了；一句各方怎么谈定的说明（1–500 字）。
  - 结果：之前的确认全部作废，每一方重新确认后照方案付。
  - 办不成：这份方案录不进去；照这份方案付钱还是不够。
- **PRJ-8.4.4 欠款** · 约好以后补的记成欠款；以后各期有利润时先补，排在收入分成之前。
- **PRJ-8.4.5 放弃欠款** `POST …/settlement/debts/waive` · 只有本人 · 办不成：这笔欠款已经了结了。

**PRJ-8.5 分红**

- **PRJ-8.5.1 提出分红** `POST …/settlement/resolutions`（种类填分红）
  - 谁：发起方。 输入：金额（元，大于 0）；说明最多 500 字。
  - 结果：建一次决议，每个股东一行，按持股算好各自多少；给每个股东发通知。
  - 办不成：有一期结算还没分完；已经有一次在等确认；权益说不通（说清差什么）；想分的比留存多（说出最多能分多少）。
- **PRJ-8.5.2 股东表态** `POST …/settlement/resolutions/respond`
  - 谁：股东本人，要已开户。 输入：哪一行；同意还是不同意；说明。
  - 结果：同意则这一行变"已确认"；不同意则整次作废，并记下是谁不同意。
- **PRJ-8.5.3 撤回** `POST …/settlement/resolutions/withdraw` · 发起方 · 结果：这一次作废。
- **PRJ-8.5.4 执行** `POST …/settlement/resolutions/execute` 【模拟】
  - 谁：发起方。 结果：每个股东付一笔，台账性质记"分红"；决议变"已执行"。
  - 办不成：还有股东没确认；提出之后账上的数变了。

**PRJ-8.6 清算**

- **PRJ-8.6.1 提出清算** `POST …/settlement/resolutions`（种类填清算）
  - 谁：发起方。 不用填金额，分的是账上全部的钱。
  - 结果：算出三部分——先补欠款多少、每个出借人收回本金多少、每个股东按持股分多少。出借人的行建出来就是"已确认"，股东的行"待确认"。
  - 办不成：同 PRJ-8.5.1，另有：项目账上没有钱。
- PRJ-8.6.2 股东表态、撤回：同分红。出借人没有表态的入口。
- **PRJ-8.6.3 执行清算** 【模拟】
  - 结果：补欠款；付本金（性质"本金"）；付股东（性质"分红"）；项目阶段从"运营"到"结束"；记动态。同一批提交。
- PRJ-8.6.4 钱不够还本金时：出借人按各自没收回的本金比例分，股东是 0。

**PRJ-8.7 规则**

- PRJ-8.7.1 同一时间只能有一次决议在等确认（数据库唯一索引）。
- PRJ-8.7.2 等确认期间不能开新的一期；有一期没分完不能提决议。
- PRJ-8.7.3 决议的金额提出后不能改；结束或作废的决议不能再变；决议和决议行不能删。
- PRJ-8.7.4 台账只能追加，不能改不能删；一期只有一笔收款、一笔支出。
- PRJ-8.7.5 已分配的期不能改；核算后经营数据不能改；已付的分账行不能改。

**PRJ-8.8 没做的**

- PRJ-8.8.1 台账的更正流水【没做】
- PRJ-8.8.2 支出计划【没做】
- PRJ-8.8.3 收入分成的期限、封顶、分两段的比例【没做】

---

## OPS 运营后台

只有运营人员能进：没登录的带去登录；登录了但不是运营人员的，一律按"页面不存在"处理。

### OPS-1 后台首页

- **OPS-1.1 首页** `GET /admin` · 列出全部栏目和各自开没开。

### OPS-2 认证审核

- **OPS-2.1 列表** `GET /admin/verifications?status=…` · 按状态筛选，最多 200 条。
- **OPS-2.2 一份申请** `GET /admin/verifications/:编号` · 申请人、种类、认证的名称、打了码的证件号、核验服务的结论。
- **OPS-2.3 通过** `POST …/approve`
  - 结果：申请变"已通过"；主体升为"已实名"；个人的称呼改成认证的姓名；写操作记录。同一批提交。
  - 办不成：同一个证件已经认证过另一个主体；这份申请已经被审过了；自己提交的不能自己审。
- **OPS-2.4 驳回** `POST …/reject` · 输入：原因至少 2 个字。

### OPS-3 模板管理

- **OPS-3.1 首页** `GET /admin/templates` · 版本列表（最多 100 条）、目录树、维护表单。
- **OPS-3.2 新建行业** `POST …/sectors` · 输入：名称 1–40 字；网址片段（小写字母、数字、连字符，2–32 位）；一句话说明 1–120 字；顺序 0–999。办不成：名称或网址片段已被占用。
- **OPS-3.3 新建业务** `POST …/business-units` · 输入同上，另选所属行业。
- **OPS-3.4 新建店型** `POST …/sbus` · 输入同上，另选所属业务。
- **OPS-3.5 新建模板草稿** `POST …/drafts` · 输入：店型；结算方式（按期循环 / 一次性）；说明。办不成：这个店型已经有一份草稿了。
- **OPS-3.6 一个模板版本** `GET /admin/templates/:编号`
- **OPS-3.7 草稿上的维护**（只有草稿能改，数据库把关）
  - OPS-3.7.1 加规模项 `POST …/:编号/quantities` · 办不成：已有标识相同的。
  - OPS-3.7.2 删规模项 `POST …/quantities/remove` · 办不成：还有参数跟着它变。
  - OPS-3.7.3 加参数 `POST …/parameters` · 取值种类：金额、百分比、数量、文字；其余同 PRJ-2.5。办不成：要跟着变的规模项不在这一版里。
  - OPS-3.7.4 删参数 `POST …/parameters/remove`
  - OPS-3.7.5 加角色 `POST …/roles` · 输入同 PRJ-2.10，同一张表单里填一份带什么投资权益。办不成：债权不能和分成、股权合在一份里。
  - OPS-3.7.6 删角色 `POST …/roles/remove`
  - OPS-3.7.7 定下、改、清空债权条款 `POST …/capital/debt`
  - OPS-3.7.8 定下、改、清空收入分成条款 `POST …/capital/share`
- **OPS-3.8 发布** `POST …/publish` · 结果：变"已发布"，之后内容不能改。办不成：一个角色都没有。
- **OPS-3.9 停用** `POST …/retire` · 只有已发布的能停用。老项目仍指着它。
- **OPS-3.10 丢弃草稿** `POST …/discard`
- OPS-3.11 规则：一个店型同一时间只有一份草稿；状态只能往前走；发布后不能改不能删。

### OPS-4 上架审核

- **OPS-4.1 列表** `GET /admin/listings` · 开着要约的公开项目。
- **OPS-4.2 拿下或放回** `POST /admin/listings/:项目编号` · 输入：拿下还是放回；理由 2–500 字（当事人会看到）。结果：拿下后 Marketplace 上不显示。

### OPS-5 内容管理

- **OPS-5.1 列表** `GET /admin/content` · 广场上的全部帖子。
- **OPS-5.2 拿下或放回** `POST /admin/content/:帖子编号` · 输入同 OPS-4.2。

---

## ENG 规则引擎

纯计算，不碰数据库和网络。代码在 `src/domain/`。

### ENG-1 经营账计算（`domain/model`）

- ENG-1.1 由参数算出一期的收入、成本、利润、可分配收入。
- ENG-1.2 参数按流向归类：收入、成本、投入、说明。
- ENG-1.3 按规模缩放：规模项的现值除以基准值，乘到跟着它变的参数上。
- ENG-1.4 一次性的参数只算在指定的那一期。
- ENG-1.5 "待补"的参数单独列出，不当作 0。
- ENG-1.6 按权重分一笔钱：最大余数法，各方之和严格等于总额；亏损（负数）照同样的办法分。
- ENG-1.7 按千分比取一部分。

### ENG-2 条款和分账（`domain/terms`）

- **ENG-2.1 成本段**
  - ENG-2.1.1 三种拿钱办法：固定金额、按基数分成、分剩下的。
  - ENG-2.1.2 角色内按份数线性分到每一行参与。
- **ENG-2.2 一份带什么权益**
  - ENG-2.2.1 由角色算出三类里各自谁持有多少。
  - ENG-2.2.2 一句话说清一份带什么，各方页、方案、合约、募资页说同一句。
  - ENG-2.2.3 "还差什么"的单子：没有角色持股；有借款的角色但没定债权条款；有带分成的角色但没定分成条款；持股的角色还没有人承担；等等。
- **ENG-2.3 一期的分账单**
  - ENG-2.3.1 顺序：成本 → 补欠款 → 还债 → 收入分成 → 归股东。
  - ENG-2.3.2 债权：按每个人自己的本金、年利率、期数算这一期应还的利息和本金；一笔钱先还利息再还本金。
  - ENG-2.3.3 收入分成：当期的可分配收入乘比例，按已认的份数占总份数分；有就分，没有就不分，不结转。
  - ENG-2.3.4 股东：剩下的按持股分，每人一行；先补以前的亏损。
  - ENG-2.3.5 够不够付：算出要付多少、能拿来付多少、差多少。
- **ENG-2.4 试算** · 和结算是同一段算法。两处不同：借款本金照认购的金额；合计那一栏照"收入分成全部认满"算。
- **ENG-2.5 还款计划** · 两种方式：按期付息到期还本；等额本金。输出每一期的利息和本金。
- **ENG-2.6 照顺位付** · 钱不够时按付款顺位付到没有为止，同一顺位按应得的比例分。只作参考。
- **ENG-2.7 分红** · 一笔钱按持股分给各股东。
- **ENG-2.8 清算** · 先补欠款 → 还本金（不够时按没收回的本金比例分）→ 剩下的按持股分。

### ENG-3 阶段流转（`domain/lifecycle`）

- ENG-3.1 九个阶段和允许的流转（DIC-4）。
- ENG-3.2 进入每个阶段的条件（PRJ-1.12）。
- ENG-3.3 四类事各在哪个阶段办，办不了时的那句话。
- ENG-3.4 五种关系在各阶段能做的 13 种动作（DIC-3）。
- ENG-3.5 每种身份在每个阶段现在该做的那一件事。

### ENG-4 权限判定（`domain/permissions`）

- ENG-4.1 三个认证级别及先后。
- ENG-4.2 11 种动作各要求什么级别（DIC-2）。
- ENG-4.3 代表关系：管理员、经办人各能替企业做什么。
- ENG-4.4 项目内全透明、项目外只见摘要。

### ENG-5 积分计算（`domain/reputation`）

- ENG-5.1 履约事实三种：按约签署、按约到位、按约确认分账。
- ENG-5.2 信用分：只看守约，经营不及预期不扣分。
- ENG-5.3 分项能力分：按四种角色类别分开算。
- ENG-5.4 评级分：成员互评的星数。
- ENG-5.5 总分：信用分占 2、评级分占 1。
- ENG-5.6 没有样本时是"暂无"，不是 0。

---

## PLT 平台底座

### PLT-1 请求和数据（`src/platform`）

- PLT-1.1 每个请求一个编号，写进响应头和错误信息。
- PLT-1.2 所有错误收拢成统一的页面或数据。
- PLT-1.3 多条数据库写入"要么全成、要么全不成"的唯一入口。
- PLT-1.4 操作记录：谁、以什么身份、做了什么、对象是什么；只能追加；可以和业务写入放进同一批。
- PLT-1.5 拦下从别的网站发来的写入请求。
- PLT-1.6 "当前是谁在访问"：账户、当前身份、是不是运营人员。
- PLT-1.7 门槛：一件事要求某个级别，没达到时带去登录或认证并记下原处。
- PLT-1.8 表单的通用处理：读出各项、逐项核对、把错误带回原表单。
- PLT-1.9 办完一件事之后页面顶部的那句结果。
- PLT-1.10 "回到原处"的地址核对：只接受站内路径。
- PLT-1.11 随机数、摘要、时间的存储格式。
- PLT-1.12 数据库里应当有哪些表的清单，供健康检查核对。

### PLT-2 外部服务接口（`src/providers`）

每类一个接口加一个模拟实现。接真实服务时只新增实现、切换配置。

- PLT-2.1 短信【模拟】：不发短信，验证码显示在页面上。
- PLT-2.2 实名核验【模拟】：一律回答"没有结论，请人工审核"。
- PLT-2.3 电子签【模拟】：点一下即视为签署。
- PLT-2.4 支付与虚拟账户【模拟】：点一下即视为开户、到账、付款。
- PLT-2.5 模型服务【没做】。

### PLT-3 界面底座（`src/design`、`src/layouts`）

- PLT-3.1 设计变量：颜色、字体集中在一个文件，现在只有黑白灰。
- PLT-3.2 通用组件：按钮、输入框、多行输入、下拉、单选、字段外框、标签、状态标签、"示意"标记、"演示"标记、金额、关键数字、进度条、表格、键值列表、卡片、提示、空状态、加载、页签、面包屑、页面骨架。
- PLT-3.3 状态用五种形状表示，不靠颜色。
- PLT-3.4 金额的显示：只接受整数"分"。
- PLT-3.5 页面外壳：页头、正文、页脚；键盘可以直接跳到正文。
- PLT-3.6 全站导航：项目、生意库、Marketplace、Track record、广场、关于；没建成的入口显示"尚未开放"。
- PLT-3.7 页头右侧：没登录是"登录"；登录后是消息入口和身份菜单（当前身份、切换身份、账户页、认证页、退出；运营人员多一项"运营后台"）。
- PLT-3.8 统一的错误页。
- PLT-3.9 调试开关：网址后面加 `?debug=1`，显示每个功能块的名字。

---

## DEV 工程支撑

- **DEV-1 应用入口** · 把各功能的网址挂到同一个应用上；先检查请求来源，再认访问者。
- **DEV-2 健康检查** `GET /api/health` · 站点是否正常、数据库是否连通、表是否都在、当前是哪次构建。
- **DEV-3 工程图**（内部工具，所有人能看）
  - DEV-3.1 总览 `GET /blueprint`
  - DEV-3.2 系统 `GET /blueprint/systems/:编号`
  - DEV-3.3 模块 `GET /blueprint/modules/:编号`
  - DEV-3.4 流程 `GET /blueprint/flows`、`/blueprint/flows/:编号`
  - DEV-3.5 核心规则 `GET /blueprint/rules`
  - DEV-3.6 积木进度 `GET /blueprint/bricks`
  - DEV-3.7 登记表数据 `GET /api/blueprint`
- **DEV-4 组件陈列** `GET /showcase` · 全部通用组件按用途摆在一页上。
- **DEV-5 质量闸门**
  - DEV-5.1 架构测试：七条依赖规则；登记表和代码目录、文档是否一致。
  - DEV-5.2 自动测试：86 份、1789 条；覆盖率门槛语句、函数、行 95%，分支 88%。
  - DEV-5.3 浏览器走查：逐页打开、点一遍交互、截图；桌面和手机两种宽度。
- **DEV-6 运行与同步**
  - DEV-6.1 一条命令的完整自检：格式、类型、测试与覆盖率、构建、体积预算。
  - DEV-6.2 体积预算：服务端、样式、每个交互块各有上限。
  - DEV-6.3 冒烟检查：15 项。
  - DEV-6.4 代码同步：推到 GitHub 和平台仓库，核对三处是同一个提交；从不强推。
  - DEV-6.5 运营人员名单的维护命令。
  - DEV-6.6 GitHub 上的自动检查【没做】：模板备好了，没启用。
- **DEV-7 演示数据**
  - DEV-7.1 一条命令清空本地数据并重新生成。
  - DEV-7.2 只通过各功能已有的入口写入；两处例外是演示手机号和运营人员名单。
  - DEV-7.3 内容：1 个行业、2 条业务、5 个店型的模板；16 个人、12 家企业；11 个铺满各阶段的项目；广场帖子和互评。
  - DEV-7.4 生成完自己核对 32 项，数目对不上就报错。
- **DEV-8 部署**【没做】

---

## RUL 规则

### RUL-1 十三条核心规则（原文）

| 编号 | 规则 |
|---|---|
| R1 | 条款只存在于角色上。系统里不存在给某个主体单独设条件的地方。 |
| R2 | 同一角色内，贡献和收益按数量线性换算。投 20 万和投 60 万，单位条件完全一样。 |
| R3 | 一个主体兼任多个角色时，每个角色分开计算、分开签约、在分账单上分行显示。 |
| R4 | 先算经营账，再算参与账。参与账必须引用一个确定的经营账版本。 |
| R5 | 方案版本一经发布不可修改。要改就出新版本。确认记录绑定版本号。 |
| R6 | 合约的经济条款取自方案版本。修改经济条款等于出新方案版本。 |
| R7 | 金额一律用整数"分"存储和计算。任何一次分摊，各方之和必须严格等于总额。 |
| R8 | 台账只追加、不修改、不删除。余额由流水推算，更正靠追加一条冲正记录。 |
| R9 | 收入、利润、可分配现金是三个不同的数，分开计算、分开显示。 |
| R10 | 经营账的每个参数标明来源（事实、外部参考、假设、待补），以及与模板的关系（沿用、已修改、新增）。待补的参数不当作零。 |
| R11 | 模型生成的内容是草稿，由有权的人确认后才成为正式数据。 |
| R12 | 项目内成员之间全透明，包括彼此的角色条款。项目外的人只能看到摘要。 |
| R13 | 发起方只有权限，没有专属收益通道。发起方取得收益的唯一方式是承担角色。 |

### RUL-2 三类投资权益的规则

- RUL-2.1 分配顺序固定：成本 → 债权 → 收入分成 → 股权，发起方不能改。
- RUL-2.2 亏损的月份：固定成本和债务照样从项目账户里付。
- RUL-2.3 收入分成：有就分，没有就不分，不结转。
- RUL-2.4 股东：先补以前的亏损；归股东的钱留在项目里，不自动分红。
- RUL-2.5 可分配收入按收付实现算。
- RUL-2.6 债权单独一类；至少一个角色持股。
- RUL-2.7 分红要每个股东确认；每个股东每期都要确认，到手是 0 也要。
- RUL-2.8 分配段的角色只按三类权益拿钱。
- RUL-2.9 清算：先补欠款，再还本金，剩下的按持股分。

### RUL-3 通用做法

- RUL-3.1 一件事里的多条写入同一批提交。
- RUL-3.2 该本人做的事只有本人能做：签约、交付、确认分账、表态、放弃欠款、撤回认购。发起方不能代办。
- RUL-3.3 不是成员的人打开未公开的项目，按"页面不存在"处理。
- RUL-3.4 模拟的内容一律标"示意"。
- RUL-3.5 没有样本就显示"暂无"，不显示 0。
- RUL-3.6 行业的词（场地、场次、学员……）是数据，不写进代码。

### RUL-4 由数据库把关的

除了页面和代码里的判断，下面这些由数据库的触发器和唯一索引直接拒绝，绕过代码也改不了。逐表的清单在 DAT 一节。

- RUL-4.1 不能删、不能改：操作记录、台账、项目动态、方案版本、确认记录、签署记录、项目账户。
- RUL-4.2 不能删：项目、合约、应到位、结算期、分账行、欠款、决议、决议行、要约、帖子、评价、通知、上架记录。
- RUL-4.3 定了就不能再变：已签的合约、已核验的到位、已分配的期、已付的分账行、已了结的欠款、已结束的决议、已终止的项目、已发布的模板。
- RUL-4.4 冻住的字段：合约内容、应到位金额、核算后的经营数据、分账金额、决议金额、有人认购后的要约条件。
- RUL-4.5 唯一：一个项目一个发起方；一个账户一个个人主体；一个店型一份草稿；一个证件认证一个主体；一个项目同一时间一次等确认的决议；一期一笔收款、一笔支出；一项出资一笔流水；同一件事一条通知。
- RUL-4.6 必须对得上：参与和角色同属一个项目；要约的角色必须是资金角色；认购不能超过总量；帖子关联的项目必须公开；评价人必须是成员、被评人必须承担了角色。

---

## DAT 数据

44 张表，28 份迁移文件（`migrations/`）。数据库是 Cloudflare D1（SQLite）。下面由本地库直接生成：字段名后面的 `*` 表示必填，`=` 后面是允许的取值。金额字段以 `_cents` 结尾，单位是分。

### DAT-1 平台

- **DAT-1.1 `audit_logs` 操作记录**
  - 字段：`id`*、`occurred_at`*、`account_id`、`subject_id`、`action`*、`target_type`*、`target_id`*、`detail`*、`request_id`*
  - 触发器：`audit_logs_no_delete`、`audit_logs_no_update`

### DAT-2 登录和身份

- **DAT-2.1 `accounts` 账户**
  - 字段：`id`*、`phone`*、`created_at`*
- **DAT-2.2 `subjects` 主体**
  - 字段：`id`*、`kind`*=person/company、`name`*、`level`*=registered/verified/onboarded、`owner_account_id`、`created_by_account_id`*、`created_at`*、`updated_at`*、`is_demo`*=0/1
  - 触发器：`subjects_demo_is_final`、`subjects_demo_must_match_account`
  - 唯一索引：`subjects_company_name_per_creator`、`subjects_one_person_per_account`
- **DAT-2.3 `representations` 代表关系**
  - 字段：`id`*、`account_id`*、`subject_id`*、`scope`*=admin/operator、`created_at`*
- **DAT-2.4 `login_codes` 登录验证码**
  - 字段：`id`*、`phone`*、`code_hash`*、`simulated_code`、`created_at`*、`expires_at`*、`attempts`*、`consumed_at`、`consumed_session_id`、`revoked_at`
- **DAT-2.5 `sessions` 会话**
  - 字段：`id`*、`token_hash`*、`login_code_id`*、`account_id`*、`acting_subject_id`*、`created_at`*、`expires_at`*、`revoked_at`
- **DAT-2.6 `demo_phones` 演示手机号名单**
  - 字段：`phone`*、`note`*、`created_at`*
  - 触发器：`demo_phones_no_delete`、`demo_phones_phone_is_final`
- **DAT-2.7 `staff` 运营人员名单**
  - 字段：`phone`*、`note`*、`created_at`*

### DAT-3 认证

- **DAT-3.1 `verification_requests` 认证申请**
  - 字段：`id`*、`subject_id`*、`kind`*=person/company、`status`*=pending/approved/rejected、`legal_name`*、`document_display`*、`document_hash`*、`legal_representative`、`provider_name`*、`provider_outcome`*=needs_review/matched/mismatched/unavailable、`submitted_by_account_id`*、`submitted_at`*、`review_id`、`reviewed_by_account_id`、`reviewed_at`、`review_note`、`return_to`
  - 唯一索引：`verification_document_once`、`verification_one_approved_per_subject`、`verification_one_pending_per_subject`

### DAT-4 生意库

- **DAT-4.1 `sectors` 行业**
  - 字段：`id`*、`slug`*、`name`*、`summary`*、`position`*、`created_at`*、`updated_at`*
- **DAT-4.2 `business_units` 业务**
  - 字段：`id`*、`sector_id`*、`slug`*、`name`*、`summary`*、`position`*、`created_at`*、`updated_at`*
- **DAT-4.3 `sbus` 店型**
  - 字段：`id`*、`bu_id`*、`slug`*、`name`*、`summary`*、`position`*、`created_at`*、`updated_at`*
- **DAT-4.4 `template_versions` 模板版本**
  - 字段：`id`*、`sbu_id`*、`version`*、`status`*=draft/published/retired、`summary`*、`note`*、`created_by_account_id`*、`created_at`*、`published_at`、`retired_at`、`settlement_mode`*=recurring/one_off
  - 触发器：`template_versions_frozen_after_publish`、`template_versions_no_delete_after_publish`、`template_versions_status_forward_only`
  - 唯一索引：`template_versions_one_draft_per_sbu`
- **DAT-4.5 `template_quantities` 模板的规模项**
  - 字段：`id`*、`template_version_id`*、`position`*、`key`*、`label`*、`unit`*、`value`*
  - 触发器：`template_quantities_draft_only_delete`、`template_quantities_draft_only_insert`、`template_quantities_draft_only_update`、`template_quantities_in_use_no_delete`
- **DAT-4.6 `template_parameters` 模板的参数**
  - 字段：`id`*、`template_version_id`*、`position`*、`label`*、`value_kind`*=money/percent/count/text、`amount_cents`、`value_text`、`unit`*、`source`*=fact/reference/assumption/todo、`flow`*=revenue/cost/investment/info、`driver`、`period`
  - 触发器：`template_parameters_draft_only_delete`、`template_parameters_draft_only_insert`、`template_parameters_draft_only_update`、`template_parameters_driver_must_exist`
- **DAT-4.7 `template_roles` 模板的角色**
  - 字段：`id`*、`template_version_id`*、`position`*、`name`*、`category`*=capital/labor/resource/coordination、`reward`*=fixed/revenue_share/debt/equity、`contribution`*、`benefit`*、`stage`*=cost/distribution、`priority`*、`basis`*、`amount_cents`、`per_mille`、`base`=revenue/profit/distributable、`weight`、`lends`*=0/1、`share_units`*、`equity_units`*
  - 触发器：`template_roles_draft_only_delete`、`template_roles_draft_only_insert`、`template_roles_draft_only_update`
- **DAT-4.8 `template_capital_terms` 模板的投资权益条款**
  - 字段：`template_version_id`*、`debt_rate_bp`、`debt_periods_per_year`、`debt_periods`、`debt_method`=bullet/equal_principal、`share_per_mille`、`share_total_units`
  - 触发器：`template_capital_terms_draft_only_delete`、`template_capital_terms_draft_only_insert`、`template_capital_terms_draft_only_update`

### DAT-5 项目

- **DAT-5.1 `projects` 项目**
  - 字段：`id`*、`code`*、`name`*、`summary`*、`background`*、`template_version_id`、`initiator_subject_id`*、`stage`*=draft/forming/confirming/funding/signing/funded/operating/closed/terminated、`visibility`*=invite_only/public、`terminated_reason`、`certified`*=0/1、`is_demo`*=0/1、`wiring_level`*=1/2/3、`settlement_mode`*=recurring/one_off、`period_count`*、`created_by_account_id`*、`created_at`*、`published_at`、`updated_at`*
  - 触发器：`projects_demo_is_final`、`projects_demo_must_match_initiator`、`projects_no_delete`、`projects_template_must_be_published`、`projects_template_must_be_published_on_update`、`projects_terminated_is_final`
- **DAT-5.2 `project_members` 成员（项目写邀请和申请进来的，募资写因认购进来的）**
  - 字段：`id`*、`project_id`*、`subject_id`*、`role`*=initiator/member/applicant/follower、`note`*、`joined_at`*
  - 唯一索引：`project_one_initiator`
- **DAT-5.3 `project_invites` 邀请**
  - 字段：`id`*、`project_id`*、`code`*、`note`*、`max_uses`、`used_count`*、`expires_at`、`revoked_at`、`created_by_account_id`*、`created_at`*、`role_id`
  - 触发器：`invite_role_must_match_project`
- **DAT-5.4 `project_events` 项目动态**
  - 字段：`id`*、`project_id`*、`kind`*、`actor_subject_id`、`summary`*、`occurred_at`*
  - 触发器：`project_events_no_delete`、`project_events_no_update`

### DAT-6 生意

- **DAT-6.1 `project_quantities` 项目的规模项**
  - 字段：`id`*、`project_id`*、`key`*、`label`*、`unit`*、`base_value`*、`current_value`*、`position`*
- **DAT-6.2 `project_parameters` 项目的参数**
  - 字段：`id`*、`project_id`*、`position`*、`label`*、`flow`*=revenue/cost/investment/info、`amount_cents`*、`unit`*、`source`*=fact/reference/assumption/todo、`driver`、`period`、`origin`*=inherited/modified/added、`origin_amount_cents`、`note`*
- **DAT-6.3 `project_roles` 项目的角色**
  - 字段：`id`*、`project_id`*、`position`*、`name`*、`category`*=capital/labor/resource/coordination、`stage`*=cost/distribution、`reward`*=fixed/share_of_base/residual、`amount_cents`、`per_mille`、`base`=revenue/profit/distributable、`weight`、`priority`*、`contribution`*、`benefit`*、`basis`*、`origin`*=inherited/modified/added、`lends`*=0/1、`share_units`*、`equity_units`*
- **DAT-6.4 `project_capital_terms` 项目的投资权益条款**
  - 字段：`project_id`*、`debt_rate_bp`、`debt_periods_per_year`、`debt_periods`、`debt_method`=bullet/equal_principal、`share_per_mille`、`share_total_units`、`updated_at`*
  - 触发器：`capital_terms_no_delete`

### DAT-7 各方

- **DAT-7.1 `project_participations` 参与（各方写手工指派的，募资写认购成立的）**
  - 字段：`id`*、`project_id`*、`role_id`*、`subject_id`*、`units`*、`note`*、`created_at`*、`created_by_account_id`*
  - 触发器：`participation_project_must_be_live`、`participation_role_must_match_project`

### DAT-8 方案

- **DAT-8.1 `proposal_versions` 方案版本**
  - 字段：`id`*、`project_id`*、`version`*、`summary`*、`content`*、`status`*=published/superseded、`published_at`*、`published_by_subject_id`*、`created_by_account_id`*
  - 触发器：`proposal_versions_frozen`、`proposal_versions_no_delete`
- **DAT-8.2 `proposal_confirmations` 确认记录**
  - 字段：`id`*、`version_id`*、`project_id`*、`subject_id`*、`kind`*=work/benefit、`note`*、`confirmed_at`*、`confirmed_by_account_id`*
  - 触发器：`confirmation_version_must_be_current`、`confirmation_version_must_match_project`、`confirmations_no_delete`、`confirmations_no_update`

### DAT-9 募资

- **DAT-9.1 `funding_offers` 募资要约**
  - 字段：`id`*、`project_id`*、`role_id`*、`unit_price_cents`*、`total_units`*、`min_units`*、`closes_at`*、`status`*=open/closed、`note`*、`created_at`*、`created_by_account_id`*
  - 触发器：`offer_project_must_be_live`、`offer_role_must_be_capital`、`offer_role_must_match_project`、`offer_terms_frozen_once_subscribed`、`offers_no_delete`
- **DAT-9.2 `funding_subscriptions` 认购**
  - 字段：`id`*、`offer_id`*、`project_id`*、`subject_id`*、`units`*、`amount_cents`*、`participation_id`*、`note`*、`subscribed_at`*、`subscribed_by_account_id`*
  - 触发器：`subscription_must_not_exceed_total`、`subscription_offer_must_be_open`、`subscriptions_no_update`
- **DAT-9.3 `project_listings` 上架记录（运营后台写）**
  - 字段：`project_id`*、`status`*=listed/removed、`reason`*、`decided_at`*、`decided_by_account_id`*
  - 触发器：`listing_project_frozen`、`project_listings_no_delete`

### DAT-10 合约

- **DAT-10.1 `contracts` 合约**
  - 字段：`id`*、`project_id`*、`version_id`*、`participation_id`*、`subject_id`*、`role_name`*、`amount_cents`*、`content`*、`status`*=pending/signed/void、`created_at`*、`created_by_account_id`*
  - 触发器：`contracts_content_frozen`、`contracts_no_delete`、`contracts_signed_is_final`
- **DAT-10.2 `contract_signatures` 签署记录**
  - 字段：`id`*、`contract_id`*、`project_id`*、`subject_id`*、`provider`*、`external_id`*、`signed_at`*、`signed_by_account_id`*
  - 触发器：`signature_contract_must_be_pending`、`signatures_no_delete`、`signatures_no_update`

### DAT-11 到位

- **DAT-11.1 `project_accounts` 项目账户**
  - 字段：`id`*、`project_id`*、`provider`*、`external_id`*、`opened_at`*、`opened_by_account_id`*
  - 触发器：`project_accounts_no_delete`、`project_accounts_no_update`
- **DAT-11.2 `contributions` 应到位**
  - 字段：`id`*、`project_id`*、`participation_id`*、`subject_id`*、`role_name`*、`kind`*=cash/in_kind、`amount_cents`*、`what`*、`status`*=pending/delivered/verified、`delivered_at`、`delivered_note`*、`external_id`*、`verified_at`、`verified_by_subject_id`、`created_at`*、`created_by_account_id`*
  - 触发器：`contribution_participation_must_match_project`、`contribution_requires_account`、`contributions_amount_frozen`、`contributions_no_delete`、`contributions_verified_is_final`
- **DAT-11.3 `ledger_entries` 台账（到位写出资到位，结算写收款、支出、付款）**
  - 字段：`id`*、`project_id`*、`direction`*=in/out、`kind`*=contribution/revenue/payout/expense/correction、`nature`*=investment/loan/revenue/cost/expense/distribution/interest/principal/share/dividend/correction、`amount_cents`*、`summary`*、`period_id`、`subject_id`、`contribution_id`、`external_id`*、`occurred_at`*、`created_by_account_id`*
  - 触发器：`ledger_contribution_must_match_project`、`ledger_contribution_nature_must_match_role`、`ledger_entries_no_delete`、`ledger_entries_no_update`
  - 唯一索引：`ledger_entries_one_expense_per_period`、`ledger_entries_one_per_contribution`、`ledger_entries_one_revenue_per_period`

### DAT-12 结算

- **DAT-12.1 `settlement_periods` 结算期**
  - 字段：`id`*、`project_id`*、`sequence`*、`label`*、`revenue_cents`*、`cost_cents`*、`source`*、`status`*=collecting/confirming/settled、`snapshot`*、`computed_at`、`settled_at`、`created_at`*、`created_by_account_id`*、`plan_note`*、`plan_uses_capital`*、`plan_at`、`repay_cents`*、`distributable_cents`、`to_equity_cents`
  - 触发器：`period_project_must_be_live`、`periods_figures_frozen_after_compute`、`periods_no_delete`、`periods_settled_is_final`
- **DAT-12.2 `payout_lines` 分账明细**
  - 字段：`id`*、`period_id`*、`project_id`*、`participation_id`*、`subject_id`*、`role_name`*、`stage`*=cost/distribution、`amount_cents`*、`basis`*、`status`*=pending/confirmed/disputed/paid、`note`*、`responded_at`、`paid_at`、`external_id`*、`position`*、`pay_cents`、`rest`、`claim`=cost/debt/share/equity、`principal_cents`*、`equity_cents`
  - 触发器：`payout_amount_frozen`、`payout_claim_frozen`、`payout_lines_no_delete`、`payout_paid_is_final`、`payout_period_must_match_project`、`payout_plan_must_fit`
- **DAT-12.3 `payout_debts` 欠款**
  - 字段：`id`*、`project_id`*、`period_id`*、`payout_id`*、`subject_id`*、`role_name`*、`amount_cents`*、`paid_cents`*、`status`*=open/paid/waived、`created_at`*、`closed_at`
  - 触发器：`debt_must_match_payout`、`debts_closed_is_final`、`debts_no_delete`
- **DAT-12.4 `equity_resolutions` 股东决议**
  - 字段：`id`*、`project_id`*、`kind`*=dividend/liquidation、`amount_cents`*、`note`*、`status`*=proposed/done/void、`void_reason`*、`created_at`*、`created_by_account_id`*、`closed_at`
  - 触发器：`resolutions_closed_is_final`、`resolutions_no_delete`
  - 唯一索引：`equity_resolutions_one_open`
- **DAT-12.5 `equity_resolution_lines` 决议明细**
  - 字段：`id`*、`resolution_id`*、`project_id`*、`participation_id`*、`subject_id`*、`role_name`*、`claim`*=principal/equity、`units`*、`amount_cents`*、`status`*=pending/confirmed/rejected/paid、`note`*、`responded_at`、`paid_at`、`external_id`*
  - 触发器：`resolution_line_is_final`、`resolution_line_must_match_project`、`resolution_lines_no_delete`

### DAT-13 声誉

- **DAT-13.1 `peer_ratings` 互评**
  - 字段：`id`*、`project_id`*、`rater_subject_id`*、`rated_subject_id`*、`category`*=capital/labor/resource/coordination、`stars`*、`note`*、`created_at`*、`updated_at`*、`created_by_account_id`*
  - 触发器：`peer_ratings_no_delete`、`rating_rated_must_participate`、`rating_rater_must_be_member`、`rating_subjects_frozen`

### DAT-14 广场

- **DAT-14.1 `plaza_posts` 帖子（广场写发帖和关闭，运营后台写拿下和放回）**
  - 字段：`id`*、`kind`*=supply/demand/update、`subject_id`*、`title`*、`body`*、`project_id`、`role_id`、`status`*=open/closed、`created_at`*、`updated_at`*、`created_by_account_id`*、`removed_at`、`removed_reason`、`removed_by_account_id`
  - 触发器：`plaza_posts_no_delete`、`post_identity_frozen`、`post_project_must_be_public`、`post_role_must_match_project`

### DAT-15 消息

- **DAT-15.1 `notifications` 通知**
  - 字段：`id`*、`account_id`*、`subject_id`*、`kind`*=contract.to_sign/contribution.to_deliver/payout.to_confirm/proposal.to_confirm/period.attention、`title`*、`href`*、`project_id`、`created_at`*、`read_at`、`done_at`
  - 触发器：`notification_target_frozen`、`notifications_no_delete`
  - 唯一索引：`notifications_one_per_thing`

合计：44 张表，96 个触发器，12 个带条件或单独建的唯一索引。

---

## REL 功能之间的交接

归位时这些线不能断。左边交出去，右边接着用。

| 编号 | 交出方 | 交什么 | 接收方 |
|---|---|---|---|
| REL-1 | OPS-3 模板管理 | 已发布的模板版本 | PUB-2 生意库显示；PRJ-2.1 套用 |
| REL-2 | PRJ-2.1 套用模板 | 规模项、参数、角色、权益条款原样抄一份 | PRJ-2 生意（抄完两边无关） |
| REL-3 | PRJ-2 生意 | 角色和条款（只存这一份） | PRJ-3 各方的试算、PRJ-4 方案快照、PRJ-5 要约卡片、PRJ-6 合约文本、PRJ-8 结算 |
| REL-4 | ENG-2 条款和分账 | 同一段算法 | 上面五处都调它 |
| REL-5 | PRJ-3 各方 | 条款加参与，合在一起给出去 | PRJ-4、PRJ-5、PRJ-6、PRJ-7、PRJ-8 |
| REL-6 | PRJ-5.3 认购 | 一行参与；必要时一个成员身份；认购金额 | PRJ-3（参与）、PRJ-1（成员）、PRJ-7.2（应出资额）、PRJ-3.5.3（试算里的借款本金） |
| REL-7 | PRJ-4 方案 | 当前版的快照 | PRJ-6.1 生成合约 |
| REL-8 | PRJ-4 方案 | 有没有当前版、全员确认了没有 | PRJ-1.12 进入确认、募资、签约的条件 |
| REL-9 | PRJ-6 合约 | 每行参与签没签 | PRJ-1.12.4 进入到位；PRJ-7.2 列清单 |
| REL-10 | PRJ-7 到位 | 项目账户；台账里的出资到位 | PRJ-1.12.5 进入运营；PRJ-8 的余额和留存 |
| REL-11 | PRJ-8 结算 | 结算期、欠款、账上余额 | PRJ-1.12.6 进入结束 |
| REL-12 | PRJ-8.6.3 执行清算 | 把项目推进到"结束" | PRJ-1 |
| REL-13 | PRJ-8 结算 | 分账和台账 | ACC-4.2 我的权益；PUB-1.1.5 最近分账；PUB-6 Track record |
| REL-14 | PRJ-6、PRJ-7、PRJ-8 | 签没签、到没到、认没认 | ENG-5 积分 → PUB-5 名片 |
| REL-15 | PRJ-6、PRJ-7、PRJ-8 | 待办通知 | ACC-5 消息 |
| REL-16 | ACC-3 认证 | 主体的级别 | PLT-1.7 门槛 → 发起项目、认购、签约、出资、收款、发帖、评价 |
| REL-17 | ACC-2 身份 | 当前代表谁 | 所有项目内的动作（决定是五种关系里的哪一种） |
| REL-18 | OPS-4 上架审核 | 被拿下的项目 | PUB-3 Marketplace 不显示 |
| REL-19 | OPS-5 内容管理 | 被拿下的帖子 | PUB-4 广场不显示 |
| REL-20 | PUB-4.3 发帖 | 关联的项目和角色 | 帖子页链到项目 |
| REL-21 | PRJ-1 项目 | 公开项目的卡片 | PUB-1 首页；ACC-4 个人看板；PUB-3 Marketplace |
| REL-22 | 各功能 | 操作记录、项目动态 | PLT-1.4；PRJ-1.3.6 |

两个功能都在写的表（改结构要两边一起看）：台账、参与、成员、帖子。见 DAT 各表后面的括号。

---

## GAP 缺口

### GAP-1 没做的功能

| 编号 | 功能 | 清单里的位置 |
|---|---|---|
| GAP-1.1 | 首页按行业和阶段筛选 | PUB-1.2 |
| GAP-1.2 | 项目对比 | PUB-3.3 |
| GAP-1.3 | 个人主页的待办 | ACC-4.1.1 |
| GAP-1.4 | 方案发布后提醒成员确认 | ACC-5.5.7、PRJ-4.8 |
| GAP-1.5 | 项目里的讨论 | PRJ-1.15 |
| GAP-1.6 | 由上传的资料生成参数草稿 | PRJ-2.9 |
| GAP-1.7 | 资料的上传与查看 | PRJ-4.6 |
| GAP-1.8 | 由线下纪要生成方案草稿 | PRJ-4.7 |
| GAP-1.9 | 用一句话提出合约修改 | PRJ-6.5 |
| GAP-1.10 | 签署前核对合约与条款 | PRJ-6.6 |
| GAP-1.11 | 支出计划 | PRJ-7.7、PRJ-8.8.2 |
| GAP-1.12 | 台账的更正流水 | PRJ-8.8.1 |
| GAP-1.13 | 收入分成的期限、封顶、分两段的比例 | PRJ-8.8.3 |
| GAP-1.14 | 模型服务的接口 | PLT-2.5 |
| GAP-1.15 | GitHub 上的自动检查 | DEV-6.6 |
| GAP-1.16 | 部署 | DEV-8 |

### GAP-2 定义了但没接上的

代码或数据表里留了位置，实际没有生效。照代码判断，没有逐条在页面上验证。

| 编号 | 留了什么 | 实际 |
|---|---|---|
| GAP-2.1 | "确认方案要已实名"这条门槛 | 方案的确认入口上没有查级别 |
| GAP-2.2 | "在项目里讨论"这个动作和它的级别要求 | 没有对应的功能 |
| GAP-2.3 | 通知种类"待确认方案" | 没有代码发它 |
| GAP-2.4 | 模板和项目上的"结算方式"（按期循环 / 一次性） | 只记录和显示，结算时没有用 |
| GAP-2.5 | 项目表的 `wiring_level`、`certified` 两个字段 | 没有代码读写 |
| GAP-2.6 | 邀请的"最多用几次""哪天过期" | 加入时会查，但生成邀请时没有输入，一律不限 |
| GAP-2.7 | 台账种类"更正" | 没有入口 |
| GAP-2.8 | 项目表的 `period_count`（一共几期） | 计算里会用，页面上没有改它的入口 |
| GAP-2.9 | 登记表里的数据对象"资料""支出计划""合约修改" | 没有对应的表 |

### GAP-3 模拟的

| 编号 | 什么是模拟的 | 影响的功能 |
|---|---|---|
| GAP-3.1 | 短信验证码：显示在页面上 | ACC-1.2 |
| GAP-3.2 | 实名和企业认证：运营后台人工点通过 | ACC-3.2、ACC-3.3、OPS-2 |
| GAP-3.3 | 开户：点一下即办完 | ACC-3.6 |
| GAP-3.4 | 电子签：点一下即签署 | PRJ-6.2 |
| GAP-3.5 | 项目账户、到账、付款：不发生真实资金流动 | PRJ-7.1、PRJ-7.3、PRJ-8.2.6、PRJ-8.5.4、PRJ-8.6.3 |
| GAP-3.6 | 经营数据：人工录入 | PRJ-8.2.2 |
| GAP-3.7 | 演示数据：数字是假设 | DEV-7 |

### GAP-4 默认做法，没有逐条定过

- GAP-4.1 分红：一人不同意即作废、发起方可撤回、只能从留存里出（PRJ-8.5）。
- GAP-4.2 清算：先补欠款再还本金；出借人收回本金不用确认（PRJ-8.6）。
- GAP-4.3 不设"计划借多少"这个字段，借多少由认购决定。
