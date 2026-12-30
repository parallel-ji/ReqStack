# MCP 接入与写入确认

ReqStack 通过 [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) 连接远程服务。首版支持工具发现、调用和服务级凭证。暂不启动本地命令、加载第三方插件代码或执行用户级 OAuth 授权。个人授权预留位置为 [CredentialResolver](../../apps/api/src/ai/mcp.ts)。

## 连接

在后端环境变量中列出完整地址，多个地址用英文逗号分隔。修改后重启。空白名单禁止外部 MCP 连接。不要在 URL 中放置凭据、查询参数或片段。禁止跳转。内网建议使用受信任的 HTTPS 地址。

```dotenv
MCP_ALLOWED_ENDPOINTS=https://knowledge.example.com/mcp,https://finance.example.com/mcp
```

1. 在「插件与工具」点击「新增 MCP 服务」，填写名称、完整地址和认证方式。无认证适用于已隔离的服务。Bearer 自动添加前缀。API Key 使用 X-API-Key。自定义请求头可以填写 X-App-Key 等名称。
2. 保存后测试连接，点击同步工具。系统通过初始化及分页 tools/list 发现工具。单次连接限制 15 秒，每个响应最多 1 MiB，最多 20 页、300 个工具。
3. 展开参数定义，实际核实工具行为和凭证所能访问的数据。新工具默认禁用。指定只读或写入、场景和允许的板块，确认核验并启用。再到智能体勾选该工具。未分类需求不能调用外部工具。
4. 先试运行模型，再使用隔离的测试需求验证远端连接。只读调用会真实发送模型选择的参数。工具定义变化、服务更换地址或凭证后须重新同步和审核。服务返回的数据也会作为模型输入。

服务凭据代表外部系统中的服务账号。ReqStack 在调用前检查场景、需求板块、角色和工具授权。远端必须保证服务账号只能访问该范围内的数据。建议每个受限数据集使用独立连接及凭证。无法限制数据范围时不要启用。授权人须确认只读工具确实不会产生副作用。

## 写工具合同

内置工具可提议修改整理描述、优先级和下次跟进日期。后者仅限内部评估。MCP 写工具须映射到上述一个字段。声明的参数只能包含 reqNo 和该业务字段。需求编号由后端绑定。例子如下。

```json
{
  "name": "sync_priority",
  "description": "将对应需求的优先级同步到已授权的业务系统",
  "inputSchema": {
    "type": "object",
    "properties": {
      "reqNo": {"type": "string"},
      "priority": {"type": "string", "enum": ["P0","P1","P2","P3"]}
    },
    "required": ["reqNo","priority"],
    "additionalProperties": false
  }
}
```

对应授权选择「优先级」。外部工具只修改远端，内置工具只更新 ReqStack。平台无法据此创建研发工单或代审批。目标系统必须对 reqNo 及业务操作再次鉴权，并建议按 Idempotency-Key 去重。

提案只在所属分析结果验证成功后保存，有效期 24 小时。登录用户在需求详情逐项处理，确认前检查目标、参数和来源。提报人仅能处理本人待跟进需求中允许编辑的业务字段。内部建议仅向授权管理人员提供。外部 API 令牌不能确认或拒绝。拒绝、过期或版本变化后不得执行原提案。

远程调用前先锁定提案。确认后出现网络中断、服务重启或响应不明时显示「待核实」。请在运行记录中复制调用追踪号，在目标系统确认是否生效。系统不会自动重放，远程系统不提供幂等保障时无法保证跨系统恰好一次。

## API

- GET 或 POST `/api/v1/ai/mcp-servers` 查询、保存服务。认证枚举为 NONE、BEARER、API_KEY、HEADER。只有 HEADER 需要 authHeader。
- POST `/api/v1/ai/mcp-servers/{id}/check` 或 `/sync`，正文使用空对象。
- GET 或 POST `/api/v1/ai/tools` 查询、设置授权。例如 `{"id":"8","revision":1,"scenes":["internal"],"domains":["3"],"effect":"WRITE","permission":"priority","reviewed":true,"enabled":true}`。
- 写入确认和审计接口见[管理手册](providers.md)。外部 Agent 拉取需求的独立接口见[外部接入文档](../agent.md)。
