# ReqStack AI 模型服务接入及验收

## 本机部署

使用 Node.js 24、pnpm 8 和本机 MySQL 8。数据库统一按 [README](../../readme.md) 初始化，首次安装仅导入一份 SQL。服务端配置 SECRETS_KEY 后可以加密保存服务凭证。登录方式沿用本地、OAuth2 或 OIDC。AI 调用采用独立的服务凭证。

从[管理员手册](providers.md)开始配置。所有内置分析经 Pi Agent 执行。启用自动分析前先完成模型探测、智能体试运行和场景绑定。首版支持远程 [MCP 工具](mcp.md) 和内置工具。外部调用方主动提交的 [Agent 回写](../agent.md) 继续独立接收。

## 从分析到采纳

AI 默认关闭。管理员在「模型服务」中选择一个已启用的模型，点击「一键初始化智能体」。完成后在「智能体」查看配置，再到「场景绑定」核对启用状态。业务分析、内部评估和周期工作总结分别绑定，开启需求分析无需启用全部场景。

![智能体列表展示需求分析助手、内部评估助手和周期工作总结助手](../images/agents.png)

```mermaid
flowchart TB
    start["自动触发或手动分析"] --> business["业务分析"]
    business -->|校验通过| check{"满足内部评估条件？"}
    business -->|失败| stop["记录原因，等待重试"]
    check -->|是| internal["独立执行内部评估"]
    check -->|否| save["保存有效结果"]
    internal -->|成功| save
    internal -->|失败，仅保留业务结果| save
    save --> review["人工核对可见建议"]
    review -->|选择字段并确认采纳| update["校验后更新所选字段"]
    review -->|暂不采纳| keep["保留建议，字段不变"]
    classDef manual fill:#fff4df,stroke:#c87d16,color:#814400
    classDef adopted fill:#e1f7ef,stroke:#18865e,color:#07533b
    class review manual
    class update adopted
```

普通提报人发起时只做业务分析。只有管理员或授权负责人发起，且内部评估场景已绑定可用智能体，才会继续评估。下图展示负责人在「Agent 分析」中看到的两部分结果。截图使用模拟分析内容，未向外部模型发送数据。

![财务月结需求的业务分析、待确认问题和仅授权人员可见的内部评估](../images/analysis.png)

分析不会自动修改正式字段或推进状态。负责人核对建议后，只勾选要采纳的字段。服务端重新校验权限和版本，再更新正式字段。若工具提出写操作，还需[单独逐项确认](mcp.md)，执行前重新校验权限。周期工作总结使用授权范围内的回顾数据，不调用工具。

## 触发方式与接口

以下均为 `/api/v1` 下的相对路径，使用原有 Bearer 鉴权。写操作返回统一响应。触发分析时需启用 AI 总开关并绑定可用的业务分析智能体。

