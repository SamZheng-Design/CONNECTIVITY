# DeepConnect 平台 · 功能与底层梳理

写给产品经理和后端工程师。目的是不读代码也能看懂：平台有哪些功能、一个项目怎么从头走到尾、钱怎么算怎么分、功能之间谁交接给谁、数据放在哪。

- 写于 2026-12-23，对应的代码是加入“分红和清算”之后的版本。
- 规则的原文在 `docs/PRE-SETTING.md`，每一条决定的来历在 `docs/WORKFLOW.md`（DR-xxx）。本文是导读，和那两份冲突时以那两份为准。
- 站内还有一份随代码更新的蓝图：打开 `/blueprint`，每个模块的职责、文件、测试都列在那里。

---

## 1. 一句话说清这个平台

一门生意要好几方一起做（出钱的、出场地的、运营的、出品牌的……）。平台把“大家怎么合作、钱怎么分”从线下的口头约定变成线上的一条流水线：

**搭一本经营账 → 定各方拿什么 → 各方确认 → 认购 → 签约 → 钱到位 → 每期结算分钱 → 分红 / 清算结束。**

它是通用的底座，不是为某一个行业写的。行业的词（门店、场次、票房……）都是数据，由模板带进来，代码里没有。

**现在是内部演示版。** 短信、支付、电子签、实名核验都是模拟的，第 9 节列了清单。

---

## 2. 功能地图

```mermaid
flowchart TB
  subgraph 公开区
    home[首页 /]
    library[生意库 /library]
    market[Marketplace /marketplace]
    plaza[广场 /plaza]
    card[公开名片 /u/:id]
  end
  subgraph 账户区
    auth[登录注册 /login]
    verify[认证与开户 /verify]
    me[个人主页 /me · 我的权益 · 消息]
  end
  subgraph 项目区["项目区 /p/:projectId（核心）"]
    overview[概览]
    model[生意]
    roles[各方]
    proposal[方案]
    contracts[合约]
    ledger[到位]
    settlement[结算]
  end
  subgraph 运营后台
    admin[/admin 认证审核 · 模板管理/]
  end
  library -- 选一个店型，套模板发起 --> overview
  market -- 认购 --> roles
  auth --> verify --> me
  me --> overview
  admin -- 审核通过才能认购和签约 --> verify
  admin -- 维护模板 --> library
  overview --> model --> roles --> proposal --> contracts --> ledger --> settlement
  settlement -- 互评 --> card
```

| 区 | 功能 | 一句话 | 代码目录 |
|---|---|---|---|
| 公开 | 首页、关于 | 介绍和入口 | `features/home`、`about` |
| 公开 | 生意库 | 行业 → 业务单元 → 店型；店型带模板（经营账的参数、角色、投资权益的条款） | `features/library` |
| 公开 | Marketplace | 正在募资的项目，实名之后可以认购 | `features/funding` |
| 公开 | 广场 | 发帖、看帖 | `features/plaza` |
| 公开 | 公开名片、Track record | 一个主体做过什么、别人怎么评 | `features/reputation` |
| 账户 | 登录注册 | 手机号加验证码。一个账户可以代表自己，也可以代表企业 | `features/auth` |
| 账户 | 认证与开户 | 个人实名、企业认证、授权经办人、开户 | `features/verification` |
| 账户 | 个人主页、消息 | 我的项目、我的权益、待办提醒 | `features/me`、`notifications` |
| 项目 | 概览 | 阶段条、成员、动态、推进阶段 | `features/projects` |
| 项目 | 生意 | 经营账（收入、成本）和角色、投资权益的条款 | `features/model` |
| 项目 | 各方 | 谁承担哪个角色、各拿多少的试算 | `features/roles` |
| 项目 | 方案 | 把谈定的结果发布成一版，各方逐人确认 | `features/proposal` |
| 项目 | 合约 | 按生效的方案给每个参与生成一张合约，各自签 | `features/contracts` |
| 项目 | 到位 | 出资、交付、项目账户 | `features/ledger` |
| 项目 | 结算 | 每期录数、核算、确认、分配；分红；清算 | `features/settlement` |
| 后台 | 运营后台 | 审核认证、管模板 | `features/admin` |
| 内部 | 蓝图、组件陈列 | 给团队自己看 | `features/blueprint`、`showcase` |

