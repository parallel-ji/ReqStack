import { day } from '../packages/shared'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { beforeAll, afterAll, describe, it, expect } from 'vitest'
import request from 'supertest'
import { Workbook } from 'exceljs'
import { z } from 'zod'
import { application } from '../apps/api/src/app'
import { AiService } from '../apps/api/src/ai'
import { db } from '../apps/api/src/core'
import { businessOutput, internalOutput, similarRequirements, validateOutput } from '../apps/api/src/analysis-context'
import type { Row } from '../packages/shared'
if (!process.env.SECRETS_KEY || process.env.SECRETS_KEY === 'replace_me')
  process.env.SECRETS_KEY = Buffer.alloc(32, 7).toString('base64')
const secret = 'test-only-secret'
const json = (data: unknown, status = 200) => Response.json(data, { status })
const business = {
  summary: '按公司统计应付金额',
  goals: ['核对未付款余额'],
  questions: ['如何定义已付款？'],
  suggestedTitle: '应付金额报表',
}
const privateText = '仅内部可见的方案-' + crypto.randomUUID()
const invalidExtraValue = '模型附加字段值-' + crypto.randomUUID()
const internal = {
  risk: { level: 'HIGH', description: privateText },
  evaluation: privateText,
  estimatedWorkload: 7.5,
  workloadBasis: privateText,
}
type ModelCall = {
  url: string
  body: any
  auth: string
  internal: boolean
  context: Row
}
function mock() {
  const calls: ModelCall[] = []
  const probes: ModelCall[] = []
  const holds: Array<{
    match: (internal: boolean) => boolean
    wait: Promise<void>
    entered: () => void
  }> = []
  let fail = false
  let misclassify = false
  let invalidExtra = false
  let businessOverride: Row | null = null
  const fetcher: typeof fetch = async (url, init) => {
    const target = new URL(String(url)),
      path = target.pathname
    if (
      path === '/api/v1/models' &&
      init?.method === 'GET' &&
      new Headers(init.headers).get('authorization') === 'Bearer ' + secret
    )
      return json({ output: { models: [{ name: '财务助手', model: 'qwen-plus', other: secret }], total: 1 } })
    if (path.endsWith('/chat/completions') && init?.method === 'POST') {
      const headers = new Headers(init?.headers)
      const body = JSON.parse(String(init?.body ?? '{}'))
      const auth = headers.get('authorization') || ''
      if (body.max_tokens === 1) {
        probes.push({
          url: String(url),
          body,
          auth,
          internal: false,
          context: {},
        })
        return json({ choices: [{ message: { content: 'pong' } }] })
      }
      const internalCall = String(body.messages?.[0]?.content ?? '').includes('内部需求评估')
      const context = JSON.parse(String(body.messages?.[1]?.content ?? '{}'))
      calls.push({ url: String(url), body, auth, internal: internalCall, context })
      const held = holds.findIndex((h) => h.match(internalCall))
      if (held >= 0) {
        const [h] = holds.splice(held, 1)
        h.entered()
        await h.wait
      }
      if (body.tools?.length && !body.messages.some((m: Row) => m.role === 'tool')) {
        const selected = body.tools.filter((x: Row) => !x.function.name.endsWith('similar'))
        return json({
          choices: [
            {
              message: {
                content: null,
                tool_calls: selected.map((t: Row, i: number) => ({
                  id: 'call_' + i,
                  type: 'function',
                  function: {
                    name: t.function.name,
                    arguments: JSON.stringify(
                      t.function.parameters.properties?.priority ? { priority: 'P1' } : {},
                    ),
                  },
                })),
              },
            },
          ],
        })
      }
      if (internalCall && fail) return json({ choices: [{ message: { content: '非结构化结果' } }] })
      return json({
        id: 'resp-' + calls.length,
        choices: [
          {
            message: {
              content: JSON.stringify(
                context.records
                  ? {
                      items: context.records.map((event: Row) => ({
                        section: misclassify ? '交付成果' : '工作进展',
                        ref: fail ? 'REQ-NOT-PROVIDED' : event.reqNo,
                        text: '本周完成数据核对',
                      })),
                    }
                  : internalCall
                    ? invalidExtra
                      ? {
                          ...internal,
                          risk: { ...internal.risk, mitigation: invalidExtraValue },
                          similar: [{ reqNo: 'REQ-1', reason: '可复用', title: invalidExtraValue }],
                        }
                      : internal
                    : businessOverride ?? business,
              ),
            },
          },
        ],
        usage: { total_tokens: 10 },
      })
    }
    return json({}, 404)
  }
  return {
    fetcher,
    calls,
    probes,
    setMisclassification: (value: boolean) => {
      misclassify = value
    },
    setFailure: (value = true) => {
      fail = value
    },
    setInvalidExtra: (value = true) => {
      invalidExtra = value
    },
    setBusiness: (value: Row | null) => {
      businessOverride = value
    },
    hold: (match: (internal: boolean) => boolean) => {
      let entered!: () => void
      let release!: () => void
      const waiting = new Promise<void>((resolve) => (entered = resolve))
      const wait = new Promise<void>((resolve) => (release = resolve))
      holds.push({ match, wait, entered })
      return { entered: waiting, release }
    },
  }
}

