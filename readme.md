# ReqStack 需求池

ReqStack 是面向个人和小团队的中文需求管理工作台。用一个标题记录需求，指定负责人和协同人，跟进进展、关联工单，最后按完成类型办结并回顾交付情况。

核心功能可在本机独立运行。AI 分析、企业登录和外部 Agent 接入均为可选功能。

[本机快速开始](#本机快速开始) · [Docker Compose](#docker-compose) · [系统架构](#系统架构) · [配置](#配置) · [使用手册](#使用手册) · [开发与测试](#开发与测试) · [MIT 许可证](LICENSE)

![工作台左侧按待办分组，右侧展示财务月结需求的下一步行动和最新进展](docs/images/workspace.png)

文档截图来自独立运行的 ReqStack 实例，人物、需求和分析内容均为虚构示例。

## 主要功能

- **需求收集**　支持快速提报、代录、附件、Excel 批量导入与预检，也可以通过 API 接入现有工具。
- **协同跟进**　认领与分派需求，记录进展、设置跟进提醒、通知协同人，按需向提报人同步。
- **交付回顾**　按「待跟进 → 跟进中 → 已完成」管理需求，记录完成原因，按周或月回顾工作并导出 Excel。
- **访问管理**　通过角色、板块和参与关系控制可见范围，支持本地账号、OAuth2 和 OIDC。
- **可选 AI**　从原文提取建议、分析业务需求、辅助内部评估和起草周期报告。工具写操作需要人工确认。

### 需求生命周期

```mermaid
flowchart LR
    pending["待跟进"] -->|手动开始或首次记进展| active["跟进中"]
    active -->|选择完成类型| done["已完成"]
    pending -.->|直接完成| done
    done -.->|重新打开| active
    classDef waiting fill:#fff4df,stroke:#c87d16,color:#814400
    classDef working fill:#e9f1ff,stroke:#3266d4,color:#173f99
    classDef closed fill:#e1f7ef,stroke:#18865e,color:#07533b
    class pending waiting
    class active working
    class done closed
```

图中展示默认规则。认领或分派后仍可保持待跟进。挂起会保留原状态和排期，跟进中的需求无需排期也能关联工单。管理员可在[流程配置](docs/design.md#流程配置)调整自动开始、直接完成和重开规则。

<details>
<summary>查看团队需求池和看板</summary>

在团队需求池按负责人筛选，核对交付日期和下一步行动。需要交接时，可批量分配负责人。

![团队需求池展示优先级、负责人、交付日期和下次跟进时间](docs/images/pool.png)

切到看板，按三个主状态查看需求。挂起、逾期等标记直接显示在卡片上。

![需求看板按待跟进、跟进中和已完成分列展示](docs/images/board.png)

</details>

<details>
<summary>查看单条需求的跟进记录和团队回顾</summary>

以「财务月结自动核对差异」为例，负责人核对了 128 笔记录，下一步请财务复核 3 笔跨月差异。

![财务月结需求的下一步行动、核对结果和历史动态](docs/images/detail.png)

在团队回顾中按周查看各板块的推进情况，区分实际交付和其他办结。

![团队回顾显示本周新增、推进、办结和需关注的需求](docs/images/recap.png)

</details>

### 系统架构

```mermaid
flowchart TB
    web["浏览器 · React 工作台"] -->|登录会话| api
    agent["外部 Agent"] -.->|API 密钥| api
    subgraph app["NestJS 单实例"]
        api["静态资源与 /api/v1"] --> core["权限校验与需求管理"]
        core --> jobs["AI 分析与周期报告任务"]
    end
    api -.-> idp["OAuth2 / OIDC"]
    core --> files["本地附件目录"]
    core -->|Prisma| db[("MySQL")]
    jobs -->|Prisma| db
    jobs -.-> models["模型服务与 MCP 工具"]
    classDef appNode fill:#e9f1ff,stroke:#3266d4,color:#173f99
    classDef storage fill:#e1f7ef,stroke:#18865e,color:#07533b
    classDef optional fill:#f5f5f7,stroke:#798393,color:#374151
    class api,core,jobs,web appNode
    class db,files storage
    class idp,models,agent optional
    style app fill:#f8faff,stroke:#89a5d9,color:#173f99
```

生产构建后，页面和 API 共用一个端口，后台任务在同一进程运行。虚线表示可选接入，周期报告任务不调用 MCP 工具。备份时需同时保留数据库、附件和配置。详见[权限与数据流](docs/design.md)和[备份与恢复](docs/operations.md)。

## 本机快速开始

准备 Node.js 24、pnpm 8.15.5 和 MySQL 8.0 或 8.4。获取仓库源码后，在项目根目录执行以下命令。

> **已有实例**　如果已经在使用当前版本的 `reqstack_` 表，跳过建库、导入和配置生成，保留原有 `.env`、数据库及附件目录，从第 3 步开始。更新前请先[备份](docs/operations.md)。此流程不包含更早版本无前缀表的迁移。
>
> **使用 HTTP 统一登录的实例**　升级前请先在 `.env` 中设置 `ALLOW_HTTP_AUTH_ENDPOINTS=true` 并验证备用登录入口。所有环境现在默认要求认证端点使用 HTTPS，详见[内网 HTTP 配置](docs/auth.md#内网-http-配置)。

### 1. 导入一份 SQL

新建数据库并授予应用账号访问权限。以下命令假设本机已有可建库、建表和写入的 MySQL 用户 `reqstack`。也可使用数据库客户端选中目标库，执行一次 [docs/reqstack.sql](docs/reqstack.sql)。

```sh
mysql -h 127.0.0.1 -u reqstack -p -e "CREATE DATABASE reqstack CHARACTER SET utf8mb4;"
mysql -h 127.0.0.1 -u reqstack -p reqstack < docs/reqstack.sql
```

脚本创建表、索引、外键、角色、权限、字典和默认配置。它不创建或切换数据库。使用已有共享库时，确认没有同名的 `reqstack_` 表，跳过建库命令，将第二条命令中的库名换成实际值。其他项目的表和 `_prisma_migrations` 保持不变。

仓库保留了 Prisma 的历史迁移记录。它不包含完整的初始权限和首次创建管理员所需的标记。新安装只执行上面的 SQL，不要再运行 `prisma migrate deploy` 或 `prisma db push`。

### 2. 生成配置并连接 MySQL

```sh
node docker/env.mjs
```

脚本会生成随机密码和密钥并写入根目录的 `.env`。它不会覆盖已有文件。默认连接指向 Docker 映射的 33306 端口，**使用本机 MySQL 时请编辑 `.env` 中的 `DATABASE_URL`**，例如下方的 3306 端口。将账号、密码、地址和库名替换为实际值，账号和密码里的特殊字符需要 URL 编码。

```dotenv
DATABASE_URL=mysql://reqstack:YOUR_ENCODED_PASSWORD@127.0.0.1:3306/reqstack
```

### 3. 构建并启动

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

构建时会生成 Prisma Client 并打包前后端。启动后打开 [工作台](http://127.0.0.1:3100)，使用 `admin` 和 `.env` 中的 `ADMIN_PASSWORD` 登录，在右上角修改密码。

服务仅在新库首次启动时创建管理员。无需手动计算密码哈希、登记迁移或单独运行初始化命令。修改 `.env` 不会重置已有账号的密码。

**验证安装**　点击「新增需求」，填写标题并保存。在需求池打开该记录，添加一条进展。默认流程下，状态会从「待跟进」变为「跟进中」。

## Docker Compose

准备 Docker Compose 和 Node.js 24。Node.js 用于生成配置，应用和 MySQL 在容器中运行。首次安装保留生成的 Docker 默认配置。已有 `.env` 时跳过第一条命令。

```sh
node docker/env.mjs
docker compose up -d --build
docker compose ps
```

打开 [工作台](http://127.0.0.1:3100)，按上面的首次登录步骤操作。MySQL 首次创建数据卷时自动导入同一份 SQL。已有卷不会重复导入。应用在容器内连接 `mysql:3306`，数据库在宿主机的默认端口为 33306。

- 查看启动日志用 `docker compose logs --tail=80 mysql app`。停止和再次启动分别使用 `docker compose stop` 和 `docker compose up -d`。
- 只希望容器运行 MySQL 时，执行 `pnpm db`，再按下文的开发方式启动应用。确保 `DATABASE_URL` 中的端口与 `MYSQL_PORT` 一致。
- 数据库和附件分别保存在 `mysql-data` 与 `attachments` 卷。删除卷会丢失数据。切换部署方式前请阅读[备份与恢复](docs/operations.md)。

## 配置

完整模板见 [.env.example](.env.example)。不要提交 `.env`、数据库备份、用户附件或测试账号文件。

| 变量 | 用途 |
| --- | --- |
| `DATABASE_URL` | 本机进程使用的 MySQL 连接地址。Compose 中由服务配置提供 |
| `ADMIN_PASSWORD` | 首次创建管理员时使用，12 至 64 个字符。建议使用自动生成的随机值 |
| `JWT_SECRET` | 会话签名密钥，至少 32 个字符 |
| `SECRETS_KEY` | 加密登录、模型和 MCP 服务凭据的 32 字节密钥。恢复数据时保留原值 |
| `PORT`、`PUBLIC_BASE_URL` | 服务端口和浏览器访问根地址。默认使用 3100，开发模式的浏览器地址为 `http://127.0.0.1:5173` |
| `ALLOW_HTTP_AUTH_ENDPOINTS` | 默认 `false`。仅可信隔离内网可设为 `true`，允许 OAuth2 和 OIDC 使用明文 HTTP 认证端点。仅通过 HTTP 访问工作台无需开启 |
| `UPLOAD_DIR` | 本机附件目录，默认 `./uploads` |
| `MYSQL_PORT`、`MYSQL_PASSWORD`、`MYSQL_ROOT_PASSWORD` | Compose 的 MySQL 端口和首次建库凭据。已有卷不会随配置自动改密 |

默认仅供本机访问。多人部署前请配置 HTTPS、访问控制、独立密钥和定期备份。启用外部模型或工具前，请核实可发送的数据范围。

## 使用手册

| 任务 | 文档 |
| --- | --- |
| 提报、跟进、挂起、办结及重开 | [需求操作](docs/collaboration.md#需求操作) · [流程配置](docs/design.md#流程配置) |
| 同步进展、接收通知、生成周期报告 | [协作流程](docs/collaboration.md#协作流程) · [周期报告](docs/collaboration.md#生成和管理报告) |
| 理解角色权限、数据边界和项目结构 | [产品规则与架构](docs/design.md) |
| 配置统一登录 | [OAuth2 和 OIDC](docs/auth.md) |
| 接入外部系统 | [Agent 调用示例](docs/agent.md) · [本机 OpenAPI](http://127.0.0.1:3100/docs) |
| 启用 AI | [管理员手册](docs/ai/providers.md) · [分析与采纳](docs/ai/setup.md#从分析到采纳) · [MCP 工具](docs/ai/mcp.md) · [场景与样例](docs/ai/agents.md) |
| 运维和恢复 | [数据、附件与密钥备份](docs/operations.md) · [本机样例与回退](docs/operations.md#本机样例与回退) |

## 开发与测试

前端使用 React、Ant Design 和 Vite，后端使用 NestJS、Prisma 和 MySQL。

| 目录 | 职责 |
| --- | --- |
| `apps/web` | 工作台、需求池和管理界面 |
| `apps/api` | HTTP 接口、权限、业务规则、后台任务和数据访问 |
| `packages/shared` | 共享类型、状态流转和提醒规则 |
| `packages/api-client` | 浏览器使用的 API 客户端 |
| `tests` | Vitest、Supertest 和 Playwright 测试 |

完成建库、配置和依赖安装后，将 `PUBLIC_BASE_URL` 改为 `http://127.0.0.1:5173`，再执行以下命令。开发服务器会把 API 请求代理到 3100 端口，请先停止同端口的服务。

```sh
pnpm generate
pnpm dev
```

打开 [开发页面](http://127.0.0.1:5173)。需要样例时，仅在开发库执行 `pnpm demo`，它会写入 12 条带 `DEMO-` 前缀的需求。

| 命令 | 检查内容 |
| --- | --- |
| `pnpm build` | 生成 Prisma Client、类型检查、前后端生产构建 |
| `pnpm test` | 默认运行无需数据库的测试 |
| `node docker/test.mjs` | 使用一次性 MySQL 运行完整接口测试，需要 Docker Compose |
| `pnpm run test:ui` | 用模拟接口核对桌面和移动布局，使用 4281 端口 |
| `pnpm e2e` | 构建后运行浏览器端到端测试，默认使用临时 MySQL 和 3101 端口 |

首次运行浏览器测试前执行 `pnpm exec playwright install chromium`。默认 Docker 测试读取生成的 `.env`，每次使用独立的临时库。也可使用[本机专用测试库](docs/ai/setup.md#本机验证)。测试会写入数据，勿在业务实例启用 `REQSTACK_TEST`。

## 常见问题

**启动时无法连接 MySQL**　检查数据库是否已启动、连接地址和端口、密码编码以及账号权限。Docker 用户可用 `docker compose ps` 查看数据库状态。

**首次登录失败**　确认导入的是完整的 [reqstack.sql](docs/reqstack.sql)，检查服务日志和初始密码。若首次启动提示密码不合规，修正配置后重启即可。已改密的实例请使用新密码。

**导入时提示表已存在**　停止导入，核对当前库及备份。已有实例直接启动。首次导入中断时，先排查 SQL 错误，再使用新的空库重试。

## 参与贡献

欢迎通过 Issue 提交复现步骤、运行环境、预期和实际结果，请先移除凭据和真实业务数据。提交 Pull Request 时说明改动范围、验证方式和结果。涉及数据库结构的改动需同步检查 Prisma 模型、首次安装 SQL 和已有实例的升级路径。

## 许可证

本项目使用 [MIT License](LICENSE)。Copyright (c) 2026 ReqStack Contributors.