---

## 3. 一个项目从头到尾

项目有 9 个阶段。**阶段只能由发起方在项目概览页上推进**，每一步都有门槛，不满足时页面上写明还差什么。

```mermaid
stateDiagram-v2
  [*] --> 草稿
  草稿 --> 组局: 经营账和角色建好
  组局 --> 确认: 发布了一版方案
  确认 --> 组局: 退回再谈
  确认 --> 募资: 非资金角色都确认了
  确认 --> 签约: 没有资金角色，跳过募资
  募资 --> 确认: 退回
  募资 --> 签约: 认购满了
  签约 --> 组局: 退回
  签约 --> 募资: 退回
  签约 --> 到位: 每张合约都签了
  到位 --> 签约: 退回
  到位 --> 运营: 钱和交付都核验了
  运营 --> 结束: 没有未分完的期、没有欠款、账上没有钱
  结束 --> [*]
  note right of 运营
    任何没结束的阶段都可以“终止”
    终止后只能看，不能再操作
  end note
```

| 阶段 | 这时候在做什么 | 主要在哪一页 | 往下走的门槛（摘要） |
|---|---|---|---|
| 草稿 | 发起方补经营账、角色、条款。别人看不到 | 生意 | 模型建好 |
| 组局 | 邀请、审批、讨论、试算；把谈定的录成方案 | 各方、方案 | 有一版发布的方案 |
| 确认 | 每个成员确认“认可事”和“认可利” | 方案 | 该确认的人都确认了 |
| 募资 | 资金角色开放认购，按总量封顶，先到先得 | Marketplace、各方 | 认购满。没有资金角色可以跳过 |
| 签约 | 每个参与一张合约，各自签 | 合约 | 全部签完 |
| 到位 | 出资人打款，非现金的一方标记交付，发起方核验 | 到位 | 全部核验 |
| 运营 | 一期一期结算分钱；可以分红 | 结算 | 见第 6 节 |
| 结束 | 只能看 | — | — |

三条要记住的硬规矩：

1. **方案变了，确认作废。** 发起方重新发布一版，之前所有人的确认都不算，要重新确认。
2. **投资权益没填齐，方案发不出去。** 往后每个阶段都要求有一版生效的方案，所以项目也推不过去。只有这一道闸，没有另写第二套判断。
3. **账上还有钱，项目不能直接结束。** 要先清算，清算执行完项目自动进入“结束”。

---

## 4. 钱怎么算：三类投资权益

这是整个平台最核心的一段规则（`PRE-SETTING` 第 4.5 节）。

### 4.1 参与方式

一个角色的“一份”可以带下面几种权益，可以合并持有（比如既分成又持股）：

| 类别 | 通俗说法 | 拿钱的办法 |
|---|---|---|
| 成本类 | 干活拿报酬（运营费、租金、品牌费……） | 照约定的办法算，记在成本里，最先付 |
| 债权 | 借钱给项目 | 按填的年利率收利息、按还款计划收回本金。利率可以填 0 |
| 收入分成 | 按比例分可分配收入 | 有就分，没有就不分，不结转到下一期 |
| 股权 | 持股 | 剩下的归股东，**留在项目里不自动分**，分红要全体股东确认 |

约束：债权单独一类，借钱的角色不能同时分成或持股；每个项目至少有一个持股的角色。

### 4.2 一期的钱按什么顺序走