it('中文相似度筛选与估算依据', () => {
  const matches = similarRequirements({ title: '供应商付款报表' }, [
    { title: '供应商付款明细', reqNo: 'A' },
    { title: '资产调拨', reqNo: 'B' },
  ])
  expect(matches.map((x) => x.reqNo)).toEqual(['A'])
  expect(internalOutput.safeParse({ evaluation: '资料不足', estimatedWorkload: 5 }).success).toBe(false)
})
it('输出校验返回字段级说明且不回显模型值', () => {
  const message = (body: unknown, schema: z.ZodType = internalOutput) => {
    try {
      validateOutput(schema, body)
    } catch (e) {
      return (e as Error).message
    }
    throw new Error('校验未失败')
  }
  const extra = message({
    evaluation: '可评估',
    risk: { level: 'HIGH', description: '风险说明', mitigation: privateText },
    similar: [{ reqNo: 'REQ-1', reason: '可复用', title: privateText }],
  })
  expect(extra).toContain('模型输出字段不符合约定：')
  expect(extra).toContain('出现未约定字段：risk.mitigation、similar[0].title')
  expect(extra).not.toContain(privateText)
  const nullable = message({ evaluation: '可评估', risk: null })
  expect(nullable).toContain('risk 不能为 null')
  const basis = message({ evaluation: '可评估', estimatedWorkload: 3 })
  expect(basis).toContain('estimatedWorkload 缺少估算依据')
  const sources = message({ evaluation: '可评估', sources: [{ url: privateText }] })
  expect(sources).toContain('sources[0] 必须是字符串')
  expect(sources).not.toContain(privateText)
  const businessExtra = message(
    { summary: '摘要', goals: [], questions: [], extra: privateText },
    businessOutput,
  )
  expect(businessExtra).toContain('出现未约定字段：extra')
  expect(businessExtra).not.toContain(privateText)
})
describe.skipIf(process.env.REQSTACK_TEST !== '1')('独立库与模拟模型服务', () => {
  const fake = mock(),
    username = 'test' + crypto.randomUUID(),
    pw = crypto.randomUUID(),
    providerIds: string[] = []
  let app: Awaited<ReturnType<typeof application>>,
    admin: string,
    user: string,
    domainId: string,
    other: string,
    submitterId: string,
    bailianId = ''
  const get = (p: string, t = admin) =>
    request(app.getHttpServer())
      .get('/api/v1/' + p)
      .set('Authorization', 'Bearer ' + t)
  const post = (p: string, b: Row, t = admin) =>
    request(app.getHttpServer())
      .post('/api/v1/' + p)
      .set('Authorization', 'Bearer ' + t)
      .send(b)
  const createModel = async (providerId: string, modelKey: string, enabled = true) =>
    (
      await post('ai/models', { name: modelKey, modelKey, providerId, enabled, supportsTools: false }).expect(
        201,
      )
    ).body.data.id as string
  const login = async (username: string, password: string) =>
    (await post('auth/login', { username, password }, '').expect(201)).body.data.token
  const finished = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const r = (await get('requirements/' + id).expect(200)).body.data
      if (!['RUNNING', 'QUEUED'].includes(r.aiState)) return r
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw new Error('等待后台任务超时')
  }
  const autoAnalyze = (value: boolean) =>
    post('ai/settings', { enabled: true, autoAnalyze: value, timeoutSeconds: 30 }).expect(201)
  beforeAll(async () => {
    app = await application({ transport: fake.fetcher })
    admin = await login('admin', process.env.ADMIN_PASSWORD!)
    const meta = (await get('meta')).body.data
    domainId = meta.domains[0].id
    other = meta.domains[1].id
    await post('admin/users', {
      username,
      password: pw,
      name: '业务用户',
      roles: ['SUBMITTER'],
      domains: [],
    }).expect(201)
    user = await login(username, pw)
    submitterId = (await get('meta', user)).body.data.me.id
  })
  afterAll(async () => {
    await db.aiSettings.deleteMany()
    if (providerIds.length) await db.aiProvider.deleteMany({ where: { id: { in: providerIds.map(BigInt) } } })
    await app.close()
    await db.$disconnect()
  })
  it('配置校验、服务密钥保护与禁用时不创建任务', async () => {
    await get('ai/settings', user).expect(403)
    await post('ai/providers', {
      type: 'UNKNOWN',
      name: '测试未支持平台 ' + crypto.randomUUID(),
      enabled: true,
      config: { baseUrl: 'https://llm.example.com/v1' },
      secret,
    }).expect(400)
    await post('ai/providers', {
      type: 'OPENAI',
      name: '测试非法地址 ' + crypto.randomUUID(),
      enabled: true,
      config: { baseUrl: 'http://llm.example.com/v1' },
    }).expect(400)
    const openai = (
      await post('ai/providers', {
        type: 'OPENAI',
        name: '测试 OpenAI ' + crypto.randomUUID(),
        enabled: true,
        config: {
          baseUrl: 'https://openai.invalid/v1',
        },
      }).expect(201)
    ).body.data
    providerIds.push(openai.id)
    expect(openai.secretConfigured).toBe(false)
    const bailianName = '测试百炼 ' + crypto.randomUUID()
    await post('ai/providers', {
      type: 'BAILIAN',
      name: bailianName,
      enabled: true,
      config: {},
    }).expect(400)
    const bailian = (
      await post('ai/providers', {
        type: 'BAILIAN',
        name: bailianName,
        enabled: true,
        config: {},
        secret,
      }).expect(201)
    ).body.data
    providerIds.push(bailian.id)
    bailianId = bailian.id
    expect(bailian.secretConfigured).toBe(true)
    expect(bailian.config.baseUrl).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1')
    expect(JSON.stringify(bailian)).not.toContain(secret)
    const cfg = (
      await post('ai/settings', {
        enabled: true,
        autoAnalyze: true,
        timeoutSeconds: 30,
      }).expect(201)
    ).body.data
    expect(cfg.providerId).toBeUndefined()
    expect(cfg.models).toEqual([])
    expect(cfg.agents).toEqual([])
    expect(cfg.scenes).toEqual([])
    await post('ai/settings', {
      enabled: true,
      autoAnalyze: true,
      timeoutSeconds: 30,
      providerId: bailian.id,
    }).expect(400)
    await post('ai/providers', { ...openai, config: { ...openai.config, model: 'old' } }).expect(400)
    expect(cfg.providers.some((p: Row) => p.id === bailian.id)).toBe(true)
    expect(cfg.types.map((t: Row) => t.type)).toEqual(['OPENAI', 'BAILIAN'])
    expect(JSON.stringify(cfg)).not.toContain(secret)
    await post('ai/check', {}).expect(404)
    await post('ai/providers/' + openai.id + '/check', {}).expect(404)
    const modelsPath = 'ai/providers/' + bailian.id + '/models'
    await get(modelsPath, user).expect(403)
    const result = (await get(modelsPath).expect(200)).body
    expect(result.data).toEqual({ items: [{ modelKey: 'qwen-plus', name: '财务助手' }] })
    expect(JSON.stringify(result)).not.toContain(secret)
    await get('ai/providers/' + openai.id + '/models').expect(502)
    expect((await get('ai/models')).body.data).toEqual([])
    const qwen = await createModel(bailian.id, 'qwen-plus')
    const model = await createModel(openai.id, 'model-default')
    await post('ai/models/' + qwen + '/check', {}).expect(201)
    await post('ai/models/' + model + '/check', {}).expect(201)
    expect(fake.calls).toHaveLength(0)
    expect(fake.probes).toHaveLength(2)
    expect(fake.probes[0].body).toEqual({
      model: 'qwen-plus',
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 1,
    })
    expect(fake.probes[0].auth).toBe('Bearer ' + secret)
    expect(fake.probes[1].body.model).toBe('model-default')
    expect(fake.probes[1].auth).toBe('')
    await post('ai/settings', {
      enabled: false,
      autoAnalyze: true,
      timeoutSeconds: 30,
    }).expect(201)
    const r = (await post('requirements', { title: '本地无票据', originalContent: '本地无票据' }).expect(201)).body.data
    expect(r.analysisSkipped).toContain('AI 分析未启用')
    await post('requirements/' + r.id + '/analyze', { version: 1 }).expect(400)
    expect(await db.aiTask.count({ where: { reqId: BigInt(r.id) } })).toBe(0)
    const batch = (
      await post('requirements/batch', {
        items: [
          { title: '供应商付款报表', domainId, originalContent: '供应商付款报表' },
          { title: '跨域报表', domainId: other, originalContent: '供应商付款报表 跨域标记' },
        ],
        excel: true,
      }).expect(201)
    ).body.data
    expect(batch.every((x: Row) => !x.analysisSkipped)).toBe(true)
    await post('ai/settings', {
      enabled: true,
      autoAnalyze: true,
      timeoutSeconds: 30,
    }).expect(201)
  })
  it('初始化仅限管理员，校验启停和预览版本，预览及重启不会自动创建', async () => {
    const d = (await get('ai/settings')).body.data
    const model = d.models.find((m: Row) => m.providerId === bailianId)
    const path = 'ai/models/' + model.id + '/initialize'
    await get(path, user).expect(403)
    await post(path, {}, user).expect(403)
    await post(path, {}).expect(400)
    const disabled = await createModel(bailianId, 'disabled', false)
    await get('ai/models/' + disabled + '/initialize').expect(400)
    const preview = (await get(path).expect(200)).body.data
    expect(preview.items.map((i: Row) => i.status)).toEqual(['READY', 'READY', 'READY'])
    expect(JSON.stringify(preview)).not.toContain(secret)
    const body = { version: preview.version, scenes: ['business', 'internal'] }
    await post('ai/models', { ...model, name: '自定义模型' }).expect(201)
    await post(path, body).expect(409)
    const provider = d.providers.find((p: Row) => p.id === bailianId)
    const off = (await post('ai/providers', { ...provider, enabled: false }).expect(201)).body.data
    await get(path).expect(400)
    await get('ai/providers/' + bailianId + '/models').expect(400)
    await post(path, body).expect(400)
    await post('ai/providers', { ...off, enabled: true }).expect(201)
    await app.get(AiService).onModuleInit()
    const saved = (await get('ai/settings')).body.data
    expect(saved.models).toHaveLength(3)
    expect(saved.agents).toEqual([])
    expect(saved.scenes).toEqual([])
  })
  it('并发初始化只创建一次，重复操作和服务商变更保留配置及开关', async () => {
    const settings = { enabled: false, autoAnalyze: false, timeoutSeconds: 30 }
    const d = (await post('ai/settings', settings)).body.data
    const model = d.models.find((m: Row) => m.modelKey === 'qwen-plus')
    const path = 'ai/models/' + model.id + '/initialize'
    const { version } = (await get(path)).body.data
    const confirm = () => post(path, { version, scenes: ['business', 'internal'] }).expect(201)
    const results = await Promise.all([confirm(), confirm()])
    expect(results.flatMap((r) => r.body.data.items).filter((i) => i.status === 'CREATED')).toHaveLength(2)
    expect((await confirm()).body.data.items.map((i: Row) => i.status)).toEqual(['BOUND', 'BOUND', 'SKIPPED'])
    const before = (await get('ai/settings')).body.data
    expect(before).toMatchObject(settings)
    expect(before.agents).toHaveLength(2)
    for (const a of before.agents) expect(a).toMatchObject({ modelId: model.id, toolIds: [] })
    expect(before.scenes).toHaveLength(2)
    const provider = d.providers.find((p: Row) => p.id === bailianId)
    await post('ai/providers', { ...provider, name: '改名' + provider.name }).expect(201)
    await app.get(AiService).onModuleInit()
    const after = (await post('ai/settings', { enabled: true, autoAnalyze: true, timeoutSeconds: 30 })).body
      .data
    for (const field of ['scenes', 'agents', 'models']) expect(after[field]).toEqual(before[field])
    expect(fake.calls).toHaveLength(0)
  })
  it('只补齐缺失绑定，不接管同名智能体或重新启用已停用的绑定', async () => {
    const d = (await get('ai/catalog')).body.data
    const internal = d.scenes.find((b: Row) => b.scene === 'internal')
    const agent = d.agents.find((a: Row) => a.name === '需求分析助手')
    const path = 'ai/models/' + agent.modelId + '/initialize'
    await post('ai/scenes', { ...internal, enabled: false }).expect(201)
    await db.aiScene.delete({ where: { scene: 'business' } })
    const preview = (await get(path)).body.data
    const body = { version: preview.version, scenes: ['business', 'internal'] }
    expect((await post(path, body).expect(201)).body.data.items.map((i: Row) => i.status)).toEqual([
      'CONFLICT',
      'DISABLED',
      'SKIPPED',
    ])
    await post('ai/agents', { ...agent, name: '手工配置', instruction: '保留内容' }).expect(201)
    expect((await post(path, body).expect(201)).body.data.items.map((i: Row) => i.status)).toEqual([
      'CREATED',
      'DISABLED',
      'SKIPPED',
    ])
    const next = (await get('ai/catalog')).body.data
    expect(next.agents.find((a: Row) => a.id === agent.id).instruction).toBe('保留内容')
    const disabled = next.scenes.find((b: Row) => b.scene === 'internal')
    expect(disabled).toMatchObject({ enabled: false, agentId: internal.agentId })
    await post('ai/scenes', { ...disabled, enabled: true }).expect(201)
  })
  it('用另一模型补建内部场景时保留业务场景', async () => {
    const d = (await get('ai/catalog')).body.data
    const business = d.scenes.find((s: Row) => s.scene === 'business')
    const internal = d.scenes.find((s: Row) => s.scene === 'internal')
    const original = d.agents.find((a: Row) => a.id === internal.agentId)
    const otherModel = d.models.find((m: Row) => m.modelKey === 'model-default')
    await db.aiAgent.delete({ where: { id: BigInt(original.id) } })
    const path = 'ai/models/' + otherModel.id + '/initialize'
    const { items, version } = (await get(path)).body.data
    expect(items.map((item: Row) => item.status)).toEqual(['BOUND', 'READY', 'READY'])
    const confirmed = (await post(path, { version, scenes: ['internal'] }).expect(201)).body.data
    expect(confirmed.items.map((item: Row) => item.status)).toEqual(['BOUND', 'CREATED', 'SKIPPED'])
    const saved = (await get('ai/catalog')).body.data
    expect(saved.scenes.find((s: Row) => s.scene === 'business')).toEqual(business)
    const agent = saved.agents.find((a: Row) => a.name === original.name)
    expect(agent).toMatchObject({ modelId: otherModel.id, toolIds: [] })
    await post('ai/agents', { ...agent, modelId: original.modelId }).expect(201)
  })
  it('重复创建只执行一次，业务与内部材料隔离，采纳和发布分离', async () => {
    const k = crypto.randomUUID(),
      data = { title: '供应商付款报表', originalContent: '供应商付款报表 ' + k, domainId, submitterId }
    const row = (await post('requirements', data).set('Idempotency-Key', k).expect(201)).body.data
    expect(row.aiState).toBe('QUEUED')
    await post('requirements', data).set('Idempotency-Key', k).expect(201)
    const path = 'requirements/' + row.id
    await post(path + '/analyze', { version: 1 }).expect(409)
    const r = await finished(row.id)
    expect(r.aiState).toBe('SUCCESS')
    expect(fake.calls).toHaveLength(2)
    expect(fake.calls[0].internal).toBe(false)
    expect(fake.calls[0].context.similar).toBeUndefined()
    expect(fake.calls[1].internal).toBe(true)
    expect(fake.calls[1].context.similar.length).toBeGreaterThan(0)
    expect(JSON.stringify(fake.calls.map((c) => c.context))).not.toContain('跨域标记')
    expect(r.version).toBe(1)
    expect(r.lastFollowUpAt).toBe(row.lastFollowUpAt)
    expect(r.results[0].actor).toBe('ai:' + bailianId)
    const adopt = path + '/agent-results/' + r.results[0].id + '/adopt'
    const fields = ['risk', 'riskDesc', 'workload', 'evaluationSummary', 'goal']
    await post(adopt, { version: 1, fields }, user).expect(403)
    await post(adopt, { version: 1, fields }).expect(201)
    expect((await get(path)).body.data.evaluationSummary).toBe(privateText)
    await post(path + '/feedback', { version: 2, content: '越权' }, user).expect(403)
    await post(path + '/feedback', { version: 2, content: '已受理' }).expect(201)
    const publicRow = (await get(path, user)).body.data
    expect(publicRow.businessFeedback).toBe('已受理')
    expect(publicRow.results[0].business).toEqual(business)
    expect(publicRow.results[0].payload).toBeUndefined()
    expect(publicRow.workload).toBeUndefined()
    for (const p of [
      path,
      path + '/context',
      path + '/history',
      path + '/agent-results',
      'dashboard',
      'requirements?q=' + k,
    ]) {
      const res = await get(p, user).expect(200)
      expect(res.text).not.toContain(privateText)
    }
    expect((await get('requirements?risk=HIGH&q=' + k, user)).body.data.total).toBe(0)
    const res = await get('requirements/export?q=' + k, user)
      .buffer(true)
      .parse((res, done) => {
        const buf: Buffer[] = []
        res.on('data', (chunk) => buf.push(chunk))
        res.on('end', () => done(null, Buffer.concat(buf)))
      })
      .expect(200)
    const book = new Workbook()
    await book.xlsx.load(res.body)
    const values = JSON.stringify(book.worksheets[0].getSheetValues())
    expect(values).not.toContain(privateText)
    expect(values).toContain('已受理')
    await post(path + '/analyze', { version: 3 }, user).expect(403)
    await post(path + '/analyze', { version: 3 }).expect(201)
    expect((await finished(r.id)).results.length).toBe(2)
  })
  it('周期工作总结校验来源、保存修改、版本冲突、失权阻止读取及导出', async () => {
    const settings = (await get('ai/settings')).body.data
    const path = 'ai/models/' + settings.agents[0].modelId + '/initialize'
    const { version } = (await get(path)).body.data
    await post(path, { version, scenes: ['report'] }).expect(201)
    const r = (
      await post('requirements', {
        title: '本周报告专用来源',
        originalContent: '本周报告专用来源',
        domainId,
        collaboratorIds: [submitterId],
        autoAnalyze: false,
      }).expect(201)
    ).body.data
    await post(
      'requirements/' + r.id + '/follow-ups',
      { version: r.version, content: '完成核对' },
      user,
    ).expect(201)
    const generate = async () => {
      const data = (
        await post('reports', { period: 'week', from: day(), to: day(), domainId }, user).expect(201)
      ).body.data
      for (let i = 0; i < 100; i++) {
        const report = (await get('reports/' + data.id, user).expect(200)).body.data
        if (['READY', 'FAILED'].includes(report.state)) return report
        await new Promise((done) => setTimeout(done, 100))
      }
      throw new Error('报告生成超时')
    }
    fake.setFailure()
    const failed = await generate()
    expect(failed.error).toContain('引用')
    fake.setFailure(false)
    fake.setMisclassification(true)
    try {
      expect((await generate()).error).toContain('实际交付')
    } finally {
      fake.setMisclassification(false)
    }
    const draft = await generate()
    expect(draft.state).toBe('READY')
    expect(draft.body).toContain(r.reqNo)
    expect(draft.body).not.toContain(privateText)
    const report = 'reports/' + draft.id
    await get(report, admin).expect(404)
    const edit = () =>
      request(app.getHttpServer())
        .patch('/api/v1/' + report)
        .set('Authorization', 'Bearer ' + user)
        .send({ version: 1, body: '人工修订' })
    await edit().expect(200)
    await edit().expect(409)
    expect((await get(report, user)).body.data.revisions[0].body).toEqual(draft.body)
    await get(report + '/export', user).expect(200)
    await db.participant.deleteMany({ where: { reqId: BigInt(r.id), kind: 'collaborator' } })
    await get(report, user).expect(403)
    await get(report + '/export', user).expect(403)
  })
  it('自助提报仅有业务会话，Excel 按需分析，API 密钥支持自动分析', async () => {
    let start = fake.calls.length
    const r = (await post('requirements', { title: '普通提报', originalContent: '普通提报', domainId }, user).expect(201)).body
      .data
    expect((await finished(r.id)).aiState).toBe('SUCCESS')
    expect(fake.calls.length).toBe(start + 1)
    expect(fake.calls[start].internal).toBe(false)
    const token = (
      await post('admin/tokens', {
        name: username,
        domains: [domainId],
        scopes: ['create', 'read'],
        expiresAt: new Date(Date.now() + 60000),
      })
    ).body.data.token
    start = fake.calls.length
    const api = (
      await post('requirements', { title: '外部提报', originalContent: '外部', domainId, autoAnalyze: true }, token).expect(201)
    ).body.data
    expect(api.analysisSkipped).toBeFalsy()
    expect((await finished(api.id)).aiState).toBe('SUCCESS')
    expect(fake.calls.length).toBe(start + 1)
    expect(fake.calls[start].internal).toBe(false)
    fake.setFailure()
    const batch = (
      await post('requirements/batch', {
        excel: true,
        autoAnalyze: true,
        items: [{ title: '批量导入', originalContent: '批量导入', domainId }],
      }).expect(201)
    ).body.data
    const partial = await finished(batch[0].id)
    expect(partial.aiState).toBe('PARTIAL')
    expect(partial.aiError).toContain('JSON')
    expect(partial.results[0].business).toEqual(business)
    expect(partial.results[0].payload.evaluation).toBeUndefined()
  })
  it('可切换为 OpenAI 兼容平台并保持输出校验与隔离', async () => {
    fake.setFailure(false)
    const name = '测试切换 OpenAI ' + crypto.randomUUID()
    const created = (
      await post('ai/providers', {
        type: 'OPENAI',
        name,
        enabled: true,
        config: {
          baseUrl: 'https://openai.invalid/v1',
        },
        secret: 'openai-test-key',
      }).expect(201)
    ).body.data
    providerIds.push(created.id)
    expect(JSON.stringify(created)).not.toContain('openai-test-key')
    const modelIds: Record<string, string> = {
      business: await createModel(created.id, 'model-business'),
      internal: await createModel(created.id, 'model-internal'),
      report: await createModel(created.id, 'model-report'),
    }
    const data = (await get('ai/catalog')).body.data
    for (const binding of data.scenes) {
      const agent = data.agents.find((a: Row) => a.id === binding.agentId)
      await post('ai/agents', { ...agent, modelId: modelIds[binding.scene] }).expect(201)
    }
    await post('ai/models/' + modelIds.business + '/check', {}).expect(201)
    expect(fake.probes.at(-1)?.body.model).toBe('model-business')
    expect(fake.probes.at(-1)?.auth).toBe('Bearer openai-test-key')
    const start = fake.calls.length
    const key = crypto.randomUUID()
    const row = (await post('requirements', { title: '兼容平台分析', originalContent: '兼容平台分析 ' + key, domainId }).expect(201))
      .body.data
    expect(row.analysisSkipped).toBeFalsy()
    const done = await finished(row.id)
    expect(done.aiState).toBe('SUCCESS')
    expect(fake.calls.length).toBe(start + 2)
    const calls = fake.calls.slice(start)
    expect(calls[0].body.model).toBe('model-business')
    expect(calls[1].body.model).toBe('model-internal')
    expect(calls[0].body.messages[0].content).toContain('业务需求分析师')
    expect(calls[1].body.messages[0].content).toContain('内部需求评估')
    expect(calls.every((c) => c.auth === 'Bearer openai-test-key')).toBe(true)
    expect(JSON.stringify(calls[1].context)).not.toContain('跨域标记')
    expect(done.results[0].actor).toBe('ai:' + created.id)
    expect(done.results[0].business).toEqual(business)
  })
  it('Pi 工具读写、试运行、权限复核、拒绝和并发确认', async () => {
    const data = (await get('ai/catalog')).body.data
    const model = data.models.find((m: Row) => m.providerId === providerIds.at(-1))
    const tools = data.tools.filter((t: Row) =>
      ['builtin_dictionary', 'builtin_prioritize', 'builtin_similar'].includes(t.toolKey),
    )
    await post('ai/models', { ...model, supportsTools: true }).expect(201)
    await post('ai/models', { ...model, supportsTools: true }).expect(409)
    const body = {
      name: '工具测试' + crypto.randomUUID(),
      modelId: model.id,
      maxTurns: 3,
      maxCalls: 5,
      toolIds: tools.map((t: Row) => t.id),
      enabled: true,
    }
    await post('ai/agents', body, user).expect(403)
    const agentId = (await post('ai/agents', body).expect(201)).body.data.id
    const binding = data.scenes.find((x: Row) => x.scene === 'business')
    await post('ai/scenes', { ...binding, agentId }).expect(201)
    const configured = (await get('ai/settings')).body.data
    const provider = configured.providers.find((p: Row) => p.id === model.providerId)
    await post('ai/providers', { ...provider, name: '新名称' + provider.name }).expect(201)
    await app.get(AiService).onModuleInit()
    const preserved = (await get('ai/settings')).body.data
    expect(preserved.agents).toEqual(configured.agents)
    expect(preserved.scenes).toEqual(configured.scenes)
    const preview = await post('ai/agents/' + agentId + '/test', { scene: 'business' }).expect(201)
    expect(preview.body.data.previews[0].value).toBe('P1')
    expect(fake.calls.at(-1)?.body.model).toBe(model.modelKey)
    expect(fake.calls.at(-1)?.body.tools.map((t: Row) => t.function.name)).not.toContain('builtin_similar')
    const row = (await post('requirements', { title: '优先处理建议', domainId, originalContent: '优先处理建议' }, user).expect(201))
      .body.data
    expect((await finished(row.id)).priority).toBe('P2')
    const path = 'requirements/' + row.id + '/ai-actions'
    const actions = async () => (await get(path, user).expect(200)).body.data
    const [action] = await actions()
    const decision = { version: 1, digest: action.digest }
    const url = path + '/' + action.id
    await post(url + '/confirm', { ...decision, value: 'P0' }, user).expect(400)
    await post(url + '/confirm', { ...decision, digest: 'x' }, user).expect(409)
    const apiToken = (
      await post('admin/tokens', {
        name: crypto.randomUUID(),
        domains: [domainId],
        scopes: ['read'],
        expiresAt: new Date(Date.now() + 60000),
      })
    ).body.data.token
    await post(url + '/confirm', decision, apiToken).expect(403)
    await post(url + '/reject', decision, user).expect(201)
    await post(url + '/confirm', decision).expect(409)
    await post('requirements/' + row.id + '/analyze', { version: 1 }).expect(201)
    expect((await finished(row.id)).priority).toBe('P2')
    const [next] = await actions()
    const results = await Promise.all(
      [admin, user].map((token) =>
        post(path + '/' + next.id + '/confirm', { version: 1, digest: next.digest }, token),
      ),
    )
    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    expect((await finished(row.id)).priority).toBe('P1')
    expect((await get('ai/runs?agentId=' + agentId)).body.data.items[0].calls.length).toBe(2)
    await get('ai/runs', user).expect(403)
    await post('requirements/' + row.id + '/analyze', { version: 2 }).expect(201)
    await finished(row.id)
    const [expired] = await actions()
    await db.aiAction.update({ where: { id: BigInt(expired.id) }, data: { expiresAt: new Date(0) } })
    await post(path + '/' + expired.id + '/confirm', { version: 2, digest: expired.digest }).expect(409)
    expect((await actions())[0].state).toBe('STALE')
  })
  it('分析进度仅授权管理者可读且每次请求重新校验权限', async () => {
    await autoAnalyze(false)
    try {
    const invisible = (
      await post('requirements', { title: '不可见进度', domainId, originalContent: '不可见进度', autoAnalyze: false }, admin).expect(201)
    ).body.data
    expect((await get('requirements/' + invisible.id + '/ai-progress').expect(200)).body.data).toEqual({
      aiState: 'IDLE',
      task: null,
    })
    await get('requirements/' + invisible.id + '/ai-progress', user).expect(404)
    const shared = (
      await post(
        'requirements',
        { title: '非管理者进度', domainId, originalContent: '非管理者进度', autoAnalyze: false, collaboratorIds: [submitterId] },
        admin,
      ).expect(201)
    ).body.data
    await get('requirements/' + shared.id + '/ai-progress', user).expect(403)
    const ownerUsername = 'owner' + crypto.randomUUID()
    const ownerPw = crypto.randomUUID()
    await post('admin/users', {
      username: ownerUsername,
      password: ownerPw,
      name: '板块负责人',
      roles: ['OWNER'],
      domains: [domainId],
    }).expect(201)
    const owner = await login(ownerUsername, ownerPw)
    const own = (
      await post('requirements', { title: '负责人进度', domainId, originalContent: '负责人进度', autoAnalyze: false }, owner).expect(201)
    ).body.data
    expect((await get('requirements/' + own.id + '/ai-progress', owner).expect(200)).body.data).toEqual({
      aiState: 'IDLE',
      task: null,
    })
    const ownerId = (await get('meta', owner)).body.data.me.id
    try {
      await db.domainUser.deleteMany({ where: { userId: BigInt(ownerId) } })
      await get('requirements/' + own.id + '/ai-progress', owner).expect(403)
      await get('requirements/' + own.id + '/ai-progress', admin).expect(200)
    } finally {
      await db.domainUser.deleteMany({ where: { userId: BigInt(ownerId) } })
      await db.domainUser.create({
        data: { userId: BigInt(ownerId), domainId: BigInt(domainId) },
      })
    }
    } finally {
      await autoAnalyze(true)
    }
  })
  it('执行过程返回运行中场景、工具顺序与脱敏数据，结束及缺失耗时正确展示', async () => {
    await autoAnalyze(false)
    fake.setFailure(false)
    try {
    const row = (
      await post('requirements', { title: '进度时间线', domainId, originalContent: '进度时间线', autoAnalyze: false }, admin).expect(201)
    ).body.data
    const businessGate = fake.hold((internal) => !internal)
    const internalGate = fake.hold((internal) => internal)
    try {
      await post('requirements/' + row.id + '/analyze', { version: 1 }).expect(201)
      await businessGate.entered
      const running = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(running.aiState).toBe('RUNNING')
      expect(Object.keys(running).sort()).toEqual(['aiState', 'task'])
      expect(Object.keys(running.task).sort()).toEqual([
        'createdAt',
        'current',
        'durationMs',
        'elapsedMs',
        'error',
        'id',
        'runs',
        'sourceVersion',
        'state',
      ])
      expect(running.task).toMatchObject({
        state: 'RUNNING',
        sourceVersion: 1,
        current: true,
        durationMs: null,
        error: null,
      })
      expect(typeof running.task.elapsedMs).toBe('number')
      expect(running.task.runs).toHaveLength(1)
      expect(running.task.runs[0]).toMatchObject({
        scene: 'business',
        state: 'RUNNING',
        durationMs: null,
        error: null,
        calls: [],
      })
      expect(running.task.runs[0].elapsedMs).toEqual(expect.any(Number))
      expect(running.task.runs[0].agentName).toBeTruthy()
      expect(running.task.runs[0].modelName).toBeTruthy()
      const raw = JSON.stringify(running)
      expect(raw).not.toContain(secret)
      expect(raw).not.toContain('openai-test-key')
      expect(raw).not.toContain('业务需求分析师')
      expect(raw).not.toContain('内部需求评估人员')
      expect(raw).not.toContain('按公司统计应付金额')
      expect(raw).not.toContain(privateText)
      expect(raw).not.toContain('callKey')
      expect(raw).not.toContain('snapshot')
      businessGate.release()
      await internalGate.entered
      const between = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(between.task.state).toBe('RUNNING')
      expect(between.task.runs.map((x: Row) => [x.scene, x.state])).toEqual([
        ['business', 'SUCCESS'],
        ['internal', 'RUNNING'],
      ])
      const businessRun = between.task.runs[0],
        internalRun = between.task.runs[1]
      expect(Object.keys(businessRun).sort()).toEqual([
        'agentName',
        'calls',
        'durationMs',
        'elapsedMs',
        'error',
        'modelName',
        'scene',
        'startedAt',
        'state',
      ])
      expect(businessRun).toMatchObject({ scene: 'business', state: 'SUCCESS', elapsedMs: null, error: null })
      expect(typeof businessRun.durationMs).toBe('number')
      expect(businessRun.agentName).toBeTruthy()
      expect(businessRun.modelName).toBeTruthy()
      expect(businessRun.calls.map((x: Row) => [x.name, x.effect, x.state])).toEqual([
        ['dictionary', 'READ', 'SUCCESS'],
        ['prioritize', 'WRITE', 'PROPOSED'],
      ])
      expect(Object.keys(businessRun.calls[0]).sort()).toEqual([
        'durationMs',
        'effect',
        'elapsedMs',
        'id',
        'name',
        'startedAt',
        'state',
      ])
      expect(businessRun.calls[0].durationMs).toEqual(expect.any(Number))
      expect(businessRun.calls[0].elapsedMs).toBeNull()
      expect(businessRun.calls[1].state).toBe('PROPOSED')
      expect(internalRun).toMatchObject({
        scene: 'internal',
        state: 'RUNNING',
        durationMs: null,
        error: null,
        calls: [],
      })
      expect(internalRun.elapsedMs).toEqual(expect.any(Number))
      const rawBetween = JSON.stringify(between)
      expect(rawBetween).not.toContain('openai-test-key')
      expect(rawBetween).not.toContain('P1')
      expect(rawBetween).not.toContain('priority')
      expect(rawBetween).not.toContain('callKey')
      internalGate.release()
      const done = await finished(row.id)
      expect(done.aiState).toBe('SUCCESS')
      const terminal = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(terminal.aiState).toBe('SUCCESS')
      expect(terminal.task).toMatchObject({
        state: 'SUCCESS',
        current: true,
        elapsedMs: null,
        error: null,
      })
      expect(typeof terminal.task.durationMs).toBe('number')
      expect(terminal.task.runs.map((x: Row) => [x.scene, x.state])).toEqual([
        ['business', 'SUCCESS'],
        ['internal', 'SUCCESS'],
      ])
      expect(terminal.task.runs.every((x: Row) => x.elapsedMs == null)).toBe(true)
      expect(
        terminal.task.runs.every(
          (x: Row) => typeof x.durationMs === 'number' && x.durationMs >= 0,
        ),
      ).toBe(true)
      const stale = await request(app.getHttpServer())
        .patch('/api/v1/requirements/' + row.id)
        .set('Authorization', 'Bearer ' + admin)
        .send({ version: 1, title: '进度时间线已更新' })
        .expect(200)
      expect(stale.body.data.aiState).toBe('STALE')
      const staleProgress = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(staleProgress.aiState).toBe('STALE')
      expect(staleProgress.task.state).toBe('SUCCESS')
      const task = await db.aiTask.findFirstOrThrow({
        where: { reqId: BigInt(row.id) },
        orderBy: { createdAt: 'desc' },
        include: { executions: { include: { calls: true } } },
      })
      const run = task.executions.find((x) => x.scene === 'business')!
      await db.aiRun.update({ where: { id: run.id }, data: { durationMs: null } })
      await db.aiToolCall.update({ where: { id: run.calls[0].id }, data: { durationMs: null } })
      const missing = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      const missingRun = missing.task.runs.find((x: Row) => x.scene === 'business')
      expect(missingRun.durationMs).toBeNull()
      expect(missingRun.elapsedMs).toBeNull()
      expect(missingRun.calls[0].durationMs).toBeNull()
      expect(missingRun.calls[0].elapsedMs).toBeNull()
      expect(missing.task.durationMs).toBeNull()
      expect(JSON.stringify(missing)).not.toContain('NaN')
    } finally {
      businessGate.release()
      internalGate.release()
    }
    } finally {
      await autoAnalyze(true)
    }
  })
  it('排队状态、并发释放及重启中断任务返回终态且无残留运行中', async () => {
    await autoAnalyze(false)
    try {
    const rows = []
    for (let i = 0; i < 4; i++)
      rows.push(
        (
          await post(
            'requirements',
            { title: '排队进度 ' + i, domainId, originalContent: '排队进度 ' + i, autoAnalyze: false },
            admin,
          ).expect(201)
        ).body.data,
      )
    const holds = [fake.hold((internal) => !internal), fake.hold((internal) => !internal), fake.hold((internal) => !internal)]
    try {
      await Promise.all(
        rows.slice(0, 3).map((r) =>
          post('requirements/' + r.id + '/analyze', { version: 1 }).expect(201),
        ),
      )
      await Promise.all(holds.map((h) => h.entered))
      await post('requirements/' + rows[3].id + '/analyze', { version: 1 }).expect(201)
      const queued = (
        await get('requirements/' + rows[3].id + '/ai-progress').expect(200)
      ).body.data
      expect(queued.aiState).toBe('QUEUED')
      expect(queued.task).toMatchObject({
        state: 'QUEUED',
        sourceVersion: 1,
        current: true,
        durationMs: null,
        error: null,
        runs: [],
      })
      expect(queued.task.elapsedMs).toEqual(expect.any(Number))
      expect(queued.task.elapsedMs).toBeGreaterThanOrEqual(0)
      const running = (
        await get('requirements/' + rows[0].id + '/ai-progress').expect(200)
      ).body.data
      expect(running.aiState).toBe('RUNNING')
      expect(running.task.state).toBe('RUNNING')
      expect(running.task.runs).toHaveLength(1)
      expect(running.task.runs[0]).toMatchObject({
        scene: 'business',
        state: 'RUNNING',
        durationMs: null,
        error: null,
        calls: [],
      })
      expect(running.task.runs[0].elapsedMs).toEqual(expect.any(Number))
      holds.forEach((h) => h.release())
      const done = await Promise.all(rows.map((r) => finished(r.id)))
      expect(done.every((r) => r.aiState === 'SUCCESS')).toBe(true)
      for (const r of rows) {
        const progress = (
          await get('requirements/' + r.id + '/ai-progress').expect(200)
        ).body.data
        expect(progress.task.state).toBe('SUCCESS')
      }
    } finally {
      holds.forEach((h) => h.release())
    }
    const row = (
      await post('requirements', { title: '重启中断', domainId, originalContent: '重启中断', autoAnalyze: false }, admin).expect(201)
    ).body.data
    const taskId = crypto.randomUUID()
    await db.aiTask.create({
      data: {
        id: taskId,
        reqId: BigInt(row.id),
        activeReqId: BigInt(row.id),
        actor: 'user:1',
        sourceVersion: 1,
        state: 'RUNNING',
        plan: {},
      },
    })
    const run = await db.aiRun.create({
      data: {
        taskId,
        scene: 'business',
        actor: 'user:1',
        agentId: BigInt(1),
        modelId: BigInt(1),
        snapshot: { agent: '旧智能体', model: '旧模型', instruction: '不应泄露' },
        state: 'RUNNING',
      },
    })
    await db.aiToolCall.create({
      data: {
        runId: run.id,
        toolId: BigInt(1),
        callKey: crypto.randomUUID(),
        name: 'slow_tool',
        effect: 'READ',
        state: 'RUNNING',
      },
    })
    await app.get(AiService).onModuleInit()
    const restarted = (
      await get('requirements/' + row.id + '/ai-progress').expect(200)
    ).body.data
    expect(restarted.aiState).toBe('FAILED')
    expect(restarted.task).toMatchObject({
      state: 'FAILED',
      current: true,
      error: '服务重启，请核对后重新分析',
      durationMs: null,
      elapsedMs: null,
    })
    expect(restarted.task.runs[0]).toMatchObject({
      scene: 'business',
      state: 'FAILED',
      error: '服务已重启',
      durationMs: null,
      elapsedMs: null,
    })
    expect(restarted.task.runs[0].calls[0]).toMatchObject({
      name: 'slow_tool',
      state: 'FAILED',
      durationMs: null,
      elapsedMs: null,
    })
    expect(JSON.stringify(restarted)).not.toContain('不应泄露')
    } finally {
      await autoAnalyze(true)
    }
  })
  it('部分完成返回任务与内部失败原因，业务结果可读且无内部运行时仍可用', async () => {
    await autoAnalyze(false)
    fake.setFailure(true)
    try {
      const row = (
        await post(
          'requirements',
          { title: '部分完成进度', domainId, originalContent: '部分完成进度', autoAnalyze: false, collaboratorIds: [submitterId] },
          admin,
        ).expect(201)
      ).body.data
      await post('requirements/' + row.id + '/analyze', { version: 1 }).expect(201)
      const done = await finished(row.id)
      expect(done.aiState).toBe('PARTIAL')
      expect(done.aiError).toContain('JSON')
      expect(done.results[0].business).toEqual(business)
      const progress = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(progress.aiState).toBe('PARTIAL')
      expect(progress.task.state).toBe('PARTIAL')
      expect(progress.task.current).toBe(true)
      expect(progress.task.error).toContain('JSON')
      expect(progress.task.runs.map((x: Row) => [x.scene, x.state])).toEqual([
        ['business', 'SUCCESS'],
        ['internal', 'FAILED'],
      ])
      expect(progress.task.runs[1].error).toContain('JSON')
      const detail = (await get('requirements/' + row.id, user).expect(200)).body.data
      expect(detail.aiState).toBe('SUCCESS')
      expect(detail.results[0].business).toEqual(business)
      await get('requirements/' + row.id + '/ai-progress', user).expect(403)
      const task = await db.aiTask.findFirstOrThrow({
        where: { reqId: BigInt(row.id) },
        orderBy: { createdAt: 'desc' },
      })
      await db.aiRun.deleteMany({ where: { taskId: task.id, scene: 'internal' } })
      const missingInternal = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(missingInternal.aiState).toBe('PARTIAL')
      expect(missingInternal.task.state).toBe('PARTIAL')
      expect(missingInternal.task.error).toContain('JSON')
      expect(missingInternal.task.runs.map((x: Row) => x.scene)).toEqual(['business'])
    } finally {
      fake.setFailure(false)
      await autoAnalyze(true)
    }
  })
  it('内部评估输出含额外字段时返回字段级错误且保留业务结果', async () => {
    await autoAnalyze(false)
    fake.setInvalidExtra(true)
    try {
      const row = (
        await post(
          'requirements',
          { title: '内部评估结构校验', domainId, originalContent: '内部评估结构校验', autoAnalyze: false },
          admin,
        ).expect(201)
      ).body.data
      await post('requirements/' + row.id + '/analyze', { version: 1 }).expect(201)
      const done = await finished(row.id)
      expect(done.aiState).toBe('PARTIAL')
      expect(done.aiError).toContain('模型输出字段不符合约定：')
      expect(done.aiError).toContain('出现未约定字段：risk.mitigation、similar[0].title')
      expect(done.aiError).not.toContain(invalidExtraValue)
      expect(done.results[0].business).toEqual(business)
      const progress = (
        await get('requirements/' + row.id + '/ai-progress').expect(200)
      ).body.data
      expect(progress.task.state).toBe('PARTIAL')
      expect(progress.task.error).toBe(done.aiError)
      expect(progress.task.runs[1].error).toBe(done.aiError)
    } finally {
      fake.setInvalidExtra(false)
      await autoAnalyze(true)
    }
  })
  it('远程 MCP 分页发现、写工具授权、参数绑定及定义变化撤权', async () => {
    let changed = false,
      disconnect = false
    const received: Row[] = []
    const server = createServer(async (req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405).end()
        return
      }
      if (req.headers.authorization !== 'Bearer ' + secret) {
        res.writeHead(403).end()
        return
      }
      let raw = ''
      for await (const chunk of req) raw += chunk
      const msg = JSON.parse(raw)
      if (msg.id === undefined) {
        res.writeHead(202).end()
        return
      }
      let result: Row = {}
      if (msg.method === 'initialize')
        result = {
          protocolVersion: msg.params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'req-test', version: '1' },
        }
      if (msg.method === 'tools/list')
        result = msg.params?.cursor
          ? {
              tools: [
                {
                  name: 'save',
                  description: changed ? '已变化' : '同步优先级',
                  inputSchema: {
                    type: 'object',
                    properties: { reqNo: { type: 'string' }, priority: { type: 'string' } },
                    required: ['reqNo', 'priority'],
                  },
                },
              ],
            }
          : { tools: [{ name: 'read', inputSchema: { type: 'object', properties: {} } }], nextCursor: '2' }
      if (msg.method === 'tools/call') {
        received.push({ ...msg.params, key: req.headers['idempotency-key'] })
        if (disconnect) {
          res.destroy()
          return
        }
        result = { content: [{ type: 'text', text: '成功' }] }
      }
      res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const endpoint = 'http://127.0.0.1:' + (server.address() as { port: number }).port + '/mcp'
    const before = process.env.MCP_ALLOWED_ENDPOINTS
    process.env.MCP_ALLOWED_ENDPOINTS = endpoint
    try {
      const config = { name: crypto.randomUUID(), endpoint, authType: 'BEARER', enabled: true, secret }
      await post('ai/mcp-servers', { ...config, endpoint: endpoint + '-other' }).expect(400)
      const serverId = (await post('ai/mcp-servers', config).expect(201)).body.data.id
      const sync = 'ai/mcp-servers/' + serverId + '/sync'
      expect((await post(sync, {}).expect(201)).body.data.count).toBe(2)
      const data = (await get('ai/catalog')).body.data
      expect(JSON.stringify(data)).not.toContain(secret)
      const tool = data.tools.find((t: Row) => t.serverId === serverId && t.name === 'save')
      expect(tool.enabled).toBe(false)
      const review = {
        ...tool,
        effect: 'WRITE',
        permission: 'priority',
        scenes: ['business'],
        domains: [domainId],
        enabled: true,
        reviewed: true,
      }
      await post('ai/tools', review).expect(201)
      const binding = data.scenes.find((x: Row) => x.scene === 'business')
      const agent = data.agents.find((x: Row) => x.id === binding.agentId)
      await post('ai/agents', { ...agent, toolIds: [tool.id] }).expect(201)
      const row = (await post('requirements', { title: '同步优先级', domainId, originalContent: '同步优先级' }, user)).body.data
      expect((await finished(row.id)).aiState).toBe('SUCCESS')
      const path = 'requirements/' + row.id + '/ai-actions'
      const [action] = (await get(path)).body.data
      expect(received).toHaveLength(0)
      await post(path + '/' + action.id + '/confirm', { version: 1, digest: action.digest }).expect(201)
      expect(received).toEqual([
        { name: 'save', arguments: { reqNo: row.reqNo, priority: 'P1' }, key: action.trace },
      ])
      const externalAction = async () => {
        const r = (await post('requirements', { title: '再次同步', domainId, originalContent: '再次同步' }, user)).body.data
        expect((await finished(r.id)).aiState).toBe('SUCCESS')
        const p = 'requirements/' + r.id + '/ai-actions'
        const [act] = (await get(p)).body.data
        return () => post(p + '/' + act.id + '/confirm', { version: 1, digest: act.digest })
      }
      const interrupted = await externalAction()
      disconnect = true
      expect((await interrupted().expect(201)).body.data.state).toBe('UNKNOWN')
      await interrupted().expect(409)
      expect(received).toHaveLength(2)
      disconnect = false
      const stale = await externalAction()
      changed = true
      await post(sync, {}).expect(201)
      await stale().expect(409)
      expect(received).toHaveLength(2)
      expect((await db.aiTool.findUniqueOrThrow({ where: { id: BigInt(tool.id) } })).enabled).toBe(false)
    } finally {
      server.close()
      if (before === undefined) delete process.env.MCP_ALLOWED_ENDPOINTS
      else process.env.MCP_ALLOWED_ENDPOINTS = before
    }
  })
  it('保存前按草稿解析表单字段，不创建需求且仅返回可回填建议', async () => {
    const catalog = (await get('ai/catalog')).body.data
    const binding = catalog.scenes.find((x: Row) => x.scene === 'business')
    const businessAgent = catalog.agents.find((x: Row) => x.id === binding?.agentId)
    if (businessAgent?.toolIds?.length)
      await post('ai/agents', { ...businessAgent, toolIds: [] }).expect(201)
    const key = crypto.randomUUID().slice(0, 8)
    const domain = (await post('admin/domains', { name: '草稿板块' + key }).expect(201)).body.data
    const type = (await post('admin/dict', { kind: 'type', name: '草稿类型' + key }).expect(201)).body.data
    const tag = (await post('admin/tags', { name: '草稿标签' + key }).expect(201)).body.data
    fake.setBusiness({
      summary: '财务希望月底按公司查看各供应商未付款金额。',
      goals: ['按公司核对供应商未付款余额', '区分审批中与已支付款项'],
      questions: ['以哪种单据作为统计依据？'],
      suggestedTitle: '按公司汇总供应商未付款金额',
      businessDomain: domain.name,
      requirementType: type.name,
      tags: [tag.name, '未登记标签' + key],
    })
    const before = {
      requirements: await db.requirement.count(),
      history: await db.history.count(),
      results: await db.agentResult.count(),
      runs: await db.aiRun.count(),
      tasks: await db.aiTask.count(),
    }
    const res = (
      await post(
        'requirements/intake-analysis',
        {
          originalContent: '希望按公司汇总每月付款，便于财务核对。',
          domainId: domain.id,
          tagIds: [tag.id],
        },
        user,
      ).expect(201)
    ).body.data
    expect(res.fields).toEqual({
      title: '按公司汇总供应商未付款金额',
      domainId: domain.id,
      type: type.code,
      tagIds: [tag.id],
      description: '财务希望月底按公司查看各供应商未付款金额。',
      goal: '按公司核对供应商未付款余额\n区分审批中与已支付款项',
    })
    expect(res.analysis.questions).toEqual(['以哪种单据作为统计依据？'])
    const call = fake.calls[fake.calls.length - 1]
    expect(call.internal).toBe(false)
    expect(call.context.current).toMatchObject({
      originalContent: '希望按公司汇总每月付款，便于财务核对。',
      domain: domain.name,
      tags: [tag.name],
    })
    expect(call.context.dictionary).toMatchObject({
      domains: expect.arrayContaining([domain.name]),
      types: expect.arrayContaining([type.name]),
      tags: expect.arrayContaining([tag.name]),
    })
    expect(await db.requirement.count()).toBe(before.requirements)
    expect(await db.history.count()).toBe(before.history)
    expect(await db.agentResult.count()).toBe(before.results)
    expect(await db.aiTask.count()).toBe(before.tasks)
    expect(await db.aiRun.count()).toBe(before.runs + 1)

    fake.setBusiness({
      summary: '仅保留摘要',
      goals: [],
      questions: [],
      suggestedTitle: '无匹配标题',
      businessDomain: '不存在的板块' + key,
      requirementType: '不存在的类型' + key,
      tags: ['不存在的标签' + key],
    })
    const unmatched = (
      await post('requirements/intake-analysis', { originalContent: '未匹配字典的草稿' }, user).expect(201)
    ).body.data
    expect(unmatched.fields).toEqual({ title: '无匹配标题', description: '仅保留摘要' })

    await post('requirements/intake-analysis', { originalContent: '   ' }).expect(400)
    await post('requirements/intake-analysis', {}, user).expect(400)
    const token = (
      await post('admin/tokens', {
        name: '草稿解析密钥' + key,
        domains: [domainId],
        scopes: ['create'],
        expiresAt: new Date(Date.now() + 60000),
      }).expect(201)
    ).body.data.token
    const denied = await post('requirements/intake-analysis', { originalContent: '密钥调用' }, token).expect(403)
    expect(denied.body.message).toContain('没有操作权限')

    await post('ai/settings', { enabled: false, autoAnalyze: true, timeoutSeconds: 30 }).expect(201)
    const disabled = await post(
      'requirements/intake-analysis',
      { originalContent: 'AI 未启用时解析' },
      user,
    ).expect(400)
    expect(disabled.body.message).toContain('AI 分析未启用')
    await autoAnalyze(true)
    for (const path of [
      'admin/domains/' + domain.id,
      'admin/dict/' + type.id,
      'admin/tags/' + tag.id,
    ])
      await request(app.getHttpServer())
        .delete('/api/v1/' + path)
        .set('Authorization', 'Bearer ' + admin)
        .expect(200)
    fake.setBusiness(null)
  })
})
