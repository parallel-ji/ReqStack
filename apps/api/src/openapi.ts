import type { OpenAPIObject } from '@nestjs/swagger'
const string = { type: 'string' as const },
  date = { ...string, format: 'date' },
  version = { type: 'integer' as const, minimum: 1 },
  ids = { type: 'array' as const, items: string }
const fields = {
  title: string,
  description: string,
  goal: string,
  domainId: string,
  type: string,
  submitterId: {
    ...string,
    nullable: true,
    description: '提报账号 ID，决定需求归属和进展同步权限。普通用户无需传入。',
  },
  submitterName: {
    ...string,
    nullable: true,
    maxLength: 180,
    description: '需求提出人姓名，可与提报账号姓名不同。单独改名保留账号，留空时使用已关联账号的姓名。',
  },
  priority: { ...string, enum: ['P0', 'P1', 'P2', 'P3'] },
  tagIds: ids,
  expectedOnlineDate: date,
  remark: string,
}
const form = {
  ...fields,
  ownerId: string,
  stakeholderIds: ids,
  collaboratorIds: ids,
  nextFollowUpAt: date,
  workload: { type: 'number' },
  risk: string,
  riskDesc: string,
  evaluationSummary: string,
}
const create = {
  ...form,
  autoAnalyze: { type: 'boolean', description: '外部调用方申请分析' },
  originalContent: { ...string, description: '需求原文，选填，供追溯和 AI 整理' },
  nextStep: { ...string, description: '下一步内容，首次创建时可选' },
  initialProgress: {
    type: 'object',
    properties: { content: string, occurredOn: date },
    required: ['content'],
    description: '首次录入需求时同步记录的已有进展',
  },
  externalId: string,
}
const reportFilters = {
  period: { ...string, enum: ['week', 'month'] },
  scope: { ...string, enum: ['mine', 'team'] },
  domainId: string,
  ownerId: string,
}
const examples: Record<string, [Record<string, any>, string[], object]> = {
  reports: [
    { ...reportFilters, from: date, to: date },
    ['from', 'to'],
    { period: 'week', scope: 'mine', from: '2026-12-21', to: '2026-12-27' },
  ],
  'report-schedules': [
    {
      ...reportFilters,
      id: string,
      version,
      enabled: { type: 'boolean' },
      weekday: { type: 'integer', minimum: 0, maximum: 31, description: '周一至周日 1–7，月末 0' },
      clock: string,
    },
    ['period', 'weekday', 'clock'],
    { period: 'month', weekday: 0, clock: '17:00', scope: 'mine', enabled: true },
  ],
  'edit-report': [{ version, body: string }, ['version', 'body'], { version: 1, body: '第一版工作总结' }],
  models: [
    {
      id: string,
      revision: version,
      providerId: string,
      modelKey: string,
      name: string,
      enabled: { type: 'boolean' },
      supportsTools: { type: 'boolean' },
    },
    ['providerId', 'modelKey', 'name', 'enabled', 'supportsTools'],
    { providerId: '1', modelKey: 'qwen-plus', name: '评估模型', enabled: true, supportsTools: true },
  ],
  agents: [
    {
      id: string,
      revision: version,
      name: string,
      modelId: string,
      instruction: string,
      toolIds: ids,
      maxTurns: version,
      maxCalls: version,
      enabled: { type: 'boolean' },
    },
    ['name', 'modelId', 'enabled', 'maxTurns', 'maxCalls'],
    {
      name: '财务分析',
      modelId: '1',
      toolIds: [],
      instruction: '梳理付款目标',
      maxTurns: 6,
      maxCalls: 8,
      enabled: true,
    },
  ],
  scenes: [
    {
      scene: { ...string, enum: ['business', 'internal', 'report'] },
      agentId: string,
      enabled: { type: 'boolean' },
      revision: version,
    },
    ['scene', 'agentId', 'enabled'],
    { scene: 'business', agentId: '1', enabled: true, revision: 1 },
  ],
  'mcp-servers': [
    {
      id: string,
      revision: version,
      name: string,
      endpoint: string,
      authType: { ...string, enum: ['NONE', 'BEARER', 'API_KEY', 'HEADER'] },
      authHeader: string,
      secret: { ...string, writeOnly: true },
      enabled: { type: 'boolean' },
    },
    ['name', 'endpoint', 'authType', 'enabled'],
    { name: '知识库', endpoint: 'https://mcp.example.com/mcp', authType: 'NONE', enabled: true },
  ],
  tools: [
    {
      id: string,
      revision: version,
      effect: { ...string, enum: ['READ', 'WRITE'] },
      permission: string,
      scenes: ids,
      domains: ids,
      enabled: { type: 'boolean' },
      reviewed: { type: 'boolean' },
    },
    ['id', 'revision', 'enabled', 'scenes'],
    {
      id: '1',
      revision: 1,
      effect: 'READ',
      scenes: ['internal'],
      domains: ['1'],
      enabled: true,
      reviewed: true,
    },
  ],
  test: [{ scene: string, domainId: string }, ['scene'], { scene: 'internal' }],
  confirm: [
    { version, digest: string },
    ['version', 'digest'],
    { version: 1, digest: '使用待确认项的原始摘要' },
  ],
  reject: [
    { version, digest: string },
    ['version', 'digest'],
    { version: 1, digest: '使用待确认项的原始摘要' },
  ],
  login: [
    { username: string, password: { ...string, format: 'password' } },
    ['username', 'password'],
    { username: 'admin', password: '' },
  ],
  create: [create, ['title'], { title: '采购付款分析报表增加账期维度', originalContent: '希望按公司汇总每月付款' }],
  initialize: [
    {
      version: { ...string, minLength: 64, maxLength: 64, description: '使用本模型预览接口返回的版本' },
      scenes: {
        type: 'array',
        minItems: 1,
        maxItems: 3,
        items: { ...string, enum: ['business', 'internal', 'report'] },
      },
    },
    ['version', 'scenes'],
    { version: '请使用 GET 预览返回的 version', scenes: ['business', 'internal', 'report'] },
  ],
  settings: [
    {
      enabled: { type: 'boolean' },
      autoAnalyze: { type: 'boolean' },
      timeoutSeconds: { ...version, minimum: 10, maximum: 300 },
    },
    ['enabled', 'autoAnalyze', 'timeoutSeconds'],
    {
      enabled: false,
      autoAnalyze: true,
      timeoutSeconds: 90,
    },
  ],
  providers: [
    {
      id: string,
      updatedAt: { ...string, description: '编辑时提供原记录时间戳' },
      type: { ...string, enum: ['OPENAI', 'BAILIAN'] },
      name: string,
      enabled: { type: 'boolean' },
      config: {
        type: 'object',
        properties: { baseUrl: string, jsonMode: { type: 'boolean' } },
        additionalProperties: false,
        description: '服务地址和 JSON 模式。模型在模型目录单独登记。',
      },
      secret: { ...string, format: 'password' },
      clearSecret: { type: 'boolean' },
    },
    ['type', 'name', 'config'],
    {
      type: 'OPENAI',
      name: '自建模型服务',
      enabled: true,
      config: {
        baseUrl: 'https://llm.example.com/v1',
        jsonMode: true,
      },
      secret: 'sk-***',
    },
  ],
  'auth-settings': [{ localEnabled: { type: 'boolean' } }, ['localEnabled'], { localEnabled: true }],
  'auth-providers': [
    {
      id: string,
      type: { ...string, enum: ['OIDC', 'OAUTH2'] },
      name: string,
      enabled: { type: 'boolean' },
      sort: version,
      config: { type: 'object', description: 'Client、端点、字段映射与账号绑定开通策略' },
      secret: { ...string, format: 'password' },
      clearSecret: { type: 'boolean' },
    },
    ['type', 'name', 'config'],
    {
      type: 'OIDC',
      name: '企业统一登录',
      enabled: true,
      sort: 10,
      config: {
        issuer: 'https://idp.example.com',
        clientId: 'reqstack',
        clientAuth: 'basic',
        scopes: ['openid', 'profile', 'email'],
        provisioning: { mode: 'bind' },
      },
    },
  ],
  'auth-identity': [
    {
      userId: string,
      providerId: string,
      subject: string,
      email: string,
      remove: { type: 'boolean' },
    },
    ['userId', 'providerId'],
    { userId: '1', providerId: '1', subject: 'u-1001', email: 'user@example.com' },
  ],
  exchange: [{ ticket: string }, ['ticket'], { ticket: 'lt_***' }],
  start: [{ returnTo: string }, [], { returnTo: '/requirements/1' }],
  feedback: [
    { version, content: string },
    ['version', 'content'],
    { version: 1, content: '计划新增筛选条件' },
  ],
  'intake-analysis': [
    {
      originalContent: {
        ...string,
        minLength: 1,
        maxLength: 200000,
        description: '需求原文，必填',
      },
      title: string,
      description: string,
      goal: string,
      domainId: string,
      type: string,
      expectedOnlineDate: date,
      tagIds: ids,
    },
    ['originalContent'],
    {
      originalContent: '希望按公司汇总每月付款，便于财务核对。',
      domainId: '1',
      tagIds: ['1'],
    },
  ],
  analyze: [{ version }, ['version'], { version: 1 }],
  batch: [
    {
      autoAnalyze: { type: 'boolean', default: false },
      items: { type: 'array', items: { type: 'object', properties: create, required: ['title'] } },
    },
    ['items'],
    { items: [{ title: '新增报表' }] },
  ],
  edit: [{ ...form, version }, ['version'], { version: 1, title: '修订标题' }],
  hold: [
    { version, isHeld: { type: 'boolean' }, holdReason: string, nextFollowUpAt: date },
    ['version', 'isHeld'],
    { version: 1, isHeld: false },
  ],
  transitions: [
    {
      version,
      status: { type: 'string', enum: ['IN_PROGRESS', 'DONE'] },
      completionType: string,
      reason: string,
    },
    ['version', 'status'],
    { version: 1, status: 'DONE', completionType: 'NORMAL' },
  ],
  'agent-results': [
    {
      analysisId: string,
      schemaVersion: string,
      sourceVersion: version,
      summary: string,
      goals: ids,
      businessDomain: string,
      requirementType: string,
      dependencies: ids,
      relatedSystems: ids,
      impactScope: ids,
      questions: ids,
      risk: { type: 'object', properties: { level: string, description: string } },
      suggestedPriority: string,
      estimatedWorkload: { type: 'number' },
      evaluation: string,
    },
    ['schemaVersion', 'analysisId', 'sourceVersion'],
    {
      schemaVersion: '1.0',
      analysisId: 'run-1',
      sourceVersion: 1,
      summary: '分析摘要',
      suggestedPriority: 'P1',
    },
  ],
  'follow-up-plan': [
    { version, nextStep: string, nextFollowUpAt: date, plannedOnlineDate: date },
    ['version'],
    { version: 1, nextStep: '核对口径' },
  ],
  share: [{ version }, ['version'], { version: 2 }],
  adopt: [{ version, fields: ids }, ['version', 'fields'], { version: 1, fields: ['priority'] }],
  'follow-ups': [
    {
      version,
      occurredOn: date,
      content: string,
      conclusion: string,
      nextStep: string,
      nextFollowUpAt: date,
      notifyUserIds: { ...ids, description: '当前需求的活跃协同人账号 ID' },
    },
    ['version', 'content'],
    { content: '已联系业务方', version: 1, notifyUserIds: ['2'] },
  ],

  'external-links': [
    { version, url: string, ticket: string },
    ['ticket', 'url'],
    { ticket: 'REQ-1', url: 'https://example.org/REQ-1' },
  ],
}
export function describe(doc: OpenAPIObject) {
  for (const [path, entry] of Object.entries(doc.paths)) {
    const name = path.split('/').pop()!
    for (const method of ['get', 'post', 'patch', 'delete'] as const) {
      const op = entry[method]
      if (!op) continue
      op.parameters = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
        name,
        in: 'path',
        required: true,
        schema: string,
      }))
      if (method === 'get' && ['requirements', 'export', 'dashboard', 'statistics'].includes(name)) {
        for (const param of [
          'page',
          'pageSize',
          'q',
          'domainId',
          'type',
          'status',
          'ownerId',
          'submitterName',
          'priority',
          'tagId',
          'risk',
          'from',
          'to',
          'view',
          'todo',
          'updatedSince',
          'cursor',
          'unlinked',
          'planned',
          'isHeld',
          'completionType',
        ])
          op.parameters.push({
            name: param,
            in: 'query',
            schema: ['page', 'pageSize'].includes(param)
              ? version
              : param === 'status'
                ? { type: 'string', enum: ['PENDING', 'IN_PROGRESS', 'DONE'] }
                : ['isHeld', 'planned'].includes(param)
                  ? { type: 'boolean' }
                  : string,
          })
      }
      if (method === 'get' && (path.includes('/recaps') || name === 'timeline')) {
        op.parameters = op.parameters.filter((p) => 'in' in p && p.in === 'path')
        for (const param of name === 'timeline'
          ? ['pageSize', 'cursor']
          : ['period', 'scope', 'domainId', 'ownerId', 'from', 'to'])
          op.parameters.push({
            name: param,
            in: 'query',
            required: param === 'from' || param === 'to',
            schema: param === 'pageSize' ? version : ['from', 'to'].includes(param) ? date : string,
          })
      }
      if (path.includes('/notifications') && method === 'get' && name === 'notifications') {
        op.parameters.push(
          {
            name: 'filter',
            in: 'query',
            schema: { ...string, enum: ['all', 'unread'] },
          },
          { name: 'page', in: 'query', schema: version },
          { name: 'pageSize', in: 'query', schema: version },
        )
      }
      if (path.includes('/notifications')) {
        if (name === 'notifications')
          op.description = '仅登录用户读取本人站内信；按当前可见性过滤，已失去需求可见权限的历史消息不会返回'
        if (name === 'count') op.description = '仅登录用户读取本人未读站内信数量'
        if (name === 'read-all') op.description = '仅登录用户将本人当前可见的站内信全部标记已读'
        if (method === 'post' && path.endsWith('/{id}/read'))
          op.description = '仅登录用户将本人指定站内信标记已读，重复标记保持已读时间不变'
      }
      if (name === 'timeline') op.description = '按实际发生日期倒序读取可见动态，下一页传回 nextCursor'
      if (name === 'share') op.description = '负责人同步指定进展和关联附件给提报人'
      if (name === 'reports')
        op.description = method === 'post' ? '异步生成私人报告，返回任务 ID' : '我的报告列表'
      if (name === 'report-schedules') op.description = '私人定时计划，更新时提交 id 与 version'
      if (name === 'runs')
        for (const param of ['page', 'state', 'agentId', 'scene', 'reqNo', 'from', 'to'])
          op.parameters.push({ name: param, in: 'query', schema: param === 'page' ? version : string })
      if (path.includes('/ai-actions'))
        op.description = '仅登录用户可按业务权限查看或处理，确认和拒绝均须提交原始版本及摘要'
      if (name === '{resource}')
        op.description =
          '管理员可用资源包括 users、roles、domains、dict、tags、tokens、workflow、config 和 logs（只读）；角色支持维护名称、颜色、排序、启停与权限组合'
      if (['auth-settings', 'auth-providers', 'auth-identity'].includes(name))
        op.description = '管理员登录方式配置接口，客户端密钥加密保存且不会回显'
      if (name === 'initialize')
        op.description =
          method === 'get'
            ? '管理员预览智能体初始化，返回模型版本与逐场景状态'
            : '管理员仅提交预览中可创建的场景。已有或停用绑定及同名智能体均跳过。'
      const providerModels = path.endsWith('/ai/providers/{id}/models')
      if (providerModels)
        op.description = '管理员查询启用的服务商返回的候选模型，按名称或标识在客户端筛选，不写入模型目录'
      if (name === 'providers') op.description = '模型服务商连接配置，服务密钥加密保存且不会回显'
      if (name === 'settings') op.description = 'AI 全局开关和超时配置，实际模型由场景绑定的智能体决定'
      if (name === 'intake-analysis')
        op.description =
          '保存前按当前草稿同步解析新增需求字段。不创建需求，不写入历史或分析结果，仅返回可回填字段 fields 和业务整理建议 analysis；AI 未启用或未配置模型服务时返回 400'
      const directoryDelete = method === 'delete' && path.endsWith('/admin/{resource}/{id}')
      if (directoryDelete) {
        op.description =
          '管理员删除未被引用的业务板块、标签、需求类型、完成类型、自定义角色或已停用的用户。内置角色、固定字典、启用中的用户不可删除；仍作为需求提报人、负责人或参与人的用户返回 409。删除用户会一并清除其个人筛选、站内信、登录绑定、外部身份与私人报告。'
        op.parameters[0] = {
          name: 'resource',
          in: 'path',
          required: true,
          schema: { ...string, enum: ['domains', 'tags', 'dict', 'roles', 'users'] },
        }
      }
      if (method !== 'get' && !directoryDelete) {
        const key =
          method === 'patch' && path.includes('/reports/')
            ? 'edit-report'
            : method === 'patch' && !['hold', 'follow-up-plan'].includes(name)
              ? 'edit'
              : name === 'requirements'
                ? 'create'
                : name
        if (['create', 'batch', 'external-links', 'follow-ups'].includes(key))
          op.parameters.push({ name: 'Idempotency-Key', in: 'header', schema: string })
        const [properties, required, example] =
          examples[key] ??
          (path.includes('/requirements/') ? [{ version }, ['version'], { version: 1 }] : [{}, [], {}])
        const upload = method === 'post' && ['import', 'attachments'].includes(key)
        op.requestBody = {
          required: true,
          content: upload
            ? {
                'multipart/form-data': {
                  schema: {
                    type: 'object',
                    required: ['file'],
                    properties: { file: { type: 'string', format: 'binary' }, followUpId: string, version },
                  },
                },
              }
            : {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties,
                    required,
                    additionalProperties: !['settings', 'initialize', 'intake-analysis'].includes(name),
                  },
                  example,
                },
              },
        }
      }
      const file = method === 'get' && (name === 'template' || name === 'export' || name === '{fileId}')
      op.responses = {
        [method === 'post' ? '201' : '200']: {
          description: '成功',
          content: file
            ? { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } }
            : {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      code: string,
                      requestId: string,
                      message: string,
                      data: providerModels
                        ? {
                            type: 'object',
                            properties: {
                              items: {
                                type: 'array',
                                items: {
                                  type: 'object',
                                  properties: { modelKey: string, name: string },
                                  required: ['modelKey', 'name'],
                                },
                              },
                            },
                          }
                        : name === 'initialize'
                          ? {
                              type: 'object',
                              properties: {
                                model: string,
                                modelKey: string,
                                provider: string,
                                version: string,
                                items: {
                                  type: 'array',
                                  items: {
                                    type: 'object',
                                    properties: {
                                      scene: { ...string, enum: ['business', 'internal', 'report'] },
                                      name: string,
                                      status: {
                                        ...string,
                                        enum: [
                                          'BOUND',
                                          'DISABLED',
                                          'CONFLICT',
                                          ...(method === 'get' ? ['READY'] : ['CREATED', 'SKIPPED']),
                                        ],
                                      },
                                    },
                                  },
                                },
                              },
                            }
                          : { description: '结果对象、数组或分页对象' },
                    },
                  },
                },
              },
        },
        ...(providerModels ? { 502: { description: '服务商模型列表不可用' } } : {}),
        400: { description: '校验未通过' },
        401: { description: '凭证无效' },
        403: { description: '无操作权限' },
        404: { description: '无权查看或记录不存在' },
        409: { description: directoryDelete ? '该配置仍被引用' : '版本冲突或重复提交' },
      }
    }
  }
}
