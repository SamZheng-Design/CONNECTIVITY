# DeepConnect Connectivity

## 项目概述

- **名称**：DeepConnect Connectivity（代码名 webapp）
- **目标**：搭建 Connectivity 的完整 Demo。Connectivity 是承载实体经济复杂协作的平台：企业和个人围绕一个个项目协作，谈定条件后按标准合约签约，由虚拟 SPV 和项目账户按合约管钱、分钱。
- **当前状态**：积木 B00（工程底座）已完成。**还没有任何业务功能**：没有注册登录、没有项目、没有数据表。现在站点上能看到的只有工程图。
- **做法**：先把基座搭完整（B00 到 B15），不放具体项目；全部完成后再接入一个样板项目（B16）。现阶段界面只用黑白灰。
- **代码仓库**：https://github.com/SamZheng-Design/CONNECTIVITY （分支 main）。每块积木完成后同步，并核对本地、GitHub、平台仓库是同一个提交。

## 文档

- [`docs/PRE-SETTING.md`](docs/PRE-SETTING.md)：工作预设。产品定义与术语、分角色评审结论、页面与跳转、项目生命周期、核心规则、数据对象、技术选型与验证记录、代码结构、定位表、开发规范、积木清单、模拟范围、待定事项。
- [`docs/WORKFLOW.md`](docs/WORKFLOW.md)：工作模式。团队分工、六道工序、分歧怎么定、观感标准、决策记录、每块积木的记录、变更怎么进来、测试与运维的把关清单、每次报告的格式。
- 站内工程图 `/blueprint`：产品由哪些部件组成、各自在哪、怎样流转、建到哪一步。由代码里的登记表生成，自动测试核对它与代码和文档一致。

## 已完成的功能

1. **工程图**
   - 总览：8 个系统、37 个模块，按建设状态用形状区分（实心已建成、半实心建设中、空心待建）。顶部标出当前位置：上一步、这一步、下一步。
   - 按流程查看：选一条流程，总览上高亮它经过的模块并标出是第几步；再点其中一步，只看这一步。所选流程记在网址的 `#` 后面，可以分享。
   - 系统页、模块页：模块页列出它负责什么、页面与接口、文件及各自的职责、自动测试、所属积木、依赖谁、被谁依赖、参与哪些流程、数据对象、必须遵守的规则、模拟环节。
   - 流程页（6 条）、核心规则页（13 条）、积木进度页（17 块，含六道工序）。
2. **工程底座**
   - 每个请求一个编号，写进响应头和错误信息。
   - 统一的错误输出：接口返回固定结构的数据，页面返回统一的错误页。
   - 多条数据库写入整批提交的唯一入口（已在本地 D1 上实测是原子的）。
   - 健康检查。
   - 黑白灰设计变量；整页外壳。
3. **测试把关**
   - `npm run check`：格式检查、三套类型检查、110 条自动测试（带覆盖率门槛）、完整构建、体积预算。
   - 模块边界检查：七条依赖规则，静态扫描全部源码。
   - 工程图一致性检查：登记表与代码目录、与文档逐项核对。
   - 浏览器走查：在真实浏览器里逐页打开、点交互、截图。
4. **运维把关**
   - `npm run verify`：重启站点，冒烟检查，浏览器走查，核对进程没有自行重启、错误日志没有新增。
   - `npm run smoke`：几秒钟的冒烟检查，换个地址就能检查线上。
   - `npm run sync`：推送到 GitHub 和平台仓库，核对三处是同一个提交。
   - GitHub 上的自动检查：模板已备好（`ops/github-check.yml`），**尚未启用**。接入 GitHub 的授权没有创建工作流的权限，启用需要 Sam 操作。

## 当前可访问的网址

