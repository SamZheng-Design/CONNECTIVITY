# DeepConnect Connectivity

## 项目概述

- **名称**：DeepConnect Connectivity（代码名 webapp）
- **目标**：搭建 Connectivity 的完整 Demo。Connectivity 是承载实体经济复杂协作的平台：企业和个人围绕一个个项目协作，谈定条件后按标准合约签约，由虚拟 SPV 和项目账户按合约管钱、分钱。
- **当前状态**：规划阶段。仓库里只有初始模板和文档，**尚未实现任何功能**。

## 文档

- [`docs/PRE-SETTING.md`](docs/PRE-SETTING.md)：工作预设。包含产品定义与术语、分角色评审结论、页面与跳转、项目生命周期、核心规则、数据对象、技术选型与验证记录、代码结构、定位表、开发规范、积木清单、模拟范围、待定事项。

## 已完成的功能

无。

## 当前可访问的网址

无。站点仍是初始模板页面。规划中的全部页面网址见 `docs/PRE-SETTING.md` 第 3 节。

## 尚未实现

全部功能。按积木清单 B00 到 B15 逐块实现，见 `docs/PRE-SETTING.md` 第 11 节。

## 建议的下一步

1. Sam 确认 `docs/PRE-SETTING.md`，尤其是第 13 节的待定事项。
2. 开始 B00 工程底座。

## 数据架构

- **数据对象**：已规划，尚未建表，见 `docs/PRE-SETTING.md` 第 6 节。
- **存储服务**：计划使用 Cloudflare D1（关系数据）和 R2（项目资料文件），尚未创建。

## 使用说明

暂无可用功能。

## 部署

- **平台**：Cloudflare Pages
- **状态**：未部署
- **技术栈**：Hono + TypeScript（现有模板）；计划引入的其余组件见 `docs/PRE-SETTING.md` 第 7 节
- **最后更新**：2026-12-12