```mermaid
flowchart TB
  income[这一期的实际收入] --> cost[① 付成本<br/>经营支出 + 成本类角色的报酬]
  cost --> debt[② 还债<br/>先利息，后本金]
  debt --> share[③ 收入分成<br/>按约定比例分给分成的角色]
  share --> equity[④ 剩下的归股东<br/>留在项目账上，记为留存]
  equity -.全体股东确认.-> dividend[分红<br/>按持股分]
  equity -.项目要结束.-> liq[清算]
```

- 亏损的月份：固定成本和债务照样从项目账户里付。
- 股东先补以前的亏损，补完才算有留存。
- 可分配收入按收付实现算（实际收到的钱）。
- **每个股东每一期都要确认**，哪怕这一期到手是 0。有一行提异议，整一期都分不了。
- 钱不够付的时候系统不替大家做主：整期先不付，提醒每一方，给出“照顺位付的话付得到多少”作参考；各方商量好后发起方录成实付方案，没付的可以记成欠款，以后有利润先补。

### 4.3 同一段算法，五个地方用

试算和结算如果各写一套，签约时看到的数和分钱时算出的数就可能对不上。所以只有一段算法：

```mermaid
flowchart LR
  engine["settleLines<br/>（src/domain/terms/period.ts）"]
  engine --> a[各方页的试算]
  engine --> b[方案快照]
  engine --> c[合约文本]
  engine --> d[募资页]
  engine --> e[每期结算]
```

“还差什么”也只有一张单子（`termsBlockers`）：试算、发布方案、结算列出来的是同一份。

试算和结算有两处不同，页面上都写明了：

- 借款的本金，试算照**认购的金额**算（钱还没到），结算照**实际到位**的算。试算只算还款计划的第 1 期。
- “生意”那一页只照条款算，不看谁认了多少，所以那一页的借款本息没有扣。

---

## 5. 结算一期

```mermaid
sequenceDiagram
  participant O as 发起方
  participant S as 系统
  participant P as 分账单上的各方
  O->>S: 开一期
  O->>S: 录这一期的实际收入、成本
  O->>S: 核算
  S-->>P: 每人一行：该拿多少、凭什么、第几顺位
  P->>S: 本人确认，或提异议
  Note over S: 有人提异议 → 整期分不了，发起方退回重算，之前的确认全部作废
  O->>S: 执行分配（全部确认之后）
  S->>S: 记台账，每笔带钱的性质
```

- 核算之后经营数据冻住。
- 台账只能追加，不能改不能删。余额不单独存，由流水推算。
- 台账每一笔付出去的钱带一个性质：成本、利息、本金、分成、分红。

---

## 6. 分红和清算

这是这一版新做的。两件事走同一套流程、用同两张表，叫“股东决议”。

**留存** = 项目账上的钱 − 各方投进来的钱（投资款和借款）− 还没补的欠款。分红只能从留存里出，不动本金。

```mermaid
stateDiagram-v2
  [*] --> 等确认: 发起方提出
  等确认 --> 已执行: 每个股东都同意，发起方点执行
  等确认 --> 作废: 有一个股东不同意
  等确认 --> 作废: 发起方撤回
  已执行 --> [*]
  作废 --> [*]
```

规则：

- 同一时间只能有一次决议在等确认。等确认期间不能开新的一期；有一期没分完也不能提决议。
- 作废之后可以改了数再提。作废和执行过的记录都留着，不能改不能删。
- 提出之后，账上的数如果变了（比如有人放弃了欠款），照原来的数执行不了，要撤回重提。

**分红**：发起方填一个数（不超过留存），按持股分。

**清算**：把账上的钱全部分掉，顺序是：

1. 先补欠款；
2. 再还借款的本金。钱不够时，出借人按各自没收回的本金比例分，股东是 0；
3. 剩下的按持股分给股东；
4. 执行完，项目自动进入“结束”。

收回本金的那一行不需要出借人确认（那是合同里本来就该还的），只有股东要表态。

> 分红、清算的这几条是默认做法（DR-063）：Sam 当时没有逐条回答，回的是“好的，开工”。要改的话改动面不大。

