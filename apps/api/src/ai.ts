import { initializeAgents, previewInitialization } from './ai/initialize'
import {
  builtInTools,
  catalog,
  saveConfig,
  planFor,
  resolvePlan,
  snapshot,
  readAgent,
  ready,
  roles,
} from './ai/catalog'
import { runScene, type Pending } from './ai/execution'
import { actions, decide } from './ai/actions'
import { syncMcp, fingerprint } from './ai/mcp'
import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Query,
  UseGuards,
  Inject,
  BadRequestException,
  BadGatewayException,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { z } from 'zod'
import {
  db,
  allow,
  need,
  userActor,
  canManageRequirement,
  visible,
  author,
  conflict,
  found,
  human,
  id,
  ids,
  short,
  date,
  json,
  Current,
  Guard,
  includeUser,
  type Actor,
  version,
} from './core'
import { add } from './requirements'
import { AiProviderError, safeError, type AiProviderAdapter, type RunTrace } from './ai/contract'
import { adapters, providerTypeKeys, providerTypes } from './ai/registry'
import { contextFor, draftContext } from './analysis-context'
import { decryptSecret, encryptSecret, secretsReady } from './secrets'
import type { Row } from '../../../packages/shared'

export interface AiPorts {
  transport?: typeof fetch
}
type Work = { id: string; reqId: bigint; actor: Actor }
type RuntimeProvider = {
  rowId: bigint
  type: string
  name: string
  adapter: AiProviderAdapter
  config: any
  secret: string | null
}
type Resolution = { plan?: Row; provider?: RuntimeProvider; reason?: string }
type ProviderRow = {
  id: bigint
  type: string
  name: string
  enabled: boolean
  config: any
  secret: string | null
  createdAt: Date
  updatedAt: Date
}
type AiSettingsData = {
  enabled: boolean
  autoAnalyze: boolean
  timeoutSeconds: number
}
const configMessage = (error: z.ZodError) =>
  error.issues.map((i) => (i.path.join('.') || '配置') + ' ' + i.message).join('，')
const intakeDraft = z
  .object({
    originalContent: z.string().trim().min(1, '请先粘贴需求原文').max(200000),
    title: short.optional(),
    description: z.string().trim().max(12000).optional(),
    goal: z.string().trim().max(12000).optional(),
    domainId: id.optional(),
    type: short.optional(),
    expectedOnlineDate: date.optional(),
    tagIds: ids.optional(),
  })
  .strict()
const summaryOf = (p: RuntimeProvider) => ({
  id: String(p.rowId),
  type: p.type,
  name: p.name,
})
const providerView = (row: ProviderRow) => ({
  id: String(row.id),
  type: row.type,
  name: row.name,
  enabled: row.enabled,
  config: row.config,
  secretConfigured: !!row.secret,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})
export const refreshActor = async (a: Actor) => {
  if (a.agent) {
    const key = await db.token.findUnique({ where: { id: BigInt(a.key.slice(6)) } })
    if (!key?.active || key.expiresAt <= new Date() || !(key.scopes as string[]).includes('create'))
      return null
    return { ...a, global: key.global, domains: key.domains as string[] }
  }
  const u = await db.user.findUnique({ where: { id: BigInt(a.id) }, include: includeUser })
  if (!u?.active) return null
  return userActor(u, a.via)
}

