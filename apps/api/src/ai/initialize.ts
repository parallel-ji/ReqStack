import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { allow, conflict, db, found, id, need, type Actor, type Tx } from '../core'
import { roles } from './catalog'
import { fingerprint } from './mcp'

const templates = {
  report: { name: '周期工作总结助手', instruction: '按板块提炼工作成果、交付与待协调事项，注明依据。' },
  business: { name: '需求分析助手', instruction: '整理目标与待确认问题。' },
  internal: { name: '内部评估专家', instruction: '核实可行性、实施风险与评估依据。' },
}

const confirmation = z
  .object({
    version: z.string().length(64),
    scenes: z.array(z.enum(roles)).min(1).max(roles.length),
  })
  .strict()

async function inspect(tx: Tx, modelId: bigint) {
  const model = found(
    await tx.aiModel.findUnique({
      where: { id: modelId },
      include: { provider: { select: { id: true, name: true, enabled: true, updatedAt: true } } },
    }),
  )
  need(model.enabled && model.provider.enabled, '请先启用模型及其所属服务商')
  const version = fingerprint([
    String(model.id),
    model.revision,
    String(model.providerId),
    model.provider.updatedAt.toISOString(),
  ])
  const items = []
  for (const scene of roles) {
    const binding = await tx.aiScene.findUnique({
      where: { scene },
      include: { agent: { select: { name: true } } },
    })
    if (binding) {
      items.push({ scene, name: binding.agent.name, status: binding.enabled ? 'BOUND' : 'DISABLED' })
      continue
    }
    const name = templates[scene].name
    // 已有同名智能体可能经过定制，不能据此推断绑定意图。
    const existing = await tx.aiAgent.findUnique({ where: { name }, select: { id: true } })
    items.push({ scene, name, status: existing ? 'CONFLICT' : 'READY' })
  }
  return { version, model: model.name, modelKey: model.modelKey, provider: model.provider.name, items }
}

export async function previewInitialization(a: Actor, mid: string) {
  allow(a.admin)
  return inspect(db, BigInt(id.parse(mid)))
}

export async function initializeAgents(a: Actor, mid: string, body: unknown) {
  allow(a.admin)
  const modelId = BigInt(id.parse(mid))
  const requested = confirmation.parse(body)
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        // 先锁定模型和服务商，避免确认时恰好被停用或更换。
        await tx.$queryRaw`SELECT m.id FROM reqstack_ai_model m JOIN reqstack_ai_provider p ON p.id=m.providerId WHERE m.id=${modelId} FOR UPDATE`
        const result = await inspect(tx, modelId)
        if (requested.version !== result.version) conflict()
        for (const item of result.items) {
          if (item.status !== 'READY') continue
          if (!requested.scenes.includes(item.scene)) {
            item.status = 'SKIPPED'
            continue
          }
          const agent = await tx.aiAgent.create({
            data: { ...templates[item.scene], modelId, bindings: { create: { scene: item.scene } } },
          })
          await tx.aiAudit.create({
            data: {
              actor: a.key,
              action: '初始化' + item.name,
              target: '智能体 ' + agent.id + ' · 模型 ' + modelId,
            },
          })
          item.status = 'CREATED'
        }
        return result
      })
    } catch (e) {
      // 不同模型同时初始化时，唯一约束保护场景和名称。重读已提交的绑定并返回跳过结果。
      if (
        attempt >= 2 ||
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        !['P2002', 'P2034'].includes(e.code)
      )
        throw e
    }
  }
}