---

## 7. 功能之间怎么交接

### 7.1 谁依赖谁

```mermaid
flowchart BT
  domain["纯计算（src/domain）<br/>经营账 · 三类权益 · 阶段和门槛 · 权限"]
  platform["平台件（src/platform）<br/>数据库 · 会话 · 操作记录"]
  providers["外部服务的接口（src/providers）<br/>短信 · 支付 · 电子签 · 实名（现在都是模拟）"]
  auth[登录] --> platform
  verification[认证] --> auth
  library[生意库] --> platform
  projects[项目] --> auth & library & domain
  model[生意] --> projects & library & domain
  roles[各方] --> projects & model & domain
  proposal[方案] --> projects & model & roles
  funding[募资] --> projects & roles & model & verification
  contracts[合约] --> projects & proposal & roles & providers
  ledger[到位] --> projects & contracts & roles & model & providers
  settlement[结算] --> projects & ledger & roles & model & providers & domain
  notifications[消息] --> platform
  reputation[声誉] --> projects
```

写代码时守的规矩（有自动的架构测试看着）：

- 功能之间只能通过对方的 `index.ts` 调用，不能伸手进对方的内部文件。
- SQL 只写在 `repo.ts` 里。
- 页面和组件只拿数据来显示，不做计算。
- `src/domain` 是纯计算，不碰数据库和网络，所以可以单独测。

### 7.2 关键的交接点

| 上游 | 交给下游什么 | 下游 |
|---|---|---|
| 生意库的模板 | 发起项目时原样抄进项目：参数、角色、投资权益的条款。抄完项目自己改，和模板不再有关系 | 项目、生意 |
| 生意（条款） | 角色、各类权益的条款 | 各方试算、方案、合约、结算，全都读同一份，不另存 |
| 各方（参与） | 谁承担哪个角色、几份 | 方案、合约、到位、结算 |
| 方案（生效的一版） | 一份快照：当时的条款和试算结果 | 合约按它生成 |
| 认证 | 是否实名、是否开户 | 认购、签约之前要查 |
| 募资（认购） | 认了多少钱 | 试算里借款的本金；到位页的应出资 |
| 合约 | 全部签完 | 才能进入到位 |
| 到位 | 项目账户、投入款 | 结算时的余额、留存怎么算 |
| 结算 | 台账流水 | 我的权益、公开名片上的记录 |
| 清算 | 把项目推进到“结束” | 项目 |
| 各功能 | 待办提醒（等你确认、钱不够、有人异议……） | 消息 |

### 7.3 项目区的网址

| 页面 | 网址 | 谁能看 |
|---|---|---|
| 概览 | `/p/:projectId` | 公开项目所有人看摘要，成员看全部 |
| 邀请入口 | `/p/:projectId/join/:inviteCode` | 所有人 |
| 生意 | `/p/:projectId/model` | 成员 |
| 各方 | `/p/:projectId/roles` | 成员 |
| 方案 | `/p/:projectId/proposal` | 成员 |
| 合约 | `/p/:projectId/contracts` | 成员 |
| 到位 | `/p/:projectId/ledger` | 成员 |
| 结算 | `/p/:projectId/settlement` | 成员 |
| 提出分红或清算 | `POST /p/:projectId/settlement/resolutions` | 发起方，运营阶段 |
| 股东表态 | `POST …/resolutions/respond` | 股东本人 |
| 撤回 | `POST …/resolutions/withdraw` | 发起方 |
| 执行 | `POST …/resolutions/execute` | 发起方 |

不是成员的人打开成员页，得到的是“找不到”，不是“没权限”——不透露这个项目存在不存在。

所有写操作都是表单提交，办完跳回原页面并显示一句话；办不成时留在原页面，说清为什么。全部网址集中在 `src/features/projects/paths.ts`。

---

## 8. 数据放在哪