| 接口 | 调用条件和正文 |
| --- | --- |
| `GET ai/settings` | 管理员读取全局配置和模型服务商列表。返回密钥配置状态，不返回密钥 |
| `POST ai/settings` | 管理员提交全局配置，见下方示例 |
| `GET ai/providers` | 管理员读取支持的协议类型和已配置模型服务商 |
| `POST ai/providers` | 管理员新增或编辑模型服务商，见[服务商配置](./providers.md) |
| `GET ai/providers/{id}/models` | 管理员读取指定服务商的候选型号，见[模型候选列表](#模型候选列表) |
| `POST ai/models` | 管理员在模型目录中登记模型 |
| `POST ai/models/{id}/check` | 管理员提交 `{}`，仅探测指定模型，不发送需求内容 |
| `GET/POST ai/models/{id}/initialize` | 管理员预览并确认初始化 |
| `POST ai/agents/{id}/test` | 管理员提交 `{"scene":"business"}` 或 `{"scene":"internal"}`，通过 Pi 试运行选定的智能体 |
| `POST requirements` | 人工新建遵循全局自动分析开关。外部 API 在正文指定 `autoAnalyze: true` 申请分析，默认关闭 |
| `POST requirements/intake-analysis` | 保存前按草稿同步解析表单字段，正文至少包含 `originalContent`，可附带已填 `title`、`domainId`、`type`、`tagIds` 等。不创建需求，仅返回可回填字段 `fields` 与整理建议 `analysis` |
| `POST requirements/batch` | 顶层 `autoAnalyze` 控制整批。Excel 预览不触发，确认时可勾选，默认关闭 |
| `POST requirements/{id}/analyze` | 授权负责人或管理员提交 `{"version":3}`。返回本地任务编号及状态。版本冲突或已有活动任务时返回 409 |
| `GET requirements/{id}` | 查看 `aiState`、结果版本、已发布反馈。管理人员可读脱敏后的 `aiError` |
| `GET requirements/{id}/ai-progress` | 仅授权负责人或管理员读取最新分析任务及运行、工具调用的脱敏进度。每次请求重新校验需求可见性与管理权限；不返回提示词、模型正文、工具参数/返回值或原始快照 |
| `POST requirements/{id}/agent-results/{resultId}/adopt` | 负责人按字段采纳，例如 `{"version":3,"fields":["description","goal"]}` |
| `POST requirements/{id}/feedback` | 负责人或管理员单独提交 `{"version":4,"content":"已确认报表范围，下一步核对样本。"}`。提报人可读已发布内容 |

保存全局配置时可使用以下请求体。

```json
{
  "enabled": false,
  "autoAnalyze": true,
  "timeoutSeconds": 90
}
```

以下示例添加百炼服务商。

```json
{
  "type": "BAILIAN",
  "name": "默认百炼服务",
  "enabled": true,
  "config": {
    "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "jsonMode": true
  },
  "secret": "替换为百炼 API Key"
}
```

以下示例使用 OpenAI 兼容协议。

```json
{
  "type": "OPENAI",
  "name": "自建模型服务",
  "enabled": true,
  "config": {
    "baseUrl": "https://llm.example.com/v1",
    "jsonMode": true
  },
  "secret": "替换为API Key"
}
```

## 模型候选列表

服务商保存后，使用管理员登录令牌调用 `GET /api/v1/ai/providers/{id}/models`，将 `{id}` 替换为服务商的 `data.id`。示例响应中的 `data` 如下。

```json
{
  "items": [
    { "modelKey": "qwen-plus", "name": "Qwen Plus" }
  ]
}
```

- 后端只使用已保存的服务地址和凭据，禁用 HTTP 重定向。候选接口只返回名称与标识。前端在列表内筛选，搜索词不会发送给服务商。已登记的本地模型仍通过 `GET /api/v1/ai/models` 查询。
- [百炼模型列表](https://help.aliyun.com/zh/model-studio/list-models)使用 `output.models` 中的 `model` 和 `name`。配置为百炼官方 DashScope 或业务空间域名且路径为 `/compatible-mode/v1` 时，后端访问同域的 `/api/v1/models`，每页请求 100 条。首页返回 404 或 405 时再尝试兼容路径。
- [OpenAI 兼容列表](https://developers.openai.com/api/reference/resources/models/methods/list/)和自建网关使用已配置的服务地址追加 `/models`，读取 `data[].id`。有 `name` 或 `display_name` 时使用显示名称。若 `has_more` 为真，通过 `last_id` 和 `after` 翻页。
- 单次查询总超时 12 秒，最多 20 页。服务商已停用返回 400，非管理员返回 403。上游请求或解析失败返回 502，页面支持刷新及手动输入。若百炼密钥无法列出模型，请核对地域、工作空间地址和权限。
- 此改动无需数据库迁移。查询候选不会自动登记模型，选中并确认保存后才通过 `POST ai/models` 写入模型目录。创建示例如下。

```json
{
  "providerId": "1",
  "name": "财务分析模型",
  "modelKey": "qwen-plus",
  "enabled": true,
  "supportsTools": false
}
```

## 初始化接口

1. 使用管理员登录令牌访问 `GET ai/models/{id}/initialize`，路径使用模型记录 ID。响应 `data` 包含 `version`、`model`、`modelKey`、`provider` 和 `items`。每项包含场景 `scene`、智能体名称 `name` 和处理状态 `status`。
2. 向管理员展示预览。只有 `READY` 可创建。`BOUND` 表示已有绑定，`DISABLED` 表示已有停用绑定，`CONFLICT` 表示同名智能体需手动核对。没有可创建项时结束。
3. 确认后向同一路径发送 POST。将下面的 `version` 替换为上一步返回的完整版本，将 `scenes` 限定为待创建项。

```json
{
  "version": "替换为预览返回的 64 位版本值",
  "scenes": ["business", "internal"]
}
```

成功返回 HTTP 201，每项的 `CREATED` 表示创建及绑定成功，`SKIPPED` 表示未请求该场景。确认时会重新核对已有绑定和同名冲突，重复请求返回当前状态。模型或服务商已停用返回 400，非管理员返回 403，版本已变化返回 409，此时应重新预览。

## 分析任务

- 新任务按场景保存智能体、工具、模型与配置版本。执行期间相关配置或权限变化会使旧任务失效，请核对后重试。
- 创建、批量导入可带 `Idempotency-Key`。对同一提交重试时保持请求正文和键一致。成功但跳过已请求的分析时记录返回字段 `analysisSkipped`。编辑不自动重跑，已完成时不能重跑。
- `IDLE` 为尚无结果，`QUEUED` 为排队，`RUNNING` 为执行中，`SUCCESS` 为分析完成，`PARTIAL` 表示业务输出有效但内部评估失败，`FAILED` 为失败，`STALE` 提醒需求版本已有变化。`PARTIAL` 仅负责人和管理员可见，业务结果可继续使用，内部评估未保存；无内部评估权限的用户看到 `SUCCESS`。版本变化可能来自人工采纳、编辑或流转。模型执行本身不推进状态、不修改人工跟进时间。
- 单实例最多并行执行三条需求，每条需求只允许一个活动任务。启动时将中断的任务标为失败，避免自动重放。手动重新分析创建新批次。
- 详情页由 `GET requirements/{id}/ai-progress` 轮询展示排队、业务分析、工具调用、内部评估和终态过程：活跃任务约每 1.5 秒刷新，进入终态后停止并刷新结果；历史任务或 `STALE` 显示为“上次分析过程”。接口只返回任务/运行/工具的名称、状态、时间和错误摘要，缺失耗时返回空值。

## 检索与隔离

业务分析使用可共享的本需求原文、描述、目标和有效字典，不带内部评估、附件文件或历史候选。普通提报人仅生成业务分析。需要内部评估时，授权负责人可在详情中重新分析。只有管理员或授权负责人发起，且绑定了可用的内部评估智能体，才会执行第二个场景。每个场景独立会话，可以包含多轮工具调用。

内部评估追加本需求最近 8 条进展摘要。从同一板块最近更新的 200 条可见、未删除需求中排除自身，按中文连续双字、英文词和数字的集合重叠排序，至少两项匹配、Dice 分数不低于 0.12，最多发送 5 条候选的题名、编号、状态、描述节选和匹配分。未分类需求不做历史检索。候选只用于参考，返回未提供的编号会导致内部评估校验失败。

只有有权管理当前板块且有来源板块权限的用户才能读取完整结果和内部依据。其他查看者只能读独立生成的业务结果。人工采纳不会发布内部结论。变更板块时原板块评估保留在授权历史内，新板块重新评估。交接摘要使用业务反馈。工作量、风险和评估结论按权限从详情、历史、查询和导出中过滤。外部 Agent 直接回写的单份 JSON 作为内部资料处理。

## 处理故障

| 现象 | 检查方式 |
| --- | --- |
| 连接检查提示网络错误或超时 | 核对服务地址、网络连通性、代理或防火墙；确认地址为 HTTPS 且不含凭据和查询参数 |
| 连接检查提示 401、403 或 404 | 核对 API Key、模型名称、服务地址和业务空间权限；百炼 API Key 需与地域、业务空间匹配 |
| 模型服务请求失败或正文不是 JSON | 核对模型名称、API Key、JSON 输出模式和模型对系统提示词的遵循能力 |
| 提示服务密钥无法解密 | 确认 `SECRETS_KEY` 与加密保存时一致，然后重新填写服务密钥 |
| 状态为部分完成 | 查看受限的错误摘要，核对内部输出格式、估算依据和引用编号。已有业务结果可继续使用 |
| 提示需求已变化 | 需求在分析期间被编辑、采纳或流转，核对后手动重新分析 |
| 提示执行超时 | ReqStack 停止等待并将任务标为失败，可查看 `reqstack_requirement_ai_task.runs` 中的响应编号与用量信息，核对后重跑 |
| 模型返回 Markdown 围栏、未提供的历史编号或无依据的人天 | 对应输出校验失败，不采纳部分正文。调整模型或关闭/开启 JSON 模式后由负责人决定是否重跑 |

## 本机验证

`pnpm build` 校验类型并构建。`pnpm test` 默认只运行不依赖 MySQL 的测试。下列命令只可在独立的本机测试库运行。每次使用全新的 `reqstack_test` 库，先导入 [初始化 SQL](../reqstack.sql)，确保测试环境的 `ADMIN_PASSWORD` 至少 12 位、`JWT_SECRET` 至少 32 位。测试会创建账号和需求并更新测试配置。

```sh
export DATABASE_URL='mysql://测试用户:测试密码@127.0.0.1:3306/reqstack_test'
export REQSTACK_TEST=1
export UPLOAD_DIR=output/test-ai-files
pnpm build
pnpm test
pnpm demo
pnpm e2e
pnpm run test:ui
```

本机浏览器测试启动临时 3101 服务。模拟模型服务仅由 [ai.test.ts](../../tests/ai.test.ts) 在测试进程中注入。真实联调需要可访问的 OpenAI 兼容或百炼模型服务。联调时分别使用提报人和板块负责人，核对业务材料、相似候选、两套访问权限、独立反馈、来源受限的 Excel 和跨用户拒绝；切换模型或模型服务商时核对业务与内部模型选择、输出校验和结果执行人。
