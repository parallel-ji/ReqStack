import { z } from 'zod'
import type { AiTool } from '@prisma/client'
import { db, allow, need, found, id, ids, json, short, Actor, Tx } from '../core'
import { checkDomainScope } from '../directory'
import { credentials, fingerprint } from './mcp'
import { AiProviderError, type ChatRole } from './contract'
import type { Row } from '../../../../packages/shared'

export const roles = ['business', 'internal', 'report'] as const
const fields = ['description', 'priority', 'nextFollowUpAt'] as const
export const field = z.enum(fields)
const builtins = [
  ['dictionary', '查询业务板块、需求类型和标签字典', 'READ'],
  ['current', '读取当前需求的业务内容', 'READ'],
  ['similar', '检索当前板块有权访问的相似需求', 'READ'],
  ['describe', '建议更新需求整理描述', 'description'],
  ['prioritize', '建议调整优先级', 'priority'],
  ['follow_up', '建议设置下次跟进日期', 'nextFollowUpAt'],
]
export async function builtInTools() {
  for (const [name, description, permission] of builtins) {
    const write = permission !== 'READ'
    const inputSchema = {
      type: 'object',
      additionalProperties: false,
      properties: write
        ? {
            [permission]: {
              type: 'string',
              ...(permission === 'priority' ? { enum: ['P0', 'P1', 'P2', 'P3'] } : {}),
              description: permission === 'nextFollowUpAt' ? 'YYYY-MM-DD' : description,
            },
          }
        : {},
      required: write ? [permission] : [],
    }
    const toolKey = 'builtin_' + name
    await db.aiTool.upsert({
      where: { toolKey },
      update: {},
      create: {
        toolKey,
        name,
        description,
        inputSchema,
        schemaHash: fingerprint(inputSchema),
        effect: write ? 'WRITE' : 'READ',
        permission,
        scenes: ['similar', 'follow_up'].includes(name) ? ['internal'] : ['business', 'internal'],
        domains: [],
        enabled: true,
      },
    })
  }
}
export const agentInclude = {
  model: { include: { provider: true } },
  tools: { include: { tool: { include: { server: true } } }, orderBy: { toolId: 'asc' as const } },
}
export const readAgent = (agentId: bigint, tx: Tx = db) =>
  tx.aiAgent.findUniqueOrThrow({ where: { id: agentId }, include: agentInclude })