44 张表，28 个迁移文件（`migrations/`）。数据库是 Cloudflare D1（SQLite）。

| 归谁管 | 表 |
|---|---|
| 平台 | `audit_logs` 操作记录 |
| 登录 | `accounts` 账户、`subjects` 主体（个人或企业）、`representations` 谁代表谁、`login_codes`、`sessions`、`demo_phones` |
| 认证 | `verification_requests`、`staff` 运营人员名单 |
| 生意库 | `sectors`、`business_units`、`sbus`、`template_versions`、`template_parameters`、`template_roles`、`template_quantities`、`template_capital_terms` |
| 项目 | `projects`、`project_members`、`project_invites`、`project_events` 动态 |
| 生意 | `project_quantities`、`project_parameters`、`project_roles`、`project_capital_terms` |
| 各方 | `project_participations` |
| 方案 | `proposal_versions`、`proposal_confirmations` |
| 募资 | `funding_offers`、`funding_subscriptions`、`project_listings` |
| 合约 | `contracts`、`contract_signatures` |
| 到位 | `project_accounts`、`contributions`、`ledger_entries` 台账 |
| 结算 | `settlement_periods`、`payout_lines` 分账明细、`payout_debts` 欠款、`equity_resolutions` 股东决议、`equity_resolution_lines` 决议明细 |
| 声誉 | `peer_ratings` |
| 广场、消息 | `plaza_posts`、`notifications` |

几个设计上的取舍，后端同事接手时要知道：

- **钱一律存“分”，整数。** 页面上填的是元。
- **不该改的东西，数据库自己拦。** 台账、操作记录、已分配的期、已结束的决议，都有触发器拒绝修改和删除，不是只靠代码自觉。
- **余额、留存都不存，现算。** 从台账流水推出来，所以不会和流水对不上。
- **条款只存一份。** 试算、合约、结算读的是同一份条款，不各存各的。
- **一次操作里的多条写入打包成一批提交**，要么全成，要么全不成。

---

## 9. 哪些是模拟的，哪些还没做

**模拟的（上线前要换成真的）：**

- 短信验证码：不真发，直接显示在页面上。所以预览链接不能给外人。
- 实名和企业认证：由运营后台人工点通过。
- 电子签：只记“谁在什么时候签了”。
- 支付：不发生真实的资金流动，平台只发指令、记流水号。
- 经营数据：人工录入，不接真实的经营系统。
- 演示数据：`seed/seed.ts` 通过真实的功能入口生成，数字是假设，只为走通流程。

**还没做的：**

- 收入分成的期限、封顶、分两段的比例。
- 资产台账、资产负债表。
- “计划借多少”这个字段（现在借多少由认购决定）。
- 试算只算还款计划的第 1 期，没有逐期展开。
- 每个投资人的回本进度。
- 上线前的安全头、以及上面那些模拟件的替换。
- 部署。

---

## 10. 从哪里读代码

| 想看什么 | 去哪 |
|---|---|
| 钱怎么算 | `src/domain/terms/`：`period.ts`（一期的分账单）、`capital.ts`（还款计划、清算）、`rights.ts`（一份带哪几种权益） |
| 阶段和门槛 | `src/domain/lifecycle/`：`stages.ts`、`gates.ts`、`actions.ts` |
| 某个功能 | `src/features/<功能>/`：`routes` 网址 → `service` 业务 → `repo` 数据库；`pages`、`components` 是页面 |
| 全部网址 | `src/features/projects/paths.ts` |
| 表结构 | `migrations/` 按编号读 |
| 规则是不是真的守住了 | `tests/`，和 `src` 同样的目录结构。流程测试走的是真实的网址和真实的本地数据库 |
| 每个模块的职责清单 | 站内 `/blueprint` |

本地跑起来：`npm run build`，然后 `pm2 start ecosystem.config.cjs`；完整自检是 `npm run check`（约 16 分钟）；重新生成演示数据是 `npm run seed:reset`。