export class AiService {
  private queue: Work[] = []
  private running = 0
  constructor(private ports: AiPorts = {}) {}
  async settings(): Promise<AiSettingsData> {
    const s = await db.aiSettings.findUnique({ where: { id: 1 } })
    return {
      enabled: s?.enabled ?? false,
      autoAnalyze: s?.autoAnalyze ?? true,
      timeoutSeconds: s?.timeoutSeconds ?? 90,
    }
  }
  private toRuntime(row: {
    id: bigint
    type: string
    name: string
    config: any
    secret: string | null
  }): Resolution {
    const adapter = adapters[row.type]
    if (!adapter) return { reason: '不支持的模型服务商类型' }
    const parsed = adapter.configSchema.safeParse(row.config)
    if (!parsed.success) return { reason: '模型服务商配置不正确' }
    let secret: string | null = null
    if (row.secret) {
      try {
        secret = decryptSecret(row.secret)
      } catch {
        return { reason: 'AI 服务密钥无法解密，请重新填写' }
      }
    }
    if (adapter.requiresSecret && !secret) return { reason: '请先配置模型服务商密钥' }
    return {
      provider: {
        rowId: row.id,
        type: adapter.type,
        name: row.name,
        adapter,
        config: parsed.data,
        secret,
      },
    }
  }
  private async active(): Promise<Resolution> {
    const plan = await planFor()
    if (!plan.business) return { reason: '请先绑定并启用业务分析智能体' }
    try {
      return { ...this.toRuntime((await resolvePlan(plan.business)).model.provider), plan }
    } catch (e) {
      return { reason: safeError(e) }
    }
  }
  async status() {
    const s = await this.settings()
    let disabledReason: string | undefined
    let provider: RuntimeProvider | undefined
    if (!s.enabled) disabledReason = 'AI 分析未启用'
    else {
      const active = await this.active()
      provider = active.provider
      if (!provider) disabledReason = active.reason || '请先配置并启用模型服务商'
    }
    return {
      disabledReason,
      autoAnalyze: s.autoAnalyze,
      provider: provider ? summaryOf(provider) : undefined,
    }
  }
  private async providers() {
    const rows = await db.aiProvider.findMany({ orderBy: { id: 'asc' } })
    return rows.map(providerView)
  }
  async getConfig() {
    const s = await this.settings()
    return {
      enabled: s.enabled,
      autoAnalyze: s.autoAnalyze,
      timeoutSeconds: s.timeoutSeconds,
      ...(await catalog()),
      providers: await this.providers(),
      types: providerTypes,
      secretsReady: secretsReady(),
    }
  }
  async providerConfig() {
    return { types: providerTypes, secretsReady: secretsReady(), providers: await this.providers() }
  }
  async configure(body: Row) {
    const shape = z
      .object({
        enabled: z.boolean(),
        autoAnalyze: z.boolean(),
        timeoutSeconds: z.number().int().min(10).max(300),
      })
      .strict()
    const data = shape.parse(body)
    await db.aiSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
    return this.getConfig()
  }
  async saveProvider(body: Row) {
    const target = body.id ? BigInt(id.parse(body.id)) : undefined
    const old = target ? found(await db.aiProvider.findUnique({ where: { id: target } })) : undefined
    const type = old?.type ?? z.enum(providerTypeKeys).parse(body.type)
    if (old && body.updatedAt !== old.updatedAt.toISOString()) conflict()
    if (old && body.type && body.type !== old.type) need(false, '模型服务商类型不可修改')
    const adapter = adapters[type]
    need(!!adapter, '不支持的模型服务商类型')
    const parsed = adapter.configSchema.safeParse(body.config)
    if (!parsed.success) need(false, configMessage(parsed.error))
    const config = parsed.data
    const name = z.string().trim().min(1).max(100).parse(body.name)
    const enabled = z.boolean().parse(body.enabled === undefined ? (old?.enabled ?? false) : body.enabled)
    const same = await db.aiProvider.findUnique({ where: { name } })
    need(!same || same.id === target, '模型服务商名称已存在')
    if (old?.secret && (old.config as Row).baseUrl !== config.baseUrl)
      need(
        body.clearSecret === true || (typeof body.secret === 'string' && body.secret.trim()),
        '服务地址变化，请重新输入或清除密钥',
      )
    let secret = old?.secret ?? null
    if (body.clearSecret === true) secret = null
    if (typeof body.secret === 'string' && body.secret.trim()) {
      try {
        secret = encryptSecret(body.secret.trim())
      } catch (e) {
        need(false, e instanceof Error ? e.message : '密钥无法加密保存')
      }
    }
    if (adapter.requiresSecret && !secret) need(false, '请填写服务密钥')
    const saved = target
      ? await db.aiProvider.update({
          where: { id: target, updatedAt: old!.updatedAt },
          data: { name, enabled, config, secret },
        })
      : await db.aiProvider.create({ data: { type, name, enabled, config, secret } })
    return providerView(saved)
  }
  async create(a: Actor, body: Row | Row[], key: string | undefined, source: string, flag?: unknown) {
    const explicit = z.boolean().optional().parse(flag)
    const settings = await this.settings()
    const requested = source === 'MANUAL' && !a.agent ? settings.autoAnalyze : explicit === true
    let plan: Row | undefined
    let skip: string | undefined
    let provider: RuntimeProvider | undefined
    if (requested) {
      if (!settings.enabled) skip = 'AI 分析未启用'
      else {
        const active = await this.active()
        plan = active.plan
        provider = active.provider
        if (!provider) skip = active.reason || '请先配置并启用模型服务商'
      }
    }
    const jobs: Work[] = []
    const result = await add(a, body, key, source, {
      requested,
      plan,
      skip,
      providerId: provider ? String(provider.rowId) : undefined,
      enqueue: provider && !skip ? (reqId, taskId) => jobs.push({ reqId, id: taskId, actor: a }) : undefined,
    })
    // 事务成功后才调度，幂等命中时不再建任务。
    this.schedule(jobs)
    return result
  }
  async analyze(a: Actor, rid: string, v: unknown) {
    const r = found(await db.requirement.findFirst({ where: { ...visible(a), id: BigInt(id.parse(rid)) } }))
    allow(canManageRequirement(a, r))
    need(r.status !== 'DONE', '已完成需求不能分析')
    if (r.version !== version.parse(v)) conflict()
    const s = await this.settings()
    need(s.enabled, 'AI 分析未启用')
    const active = await this.active()
    if (!active.provider) throw new BadRequestException(active.reason || '请先配置并启用模型服务商')
    const job = await db.aiTask.create({
      data: {
        id: crypto.randomUUID(),
        actor: a.key,
        reqId: r.id,
        activeReqId: r.id,
        sourceVersion: r.version,
        state: 'QUEUED',
        providerId: active.provider.rowId,
        plan: active.plan,
      },
    })
    this.schedule([{ id: job.id, reqId: r.id, actor: a }])
    return { id: job.id, state: job.state }
  }
  async intake(a: Actor, body: Row) {
    human(a)
    const fresh = await refreshActor(a)
    allow(fresh)
    const input = intakeDraft.parse(body ?? {})
    const s = await this.settings()
    need(s.enabled, 'AI 分析未启用')
    const active = await this.active()
    if (!active.provider || !active.plan)
      throw new BadRequestException(active.reason || '请先配置并启用模型服务商')
    const plan = active.plan.business
    const { business, domains, types, tags } = await draftContext(input)
    const timeoutSeconds = s.timeoutSeconds
    try {
      const agent = await resolvePlan(plan)
      const { output } = await runScene({
        a: fresh!,
        agent,
        plan,
        scene: 'business',
        r: { domainId: null },
        context: { business },
        verify: async () => {
          const user = await refreshActor(a)
          if (!user) conflict()
          need((await this.settings()).enabled, 'AI 分析未启用')
          await resolvePlan(plan)
        },
        transport: this.ports.transport,
        timeoutSeconds,
        trace: { key: crypto.randomUUID() },
        save: async () => {},
      })
      const fields: Row = {}
      if (output.suggestedTitle) fields.title = output.suggestedTitle
      if (output.businessDomain) {
        const d = domains.find(
          (x) => x.name === output.businessDomain || String(x.id) === output.businessDomain,
        )
        if (d) fields.domainId = String(d.id)
      }
      if (output.requirementType) {
        const t = types.find((x) => x.name === output.requirementType || x.code === output.requirementType)
        if (t) fields.type = t.code
      }
      if (output.tags?.length) {
        const wanted = new Set(output.tags.map((x: string) => x.trim().toLowerCase()))
        const matched = tags.filter((t) => wanted.has(t.name.trim().toLowerCase())).map((t) => String(t.id))
        if (matched.length) fields.tagIds = [...new Set(matched)]
      }
      fields.description = output.summary
      if (output.goals.length) fields.goal = output.goals.join('\n')
      return { fields, analysis: output }
    } catch (e) {
      throw new BadRequestException(safeError(e))
    }
  }
  async onModuleInit() {
    await builtInTools()
    await db.aiAction.updateMany({
      where: { state: 'EXECUTING' },
      data: { state: 'UNKNOWN', outcome: '服务已重启，请核对外部系统' },
    })
    await db.aiRun.updateMany({ where: { state: 'RUNNING' }, data: { state: 'FAILED', error: '服务已重启' } })
    await db.aiToolCall.updateMany({ where: { state: 'RUNNING' }, data: { state: 'FAILED' } })
    // 单实例重启不重放未知结果的请求，也不持久化登录票据。
    await db.aiTask.updateMany({
      where: { activeReqId: { not: null } },
      data: { activeReqId: null, state: 'FAILED', error: '服务重启，请核对后重新分析' },
    })
  }
  async summarize(a: Actor, plan: Row, input: Row, verify: () => Promise<void>) {
    const agent = await resolvePlan(plan)
    const { output } = await runScene({
      a,
      agent,
      plan,
      scene: 'report',
      context: { business: JSON.stringify(json(input)) },
      verify,
      r: { domainId: null },
      transport: this.ports.transport,
      timeoutSeconds: (await this.settings()).timeoutSeconds,
      trace: { key: crypto.randomUUID() },
      save: async () => {},
    })
    return output
  }
  async preview(a: Actor, agentId: string, b: Row) {
    allow(a.admin)
    const scene = z.enum(roles).parse(b.scene)
    const agent = await readAgent(BigInt(id.parse(agentId)))
    const plan = snapshot(agent, scene, 0)
    const current = { title: '采购付款报表', originalContent: '希望按公司汇总每月付款，便于财务核对。' }
    const context = {
      business:
        scene === 'report'
          ? JSON.stringify({ records: [{ reqNo: 'DEMO', title: current.title, events: ['已完成口径核对'] }] })
          : JSON.stringify({ current, dictionary: { types: ['数据报表'], domains: ['财务'], tags: [] } }),
      internal: JSON.stringify({ current, similar: [], followUps: [] }),
      similar: [],
    }
    const r = { reqNo: 'DEMO', priority: 'P2', domainId: b.domainId ? BigInt(id.parse(b.domainId)) : null }
    try {
      ready(agent, scene)
      const { output, previews } = await runScene({
        a,
        scene,
        agent,
        r,
        context,
        plan,
        verify: async () => {
          if (fingerprint(snapshot(await readAgent(agent.id), scene, 0)) !== fingerprint(plan)) conflict()
        },
        transport: this.ports.transport,
        trace: { key: crypto.randomUUID() },
        save: async () => {},
        timeoutSeconds: (await this.settings()).timeoutSeconds,
      })
      return { output, previews }
    } catch (e) {
      throw new BadRequestException(safeError(e))
    }
  }
  async providerModels(pid: string) {
    const row = found(await db.aiProvider.findUnique({ where: { id: BigInt(id.parse(pid)) } }))
    need(row.enabled, '请先启用模型服务商')
    const { provider, reason } = this.toRuntime(row)
    if (!provider) throw new BadRequestException(reason)
    try {
      const items = await provider.adapter.listModels({
        config: provider.config,
        secret: provider.secret,
        transport: this.ports.transport,
      })
      return { items }
    } catch (e) {
      throw new BadGatewayException(e instanceof AiProviderError ? e.message : '无法读取服务商模型列表')
    }
  }
  async checkModel(mid: string) {
    const m = found(
      await db.aiModel.findUnique({ where: { id: BigInt(id.parse(mid)) }, include: { provider: true } }),
    )
    const p = this.toRuntime(m.provider).provider
    if (!p) throw new BadRequestException('服务商配置不可用')
    try {
      return {
        message: await p.adapter.test({
          config: p.config,
          modelKey: m.modelKey,
          secret: p.secret,
          timeoutSeconds: 10,
          transport: this.ports.transport,
        }),
      }
    } catch (e) {
      throw new BadRequestException(safeError(e))
    }
  }
  private schedule(jobs: Work[]) {
    this.queue.push(...jobs)
    while (this.queue.length && this.running < 3) {
      this.running++
      const job = this.queue.shift()!
      void this.execute(job)
        .catch(() => console.error('分析任务状态保存失败', job.id))
        .finally(() => {
          this.running--
          this.schedule([])
        })
    }
  }
  private async execute(job: Work) {
    const { id, reqId } = job
    const traces: Record<string, RunTrace> = {}
    try {
      const task = await db.aiTask.update({
        where: { id, activeReqId: reqId },
        data: { state: 'RUNNING' },
      })
      const a = await refreshActor(job.actor)
      if (!a) throw new AiProviderError('发起人已失效')
      const r = await db.requirement.findFirst({
        where: { ...visible(a), id: reqId },
        include: {
          tags: { include: { tag: true } },
          followUps: { orderBy: { id: 'desc' }, take: 8 },
        },
      })
      if (!r || r.status === 'DONE' || r.version !== task.sourceVersion)
        throw new AiProviderError('需求已变化，请重新分析')
      const s = await this.settings()
      if (!s.enabled) throw new AiProviderError('分析未启用或原用户授权失效')
      const plans = task.plan as Row
      const provider = (await resolvePlan(plans.business)).model.provider
      const context = await contextFor(a, r)
      const pending: Pending[] = []
      const run = async (scene: 'business' | 'internal') => {
        const plan = plans[scene]
        const agent = await resolvePlan(plan)
        const verify = async () => {
          const user = await refreshActor(a)
          if (
            !user ||
            !(await db.requirement.count({
              where: { ...visible(user), id: reqId, version: task.sourceVersion, status: { not: 'DONE' } },
            })) ||
            (scene === 'internal' && !canManageRequirement(user, r)) ||
            !(await this.settings()).enabled
          )
            throw new AiProviderError('需求版本、配置或授权已变化')
          await resolvePlan(plan)
        }
        const trace = (traces[scene] = { key: crypto.randomUUID() })
        const result = await runScene({
          a,
          agent,
          scene,
          taskId: id,
          r,
          plan,
          context,
          verify,
          trace,
          timeoutSeconds: s.timeoutSeconds,
          transport: this.ports.transport,
          save: async () => {
            await db.aiTask.update({ where: { id, activeReqId: reqId }, data: { runs: json(traces) } })
          },
        })
        pending.push(...result.pending)
        return result.output
      }
      const business = await run('business')
      let internal: Row = {},
        error: string | null = null
      if (context.internal && plans.internal) {
        try {
          internal = await run('internal')
        } catch (e) {
          error = safeError(e)
        }
      }
      const user = await refreshActor(a)
      if (!user || (!error && context.internal && plans.internal && !canManageRequirement(user, r)))
        throw new AiProviderError('发起人已失去授权')
      const state = error ? 'PARTIAL' : 'SUCCESS'
      await db.$transaction(async (tx) => {
        await resolvePlan(plans.business, tx)
        if (!error && plans.internal && context.internal) await resolvePlan(plans.internal, tx)
        if (!(await tx.aiSettings.findUnique({ where: { id: 1 } }))?.enabled)
          throw new AiProviderError('分析已关闭')
        if (pending.length) await tx.aiAction.createMany({ data: pending })
        const updated = await tx.requirement.updateMany({
          where: {
            ...visible(user),
            id: reqId,
            version: task.sourceVersion,
            status: { not: 'DONE' },
            domainId: r.domainId,
          },
          data: { updatedAt: new Date() },
        })
        if (!updated.count) throw new AiProviderError('需求已完成、删除或变更板块')
        await tx.agentResult.create({
          data: {
            reqId,
            actor: 'ai:' + String(provider.id),
            actorName: provider.name,
            sourceDomain: r.domainId,
            sourceVersion: r.version,
            analysisId: id,
            business: json(business),
            payload: json({
              schemaVersion: '1.0',
              analysisId: id,
              sourceVersion: r.version,
              ...business,
              ...internal,
            }),
          },
        })
        await tx.history.create({
          data: { reqId, ...author(a), action: 'AI 需求分析', changes: { sourceVersion: r.version } },
        })
        await tx.aiTask.update({
          where: { id, activeReqId: reqId },
          data: { activeReqId: null, state, error },
        })
      })
    } catch (e) {
      await db.aiTask.updateMany({
        where: { id, activeReqId: reqId },
        data: { state: 'FAILED', error: safeError(e), activeReqId: null },
      })
    }
  }
}

