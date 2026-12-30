# 外部 Agent 主动拉取与回写

本文描述外部调用方向 ReqStack 发起的请求。ReqStack 主动调用模型服务的配置及执行流程见 [AI 模型服务接入说明](ai/setup.md)。两种方向的凭据分别管理。

外部密钥仅可在授权范围内读取业务字段和允许访问的附件。密钥的读取权限不授予内部进展、计划、私人回顾或报告访问权。进展同步必须由登录的负责人或管理员确认。详见 [协同接口](collaboration.md)。

服务根地址为 `http://127.0.0.1:3100/api/v1`。机器可读接口定义在 `/docs-json`。仅监听本机时，远端 Agent 需要通过经过授权的内网部署访问。

管理员进入「API 密钥」，指定名称、有效期和允许的板块。显式勾选全部板块才包含未分类池。明文只展示一次，请写入调用平台的密钥管理，不要放入代码或请求参数。轮换后旧凭证立即失效。

| 权限 | 功能 |
|---|---|
| read | 授权范围内的查询、详情、历史、上下文、附件读取 |
| create | 提报和批量提报 |
| analyze | 回写分析结果 |
| attach | 添加附件 |
| link | 按流程配置为跟进中的需求关联外部工单 |
| export | 与 read 一起使用以导出 Excel |

## 调用流程

通过进程环境提供 REQSTACK_TOKEN。示例使用具有 read、create、analyze 的全局测试密钥。板块密钥提交时还需填写从 meta 取得的 domainId。ID 使用十进制字符串，版本号使用数字。

```sh
BASE=http://127.0.0.1:3100/api/v1
AUTH="Authorization: Bearer $REQSTACK_TOKEN"
curl -sS "$BASE/meta" -H "$AUTH"
curl -sS "$BASE/requirements" -H "$AUTH" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: finance-20261217-0001' \
  -d '{"title":"采购付款分析报表按账期拆分","submitterName":"财务同事","externalId":"finance-20261217-0001"}'
```

每条需求都需要提供 `title`，可选的 `originalContent` 用于保留原文。`submitterName` 是需求提出人的姓名，`submitterId` 是提报账号 ID。外部调用方可以像上例一样只提供姓名，系统不会自动关联同名账号。两者同时提供时保留填写的姓名，只有提报账号用于判断归属和同步权限。

保存响应 data.id。以下假设 ID 为 1，调用前替换为实际值。

```sh
ID=1
curl -sS "$BASE/requirements/$ID/context" -H "$AUTH"
curl -sS "$BASE/requirements/$ID/agent-results" -H "$AUTH" -H 'Content-Type: application/json' -d '{
  "schemaVersion":"1.0",
  "analysisId":"run-001",
  "sourceVersion":1,
  "summary":"增加账期分析维度",
  "goals":["提高采购付款进度可见性"],
  "businessDomain":"财务数字化",
  "requirementType":"数据报表",
  "relatedSystems":["采购系统"],
  "dependencies":["付款明细同步"],
  "impactScope":["财务部门"],
  "questions":["是否包含历史年度数据"],
  "risk":{"level":"MEDIUM","description":"跨系统口径需要统一"},
  "estimatedWorkload":3.5,
  "suggestedPriority":"P1",
  "evaluation":"确认统计口径后排期"
}'
```

读取上下文中的 version 作为 sourceVersion。风险编码为 HIGH、MEDIUM 或 NONE。按名称匹配有效板块和类型。无法匹配的分析保留在原始 JSON。回写不改变正式字段或状态。负责人在 Agent 分析页选择要采纳的建议，版本落后时显示警告。

## 同步和重试

- GET /requirements?updatedSince=2026-12-01T00:00:00Z&pageSize=100 按更新时间、ID 升序返回。后续用 cursor 传回 data.nextCursor，保留筛选条件，page 保持 1。空页后保留上次非空游标。以 ID 和 version 去重，忽略仅因 Agent 自己回写造成的更新时间变化。软删除记录不对外返回，缓存权限与删除状态需定期复核。
- 普通列表按更新时间倒序，支持 q、domainId、status、priority、risk、ownerId、type、tagId、submitterName、from、to。主状态使用 PENDING、IN_PROGRESS、DONE。查询已排期待交接需求用 `status=IN_PROGRESS&planned=true&unlinked=true`。去掉 planned 条件可包含未排期需求。另支持 isHeld 和 completionType，详见[流程与接口说明](collaboration.md#接口速查)。关联工单 POST /requirements/{id}/external-links，正文提供 ticket 和 http 或 https 地址 url。
- 批量 POST /requirements/batch 正文为 `{"items":[{"title":"需求一"}]}`。每批最多 500 行，单次 JSON 上限 8 MB，任一行失败整批回滚。创建和批量请求重试须复用 Idempotency-Key 和原正文。分析使用 analysisId 去重，同一调用方和需求不得将该编号用于另一份分析。
- JSON 响应包含 code、message、data、requestId，分页结果包含 items、total、page、pageSize。附件与 Excel 直接返回文件流。400 表示校验失败，401 需更新凭证，403 权限不足，404 不可见或记录不存在，409 需核对版本或幂等键。记录 requestId 便于管理员排查。
- 普通人工修改、流转、认领、删除和附件操作提交当前 version。上传使用 multipart/form-data 字段 file，人工请求另带 version。外部密钥不能 PATCH 正式字段、推进状态或采纳建议。