export type AgentConfig = Awaited<ReturnType<typeof readAgent>>
export function snapshot(agent: AgentConfig, scene: ChatRole, revision: number) {
  const { model: m } = agent
  const tools = agent.tools.map(({ tool: t }) => ({
    id: String(t.id),
    name: t.name,
    revision: t.revision,
    schema: t.schemaHash,
    serverRevision: t.server?.revision,
  }))
  return json({
    scene,
    revision,
    instructionHash: fingerprint(agent.instruction),
    agentId: agent.id,
    agent: agent.name,
    agentRevision: agent.revision,
    modelId: m.id,
    model: m.modelKey,
    modelRevision: m.revision,
    providerId: m.providerId,
    provider: m.provider.name,
    providerUpdated: m.provider.updatedAt,
    maxCalls: agent.maxCalls,
    maxTurns: agent.maxTurns,
    tools,
  })
}
export async function planFor(tx: Tx = db) {
  const rows = await tx.aiScene.findMany({
    where: { enabled: true, scene: { in: ['business', 'internal'] } },
    include: { agent: { include: agentInclude } },
  })
  return Object.fromEntries(rows.map((r) => [r.scene, snapshot(r.agent, r.scene as ChatRole, r.revision)]))
}
export function ready(agent: AgentConfig, scene: ChatRole) {
  if (!agent.enabled || !agent.model.enabled || !agent.model.provider.enabled)
    throw new AiProviderError('智能体、模型或服务商已停用')
  if (agent.tools.length && !agent.model.supportsTools) throw new AiProviderError('模型未启用工具能力')
  if (
    agent.tools.some(
      ({ tool: t }) =>
        !t.available || !t.enabled || ((t.scenes as string[]).includes(scene) && t.server?.enabled === false),
    )
  )
    throw new AiProviderError('智能体引用的工具不可用，请核对授权')
}
export async function resolvePlan(plan: Row, tx: Tx = db) {
  const row = await tx.aiScene.findUnique({
    where: { scene: plan.scene },
    include: { agent: { include: agentInclude } },
  })
  if (!row?.enabled || fingerprint(snapshot(row.agent, plan.scene, row.revision)) !== fingerprint(plan))
    throw new AiProviderError('场景配置已变化，请重新分析')
  ready(row.agent, plan.scene)
  return row.agent
}
export function allowedTool(t: AiTool, scene: ChatRole, domain: bigint | null) {
  if (scene === 'report') return false
  if (!t.enabled || !t.available || !(t.scenes as string[]).includes(scene)) return false
  if (!t.serverId) return t.name !== 'similar' || !!domain
  return !!domain && (t.domains as string[]).includes(String(domain))
}
export async function catalog() {
  const [models, servers, tools, agents, scenes] = await Promise.all([
    db.aiModel.findMany(),
    db.aiMcpServer.findMany(),
    db.aiTool.findMany({ orderBy: { id: 'asc' } }),
    db.aiAgent.findMany({ include: { tools: true }, orderBy: { id: 'asc' } }),
    db.aiScene.findMany(),
  ])
  return {
    models,
    servers: servers.map(({ secret, ...r }) => ({ ...r, secretConfigured: !!secret })),
    tools,
    agents: agents.map(({ tools, ...r }) => ({ ...r, toolIds: tools.map((t) => t.toolId) })),
    scenes,
  }
}
const version = z.number().int().positive()
const enabled = z.boolean()
export async function saveConfig(a: Actor, kind: string, b: Row) {
  allow(a.admin)
  const target = b.id ? BigInt(id.parse(b.id)) : undefined
  const where = { id: target, revision: target ? version.parse(b.revision) : undefined }
  const bump = { increment: 1 }
  return db.$transaction(async (tx) => {
    const audit = async (target: unknown) => {
      await tx.aiAudit.create({ data: { actor: a.key, action: '保存 ' + kind, target: String(target) } })
      return { id: String(target) }
    }
    switch (kind) {
      case 'models': {
        const data = {
          name: short.parse(b.name),
          providerId: BigInt(id.parse(b.providerId)),
          modelKey: short.max(100).parse(b.modelKey),
          enabled: enabled.parse(b.enabled),
          supportsTools: enabled.parse(b.supportsTools),
        }
        const row = target
          ? await tx.aiModel.update({ where: { ...where, id: target }, data: { ...data, revision: bump } })
          : await tx.aiModel.create({ data })
        return audit(row.id)
      }
      case 'mcp-servers': {
        const old = target ? found(await tx.aiMcpServer.findUnique({ where: { id: target } })) : undefined
        const data = { ...credentials(b, old), enabled: enabled.parse(b.enabled), name: short.parse(b.name) }
        const row = target
          ? await tx.aiMcpServer.update({
              where: { ...where, id: target },
              data: { ...data, revision: bump },
            })
          : await tx.aiMcpServer.create({ data })
        if (old && (old.endpoint !== data.endpoint || old.secret !== data.secret))
          await tx.aiTool.updateMany({
            where: { serverId: target },
            data: { enabled: false, available: false, revision: bump },
          })
        return audit(row.id)
      }
      case 'tools': {
        const toolId = BigInt(id.parse(b.id))
        const t = found(await tx.aiTool.findUnique({ where: { id: toolId } }))
        const active = enabled.parse(b.enabled)
        need(!active || t.available, '请重新同步工具')
        const scenes = z
          .array(z.enum(['business', 'internal']))
          .min(1)
          .parse(b.scenes)
        const domains = ids.parse(b.domains ?? [])
        const effect = t.serverId ? z.enum(['READ', 'WRITE']).parse(b.effect) : t.effect
        const permission = t.serverId
          ? effect === 'READ'
            ? 'READ'
            : field.parse(b.permission)
          : t.permission
        if (t.serverId) {
          need(domains.length, '请限制工具可用板块')
          need(b.reviewed === true, '请确认远程服务已按场景隔离数据并核实读写权限')
          if (effect === 'WRITE') {
            const schema = t.inputSchema as Row
            need(
              schema.properties?.reqNo &&
                schema.properties?.[permission] &&
                Object.keys(schema.properties).length === 2,
              '外部写工具只允许 reqNo 和对应业务字段两个参数',
            )
          }
        }
        need(
          !scenes.includes('business') ||
            (!['similar', 'follow_up'].includes(t.name) && permission !== 'nextFollowUpAt'),
          '此工具仅适用于内部评估',
        )
        await checkDomainScope(tx, domains)
        await tx.aiTool.update({
          where: { ...where, id: toolId },
          data: { enabled: active, effect, permission, scenes, domains, revision: bump },
        })
        return audit(toolId)
      }
      case 'agents': {
        const data = {
          name: short.parse(b.name),
          modelId: BigInt(id.parse(b.modelId)),
          instruction: z
            .string()
            .trim()
            .max(8000)
            .parse(b.instruction ?? ''),
          maxTurns: version.max(12).parse(b.maxTurns),
          maxCalls: version.max(20).parse(b.maxCalls),
          enabled: enabled.parse(b.enabled),
        }
        const toolIds = ids.parse(b.toolIds ?? []).map(BigInt)
        const model = found(await tx.aiModel.findUnique({ where: { id: data.modelId } }))
        if (data.enabled && toolIds.length) {
          need(model.supportsTools, '请选择支持工具的模型')
          need(
            (await tx.aiTool.count({ where: { id: { in: toolIds }, enabled: true, available: true } })) ===
              toolIds.length,
            '选中的工具不可用',
          )
        }
        const row = target
          ? await tx.aiAgent.update({ where: { ...where, id: target }, data: { ...data, revision: bump } })
          : await tx.aiAgent.create({ data })
        await tx.aiAgentTool.deleteMany({ where: { agentId: row.id } })
        if (toolIds.length)
          await tx.aiAgentTool.createMany({ data: toolIds.map((toolId) => ({ agentId: row.id, toolId })) })
        return audit(row.id)
      }
      case 'scenes': {
        const scene = z.enum(roles).parse(b.scene)
        const data = { agentId: BigInt(id.parse(b.agentId)), enabled: enabled.parse(b.enabled) }
        if (data.enabled)
          try {
            ready(await readAgent(data.agentId, tx), scene)
          } catch {
            need(false, '请核对智能体、模型和工具的可用状态')
          }
        if (b.revision)
          await tx.aiScene.update({
            where: { scene, revision: version.parse(b.revision) },
            data: { ...data, revision: bump },
          })
        else await tx.aiScene.create({ data: { ...data, scene, revision: 2 } })
        return audit(scene)
      }
      default:
        need(false, '未知配置类型')
    }
  })
}
