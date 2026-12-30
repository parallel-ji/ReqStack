import { leads } from '../progress'
import { z } from 'zod'
import {
  db,
  allow,
  found,
  conflict,
  author,
  visible,
  canManageRequirement,
  human,
  id,
  json,
  date,
  Actor,
  Tx,
} from '../core'
import type { Row } from '../../../../packages/shared'
import { fields } from '../requirement-input'
import { allowedTool, field, resolvePlan } from './catalog'
import { fingerprint, invokeMcp, validateParams } from './mcp'
import type { AiTool, AiMcpServer } from '@prisma/client'

export function proposal(tool: AiTool & { server: AiMcpServer | null }, args: Row, r: Row) {
  const key = field.parse(tool.permission)
  const value = (
    key === 'priority'
      ? z.enum(['P0', 'P1', 'P2', 'P3'])
      : key === 'nextFollowUpAt'
        ? date
        : z.string().trim().min(1).max(12000)
  ).parse(args[key])
  const params = tool.server ? { reqNo: r.reqNo, [key]: value } : { [key]: value }
  validateParams(tool.inputSchema, params)
  return { key, before: r[key] ?? null, value, params, target: tool.server?.endpoint ?? 'ReqStack' }
}
const include = { call: { include: { run: true } } }
function permitted(a: Actor, r: Row, action: Row) {
  if (r.domainId !== action.sourceDomain) return false
  if (action.payload.key === 'nextFollowUpAt' && !leads(a, r)) return false
  if (canManageRequirement(a, r)) return true
  return (
    action.call.run.scene === 'business' &&
    action.payload.key !== 'nextFollowUpAt' &&
    String(r.submitterId) === a.id &&
    r.status === 'PENDING'
  )
}
async function requirement(a: Actor, reqId: bigint, tx: Tx) {
  human(a)
  return found(await tx.requirement.findFirst({ where: { ...visible(a), id: reqId } }))
}
export async function actions(a: Actor, rid: string) {
  const reqId = BigInt(id.parse(rid))
  const r = await requirement(a, reqId, db)
  const rows = await db.aiAction.findMany({ where: { reqId }, include, orderBy: { id: 'desc' } })
  return rows
    .filter((row) => permitted(a, r, row))
    .map(({ call, ...row }) => ({
      ...row,
      scene: call.run.scene,
      tool: call.name,
      trace: call.callKey,
      state:
        row.state === 'PENDING' &&
        (row.sourceVersion !== r.version || row.expiresAt <= new Date() || r.status === 'DONE')
          ? 'STALE'
          : row.state,
    }))
}
export async function decide(a: Actor, rid: string, aid: string, body: Row, confirm: boolean) {
  human(a)
  const reqId = BigInt(id.parse(rid)),
    actionId = BigInt(id.parse(aid))
  const b = z.object({ version: z.number().int(), digest: z.string() }).strict().parse(body)
  const pending = await db.$transaction(async (tx) => {
    const r = await requirement(a, reqId, tx)
    const action = found(await tx.aiAction.findFirst({ where: { id: actionId, reqId }, include }))
    allow(permitted(a, r, action))
    const { call, payload } = action
    const data = payload as Row
    if (
      b.digest !== action.digest ||
      action.state !== 'PENDING' ||
      action.expiresAt <= new Date() ||
      b.version !== action.sourceVersion ||
      r.version !== action.sourceVersion ||
      r.status === 'DONE'
    )
      conflict()
    const state = confirm ? 'EXECUTING' : 'REJECTED'
    await tx.aiAction.update({
      where: { id: actionId, state: 'PENDING' },
      data: { state, decidedBy: a.key, decidedAt: new Date() },
    })
    await tx.aiAudit.create({
      data: { actor: a.key, target: String(actionId), action: confirm ? '确认写入' : '拒绝写入' },
    })
    if (!confirm) return null
    if (!(await tx.aiSettings.findUnique({ where: { id: 1 } }))?.enabled) conflict()
    const plan = call.run.snapshot as Row
    const agent = await resolvePlan(plan, tx).catch(() => conflict())
    const tool = found(agent.tools.find((x) => x.toolId === call.toolId)?.tool ?? null)
    allow(allowedTool(tool, plan.scene, r.domainId) && tool.effect === 'WRITE')
    if (
      fingerprint({ payload: data, plan, call: call.callKey }) !== action.digest ||
      fingerprint(proposal(tool, data.params, r)) !== fingerprint(data)
    )
      conflict()
    const patch = await fields(tx, a, { [data.key]: data.value }, r)
    if (tool.server) {
      const locked = await tx.$queryRaw<
        { version: number }[]
      >`SELECT version FROM reqstack_requirement WHERE id = ${reqId} AND deletedAt IS NULL FOR UPDATE`
      if (locked[0]?.version !== action.sourceVersion) conflict()
      return { tool: { ...tool, server: tool.server }, params: data.params, key: call.callKey }
    }
    const changed = await tx.requirement.updateMany({
      where: { id: reqId, version: r.version, deletedAt: null },
      data: { [data.key]: (patch as Row)[data.key], version: { increment: 1 } },
    })
    if (!changed.count) conflict()
    await tx.history.create({
      data: {
        reqId,
        ...author(a),
        action: '确认智能体建议',
        changes: json({
          [data.key]: { before: data.before, after: data.value },
          assessmentDomain: r.domainId,
        }),
      },
    })
    await tx.aiAction.update({ where: { id: actionId }, data: { state: 'SUCCESS', outcome: '已更新需求' } })
    return null
  })
  if (!pending) return { state: confirm ? 'SUCCESS' : 'REJECTED' }
  // 远端请求不能参加本地事务，结果不明时保留追踪号并禁止重放。
  let state = 'UNKNOWN'
  try {
    const result = await invokeMcp(pending.tool, a, pending.params, undefined, pending.key)
    state = result.failed ? 'FAILED' : 'SUCCESS'
  } catch {}
  const outcome =
    state === 'UNKNOWN'
      ? '请根据追踪号核对目标系统，禁止重复提交'
      : state === 'FAILED'
        ? '外部系统返回执行失败'
        : '外部系统已确认'
  await db.aiAction.update({ where: { id: actionId, state: 'EXECUTING' }, data: { state, outcome } })
  return { state, outcome }
}