@ApiTags('智能体')
@ApiBearerAuth()
@UseGuards(Guard)
@Controller()
export class AiController {
  constructor(@Inject(AiService) private ai: AiService) {}
  @Get('ai/settings') get(@Current() a: Actor) {
    allow(a.admin)
    return this.ai.getConfig()
  }
  @Post('ai/settings') async save(@Current() a: Actor, @Body() b: Row) {
    allow(a.admin)
    const result = await this.ai.configure(b)
    await this.audit(a, '全局设置', '1')
    return result
  }
  @Get('ai/providers') providers(@Current() a: Actor) {
    allow(a.admin)
    return this.ai.providerConfig()
  }
  @Get('ai/providers/:id/models')
  providerModels(@Current() a: Actor, @Param('id') pid: string) {
    allow(a.admin)
    return this.ai.providerModels(pid)
  }
  @Post('ai/providers') async saveProvider(@Current() a: Actor, @Body() b: Row) {
    allow(a.admin)
    const result = await this.ai.saveProvider(b)
    await this.audit(a, '模型服务', result.id)
    return result
  }
  @Get('ai/models/:id/initialize')
  previewInitialization(@Current() a: Actor, @Param('id') mid: string) {
    return previewInitialization(a, mid)
  }
  @Post('ai/models/:id/initialize')
  initialize(@Current() a: Actor, @Param('id') mid: string, @Body() b: Row) {
    return initializeAgents(a, mid, b)
  }

