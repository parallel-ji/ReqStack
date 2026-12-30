import { leads, project, isCollaborator, inside } from './progress'
import { Row, workflow, moves, reminders } from '../../../packages/shared'
import { Actor, allow, db, found, id, inDomain, canManageRequirement, owns, scope, Tx, visible } from './core'

export const relations = {
  tasks: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: { state: true, error: true, sourceVersion: true, updatedAt: true },
  },
  results: { orderBy: { id: 'desc' as const }, take: 1, select: { sourceVersion: true, createdAt: true } },
  tags: { include: { tag: true } },
  participants: true,
  _count: { select: { results: true, links: true } },
}
const latest = { orderBy: { id: 'desc' as const } }
const detail = {
  ...relations,
  results: latest,
  followUps: { orderBy: [{ occurredOn: 'desc' as const }, { id: 'desc' as const }] },
  links: latest,
  history: latest,
  attachments: { ...latest, where: { deletedAt: null }, omit: { storageKey: true } },
}
export const config = async (client: Tx = db) =>
  Object.fromEntries((await client.config.findMany()).map((x) => [x.key, x.value]))
export const privateFields = ['risk', 'riskDesc', 'workload', 'evaluationSummary']
export const tagList = <T>(rows: { tag: T }[]) => rows.map(({ tag }) => tag)
function aiTaskState(r: Row, task: Row | undefined, last: Row | undefined) {
  const current =
    !!task && (!last || task.updatedAt >= last.createdAt || ['QUEUED', 'RUNNING'].includes(task.state))
  let state = current && task ? task.state : last ? 'SUCCESS' : 'IDLE'
  if (state === 'SUCCESS' && last && last.sourceVersion !== r.version) state = 'STALE'
  return { state, current }
}
export function decorate(a: Actor, r: Row & { tags: { tag: unknown }[] }, c: Row) {
  const manager = canManageRequirement(a, r),
    mine = String(r.submitterId) === a.id
  const control = leads(a, r)
  const active = r.status !== 'DONE'
  const canPlan = active && control
  const rules = workflow(c)
  const allowed = (moves[r.status] ?? []).filter(
    (target) =>
      control && (active ? target !== 'DONE' || r.status !== 'PENDING' || rules.directDone : rules.reopen),
  )
  const display: Row = { ...r }
  display.tags = tagList(r.tags)
  const task = r.tasks?.[0],
    last = r.results?.[0]
  delete display.tasks
  const { state: aiState, current: currentTask } = aiTaskState(r, task, last)
  display.aiState = aiState
  if (manager && currentTask) display.aiError = task?.error
  if (!r.history) delete display.results
  else {
    display.results = r.results.flatMap((v: Row) => {
      if ((manager && inDomain(a, v.sourceDomain)) || owns(a, r)) return [v]
      if (!v.business) return []
      return [{ id: v.id, createdAt: v.createdAt, sourceVersion: v.sourceVersion, business: v.business }]
    })
  }
  project(a, r, display)
  if (!manager) {
    for (const k of privateFields) delete display[k]
    if (display.aiState === 'PARTIAL') display.aiState = 'SUCCESS'
  }
  return {
    ...display,
    ...reminders(display, c),
    canManage: manager,
    canEdit: active && (manager || (mine && r.status === 'PENDING')),
    canLink: manager && rules.allowLinks && r.status === 'IN_PROGRESS',
    canPlan,
    canProgress: active && (canPlan || isCollaborator(a, r)),
    canSeeInternal: inside(a, r),
    moves: allowed,
  }
}
export async function one(a: Actor, reqId: string): Promise<Row> {
  scope(a, 'read')
  const r = found(
    await db.requirement.findFirst({
      where: { ...visible(a), id: BigInt(id.parse(reqId)) },
      include: detail,
    }),
  )
  return decorate(a, r, await config())
}
export async function aiProgress(a: Actor, reqId: string) {
  scope(a, 'read')
  const r = found(
    await db.requirement.findFirst({
      where: { ...visible(a), id: BigInt(id.parse(reqId)) },
      select: {
        id: true,
        version: true,
        domainId: true,
        tasks: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            state: true,
            sourceVersion: true,
            error: true,
            createdAt: true,
            updatedAt: true,
            executions: {
              orderBy: { id: 'asc' },
              select: {
                scene: true,
                state: true,
                durationMs: true,
                error: true,
                createdAt: true,
                snapshot: true,
                calls: {
                  orderBy: { id: 'asc' },
                  select: {
                    id: true,
                    name: true,
                    effect: true,
                    state: true,
                    durationMs: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        },
        results: { orderBy: { id: 'desc' }, take: 1, select: { sourceVersion: true, createdAt: true } },
      },
    }),
  )
  allow(canManageRequirement(a, r))
  const task = r.tasks[0] as Row | undefined
  const last = r.results[0] as Row | undefined
  const { state: aiState, current } = aiTaskState(r, task, last)
  if (!task) return { aiState, task: null }
  const now = Date.now()
  const active = ['QUEUED', 'RUNNING'].includes(task.state)
  const runs = (task.executions as Row[]).map((run) => {
    const snapshot = run.snapshot && typeof run.snapshot === 'object' ? (run.snapshot as Row) : {}
    const runActive = run.state === 'RUNNING'
    return {
      scene: run.scene,
      state: run.state,
      ...(typeof snapshot.agent === 'string' && snapshot.agent
        ? { agentName: snapshot.agent.slice(0, 180) }
        : {}),
      ...(typeof snapshot.model === 'string' && snapshot.model
        ? { modelName: snapshot.model.slice(0, 180) }
        : {}),
      startedAt: run.createdAt.toISOString(),
      elapsedMs: runActive ? Math.max(0, now - run.createdAt.getTime()) : null,
      durationMs: run.durationMs ?? null,
      error: run.error ?? null,
      calls: (run.calls as Row[]).map((call) => {
        const callActive = call.state === 'RUNNING'
        return {
          id: String(call.id),
          name: call.name,
          effect: call.effect,
          state: call.state,
          startedAt: call.createdAt.toISOString(),
          elapsedMs: callActive ? Math.max(0, now - call.createdAt.getTime()) : null,
          durationMs: call.durationMs ?? null,
        }
      }),
    }
  })
  const ends = (task.executions as Row[]).map((run) =>
    run.durationMs == null ? null : new Date(run.createdAt).getTime() + run.durationMs,
  )
  const totalDurationMs =
    !active && ends.length && ends.every((v): v is number => v != null)
      ? Math.max(0, Math.max(...ends) - new Date(task.createdAt).getTime())
      : null
  return {
    aiState,
    task: {
      id: task.id,
      state: task.state,
      sourceVersion: task.sourceVersion,
      current,
      createdAt: task.createdAt.toISOString(),
      elapsedMs: active ? Math.max(0, now - new Date(task.createdAt).getTime()) : null,
      durationMs: totalDurationMs,
      error: task.error ?? null,
      runs,
    },
  }
}
