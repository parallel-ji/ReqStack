# 本地运行与备份

## 服务位置

- 默认 Web 和 API 共用 127.0.0.1:3100，数据库使用 127.0.0.1:33306。Docker Compose 默认项目名 reqstack。开发模式使用 5173 前端和 3100 API。
- 数据库存放于 Compose 的 mysql-data 卷。容器附件位于 attachments 卷的 /app/uploads，开发方式默认在项目 uploads 目录。切换运行方式时一并迁移附件。
- 用 `docker compose ps` 检查状态，用 `docker compose logs --tail=80 app` 排查启动异常。MySQL 只在空数据卷上导入 [初始化 SQL](reqstack.sql)。应用首次启动会创建管理员，之后保留已有账号和权限。更改代码后执行 `docker compose up -d --build`。
- `docker compose stop` 不会删除卷。不要执行带 -v 的 down，除非明确要销毁所有数据。

## 备份

确保没有开发服务或外部写入。以下示例针对全容器运行方式，在仓库根目录执行。备份目录、密钥和转储文件需限制访问，另外保留一份加密的离线备份。

```sh
umask 077
backup="$HOME/ReqStack-backups/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"
docker compose stop app
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump --no-tablespaces --single-transaction -u reqstack reqstack' > "$backup/db.sql"
docker compose cp app:/app/uploads "$backup/uploads"
cp .env "$backup/.env"
docker compose start app
```

确认所有步骤成功、转储非空、附件齐全，再验证独立恢复。开发模式用本地 uploads 目录替代 compose cp。

## 恢复

在空的独立工作区和新的 Compose 项目中执行。恢复前核对目标数据库、端口和卷，SQL 导入可能覆盖同名表。先将备份的 .env 放入目标目录，在源实例停止时使用原端口，或调整新实例端口。使用与备份匹配的代码版本。

```sh
docker compose up -d --wait mysql
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u reqstack reqstack' < "$backup/db.sql"
docker compose build app
docker compose run --rm --no-deps --user root -v "$backup/uploads:/restore:ro" app sh -c 'cp -a /restore/. /app/uploads/ && chown -R node:node /app/uploads'
docker compose up -d app
```

登录后核对需求编号、条数、操作历史、字典、附件下载以及人员范围。脱离原环境的恢复实例须重新生成 JWT_SECRET 并停用或轮换旧 API 密钥。修改 .env 中数据库密码只影响新建卷的初始凭证，已有数据库需先完成账号密码变更。

`SECRETS_KEY` 用于解密数据库中的登录 Client Secret、模型服务商密钥和 MCP 服务凭据。备份 .env 时应一并离线保存且限制访问；恢复后必须使用原 `SECRETS_KEY` 才能继续解密，若主动更换主密钥，需在「登录方式」和「AI 智能体配置」重新填写各平台密钥。`PUBLIC_BASE_URL` 决定 OAuth2/OIDC 回调地址和登录后回跳地址，恢复或迁移到新域名、端口后需同步更新并在身份提供方处登记新的回调地址。

## 本机样例与回退

日常启动不会重建需求。以下命令会使用当前配置的数据库。请先核对 `DATABASE_URL` 和 `UPLOAD_DIR`，仅在隔离的开发环境中操作。自动化测试使用的临时库见[开发与测试](../readme.md#开发与测试)。

### 选择样例

完成 SQL 初始化后，可在空的开发库执行 `pnpm demo` 创建 12 条基础需求（`DEMO-1001` 至 `DEMO-1012`）。文档截图在此基础上调整了标题、参与人和跟进记录，并补充了模拟分析，导入后内容会有所不同。

如需验证不同账号的权限，可选用 `pnpm demo:local`。它按导入当天的上海日期生成 29 条 `DEMO-L` 需求，包含 1 条回收站记录。请先检查以下条件。

- 使用本机 `reqstack` 开发库，已启用 `admin` 管理员，没有生效的定时报告计划。
- 已启用财务数字化、数据应用、数据仓库、数据分析、流程中台、协同办公、人力资源七个板块，以及新功能、优化、故障修复、调研分析四种需求类型。
- 已有完整的 29 条样例时，重复执行会保留数据和提醒日期。若已有基础样例或协同样例不完整，脚本会停止，请先核对[预览清单](#重建前检查)。

### 验证协同功能

脚本创建两个普通提报账号 `demo_submit` 和 `demo_collab`，随机密码保存在本机 `output/local-demo/测试账号.txt`。用两个浏览器会话分别登录，打开 `DEMO-L04`，对比已同步进展和内部进展的可见范围。

| 样例 | 验证内容 |
| --- | --- |
| `DEMO-L01` | 缺项提示 |
| `DEMO-L04`、`DEMO-L12` | 当前版本和过期版本的模拟分析 |
| `DEMO-L06` | 未排期需求关联工单，使用占位网址 |
| `DEMO-L07`、`DEMO-L14` | 挂起与复看 |
| `DEMO-L10`、`DEMO-L27` 至 `DEMO-L29` | 直接驳回与其他办结的统计口径 |
| `DEMO-L24`、`DEMO-L25` | 回收站恢复与重开历史 |

用 `output/local-demo/批量导入练习.xlsx` 验证预检，预计 3 行通过、2 行报错。确认导入会新增独立需求，需要另外处理。

导入脚本不会调用真实模型。实际生成报告时会按当前模型配置发送授权范围内的材料。样例会进入统计和团队回顾，测试完毕可在「用户与权限」停用两个测试账号，按编号前缀 `DEMO-L` 找到样例并移入回收站。

### 重建前检查

1. [备份数据库、附件和配置](#备份)，执行 `pnpm demo:preview` 预览清单。仅匹配来源为 `DEMO` 且编号为 `DEMO-L01` 至 `DEMO-L29` 或 `DEMO-1001` 至 `DEMO-1012` 的需求，包含回收站。有生效的报告计划、引用样例的报告或运行中的样例任务时，脚本会停止重建。
2. **重建会删除命中样例及关联数据，包括手动修改。** 确认清单后才执行 `pnpm demo:rebuild`。脚本在事务中重建 29 条协同样例，旧附件归档至 `output/local-demo`，保留测试账号、密码和业务编号序列。

### 回退版本

先停止写入并保留现状。恢复与备份匹配的源码和依赖，按[恢复步骤](#恢复)将备份 SQL 导入新的空库，恢复对应附件和配置。本机运行时核对 `DATABASE_URL` 和 `UPLOAD_DIR`，执行 `pnpm build` 重新生成 Prisma 客户端并构建。核对登录、角色、需求数量、附件和配置后再切换连接。单独核对并保留备份之后的新增数据，避免覆盖原库。