  private audit(a: Actor, action: string, target: string) {
    return db.aiAudit.create({ data: { actor: a.key, action, target } })
  }
  @Get('ai/catalog') async catalog(@Current() a: Actor) {
    allow(a.admin)
    return catalog()
  }
  @Get('ai/runs') async runs(@Current() a: Actor, @Query() q: Row) {
    allow(a.admin)
    const page = z.coerce
        .number()
        .int()
        .positive()
        .parse(q.page ?? 1),
      pageSize = 20
    const where = {
      scene: z.enum(roles).optional().parse(q.scene),
      state: z.enum(['SUCCESS', 'FAILED', 'RUNNING']).optional().parse(q.state),
      agentId: q.agentId ? BigInt(id.parse(q.agentId)) : undefined,
      task: q.reqNo
        ? { requirement: { reqNo: { contains: z.string().max(100).parse(q.reqNo) } } }
        : undefined,
      createdAt: {
        gte: q.from ? new Date(z.string().datetime().parse(q.from)) : undefined,
        lte: q.to ? new Date(z.string().datetime().parse(q.to)) : undefined,
      },
    }
    const [total, items] = await Promise.all([
      db.aiRun.count({ where }),
      db.aiRun.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          task: { select: { requirement: { select: { reqNo: true } } } },
          calls: {
            orderBy: { id: 'asc' },
            include: { action: { select: { state: true, decidedBy: true, decidedAt: true, outcome: true } } },
          },
        },
      }),
    ])
    return { items, total, page, pageSize }
  }
  @Get('ai/audit') async auditList(@Current() a: Actor) {
    allow(a.admin)
    return db.aiAudit.findMany({ orderBy: { id: 'desc' }, take: 100 })
  }
  @Post('ai/models/:id/check') checkModel(@Current() a: Actor, @Param('id') mid: string) {
    allow(a.admin)
    return this.ai.checkModel(mid)
  }
  @Post('ai/agents/:id/test') preview(@Current() a: Actor, @Param('id') mid: string, @Body() b: Row) {
    return this.ai.preview(a, mid, b)
  }
  @Post('ai/mcp-servers/:id/check') checkServer(@Current() a: Actor, @Param('id') mid: string) {
    return this.sync(a, mid, 'check')
  }
  @Post('ai/mcp-servers/:id/sync') syncServer(@Current() a: Actor, @Param('id') mid: string) {
    return this.sync(a, mid, 'sync')
  }
  private async sync(a: Actor, mid: string, op: string) {
    allow(a.admin)
    z.enum(['check', 'sync']).parse(op)
    const result = await syncMcp(
      found(await db.aiMcpServer.findUnique({ where: { id: BigInt(id.parse(mid)) } })),
      a,
      op === 'sync',
    )
    await this.audit(a, op === 'sync' ? '同步工具' : '测试 MCP', mid)
    return result
  }
  @Get('requirements/:id/ai-actions') actions(@Current() a: Actor, @Param('id') rid: string) {
    return actions(a, rid)
  }
  @Post('requirements/:id/ai-actions/:aid/confirm') confirm(
    @Current() a: Actor,
    @Param('id') rid: string,
    @Param('aid') aid: string,
    @Body() b: Row,
  ) {
    return decide(a, rid, aid, b, true)
  }
  @Post('requirements/:id/ai-actions/:aid/reject') reject(
    @Current() a: Actor,
    @Param('id') rid: string,
    @Param('aid') aid: string,
    @Body() b: Row,
  ) {
    return decide(a, rid, aid, b, false)
  }
  @Get('ai/agents') async agents(@Current() a: Actor) {
    allow(a.admin)
    return (await catalog()).agents
  }
  @Post('ai/agents') saveAgents(@Current() a: Actor, @Body() b: Row) {
    return saveConfig(a, 'agents', b)
  }
  @Get('ai/models') async models(@Current() a: Actor) {
    allow(a.admin)
    return (await catalog()).models
  }
  @Post('ai/models') saveModels(@Current() a: Actor, @Body() b: Row) {
    return saveConfig(a, 'models', b)
  }
  @Get('ai/tools') async tools(@Current() a: Actor) {
    allow(a.admin)
    return (await catalog()).tools
  }
  @Post('ai/tools') saveTools(@Current() a: Actor, @Body() b: Row) {
    return saveConfig(a, 'tools', b)
  }
  @Get('ai/mcp-servers') async mcpservers(@Current() a: Actor) {
    allow(a.admin)
    return (await catalog()).servers
  }
  @Post('ai/mcp-servers') saveMcpservers(@Current() a: Actor, @Body() b: Row) {
    return saveConfig(a, 'mcp-servers', b)
  }
  @Get('ai/scenes') async scenes(@Current() a: Actor) {
    allow(a.admin)
    return (await catalog()).scenes
  }
  @Post('ai/scenes') saveScenes(@Current() a: Actor, @Body() b: Row) {
    return saveConfig(a, 'scenes', b)
  }
}