| 网址 | 说明 |
|---|---|
| `/` | 临时跳转到工程图。首页在 B05 上线后改回 |
| `/blueprint` | 工程图总览。`/blueprint#flow=<流程编号>` 直接高亮一条流程 |
| `/blueprint/systems/:systemId` | 系统页。编号：`public` `account` `project` `trust` `operations` `engines` `foundation` `engineering` |
| `/blueprint/modules/:moduleId` | 模块页。编号见总览上每个方块，或 `/api/blueprint` |
| `/blueprint/flows` | 流程列表 |
| `/blueprint/flows/:flowId` | 流程页。编号：`project-lifecycle` `rule-chain` `money-path` `participant-path` `request-path` `delivery` |
| `/blueprint/rules` | 核心规则 |
| `/blueprint/bricks` | 积木进度与六道工序 |
| `/api/blueprint` | 完整登记表（JSON） |
| `/api/health` | 健康检查（JSON）。正常返回 200，数据库不通返回 503 |

不存在的页面返回 404 错误页；不存在的接口返回 `{"error":{"code","message","nextStep","requestId"}}`。

## 尚未实现

全部业务功能。按积木清单逐块实现：

| 积木 | 内容 |
|---|---|
| B01 | 设计底座：通用组件、页头页脚、调试开关 |
| B02 | 账户：注册登录、会话、主体与代表关系 |
| B03 | 认证：实名、企业认证、认证门槛 |
| B04 | 生意库：Sector、BU、SBU、模板版本 |
| B05 | 项目骨架：项目、成员、阶段流转、首页、个人看板 |
| B06 | 经营账 |
| B07 | 角色与参与账 |
| B08 | 方案与确认 |
| B09 | 合约 |
| B10 | 募资与 Marketplace |
| B11 | 到位与项目账户 |
| B12 | 结算与分账 |
| B13 | 声誉 |
| B14 | 广场与通知 |
| B15 | 运营后台与收尾、部署 |
| B16 | 样板项目接入 |

B00 里有意没做的：数据库迁移和重置命令（B02 与第一张表一起加入）、调试开关 `?debug=1`（B01）、部署（B15）。

## 建议的下一步

1. 开始 B01 设计底座。
2. Sam 确认 `docs/PRE-SETTING.md` 第 13 节的待定事项。不回复则按默认做法执行。
3. Sam 有空时打开工程图实际看一遍，尤其是手机宽度。我对截图的检查范围见 `docs/WORKFLOW.md` 的 B00 记录。

## 数据架构

- **数据对象**：已规划，尚未建表，见 `docs/PRE-SETTING.md` 第 6 节。
- **存储服务**：Cloudflare D1 的绑定已配置，仅在本地使用，库里没有任何表；线上数据库尚未创建。R2（项目资料文件）计划在 B08 引入。
- **工程图的数据**：不在数据库里，是代码里的登记表，位于 `src/features/blueprint/registry/`。

## 使用说明

本地运行：

```bash
npm run build                    # 两步构建：先交互块和样式，再服务端
pm2 start ecosystem.config.cjs   # 在 3000 端口启动
```

开发时的命令：

```bash
npm run check       # 自检：格式、类型、测试与覆盖率、构建、体积预算。提交前必须通过
npm run verify      # 运行验收：重启站点、冒烟检查、浏览器走查、核对进程和日志。先执行 check
npm run sync        # 推送到 GitHub 和平台仓库并核对一致。有未提交的改动时拒绝执行
npm run sync:check  # 只核对三处是否一致，不推送
npm run format      # 按统一格式整理代码
npm run smoke       # 只做冒烟检查。SMOKE_BASE_URL=<地址> 可以检查别的环境
npm run walk        # 只做浏览器走查；截图输出到 .walkthrough/
```

要改某个地方：先打开 `/blueprint` 找到对应模块，模块页写着它的文件。完整的做法见 `docs/WORKFLOW.md` 第 7 节。

新增、删除或移动了 `src`、`tests`、`ops` 下的文件，要同步更新工程图登记表，否则 `npm run check` 不通过。

## 部署

- **平台**：Cloudflare Pages
- **状态**：未部署。目前只在开发沙盒里运行，预览链接是临时的
- **技术栈**：Hono + TypeScript（服务端 JSX 生成页面）+ Tailwind 4（构建时生成样式）+ Cloudflare D1 + vitest + playwright
- **最后更新**：2026-12-12
