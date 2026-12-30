import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { Row, tasks, day } from '../../../packages/shared'
import { Actor, db, id, visible, scope, date, need, human } from './core'
import { config, decorate, relations } from './requirement-view'
const filters = z
  .object({
    q: z.string().max(180),
    domainId: id,
    ownerId: id,
    submitterName: z.string(),
    priority: z.string(),
    risk: z.string(),
    status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']),
    isHeld: z.enum(['true', 'false']),
    planned: z.enum(['true', 'false']),
    completionType: z.string(),
    type: z.string(),
    tagId: id,
    from: date,
    to: date,
    view: z.string(),
    todo: z.string(),
    unlinked: z.literal('true'),
    updatedSince: z.string().datetime({ offset: true }),
    cursor: z.string().max(120),
    page: z.coerce.number().int().min(1),
    pageSize: z.coerce.number().int().min(1).max(500),
  })
  .partial()
export async function search(a: Actor, params: Row, mode = 'list') {
  scope(a, 'read')
  need(
    !params.status || ['PENDING', 'IN_PROGRESS', 'DONE'].includes(params.status),
    '状态仅支持 PENDING、IN_PROGRESS、DONE',
  )
  const q = filters.parse(params),
    trash = q.view === 'trash'
  const where: Prisma.RequirementWhereInput = {
    ...visible(a, trash),
    priority: q.priority,
    risk: q.risk,
    status: q.status,
    type: q.type,
    createdAt: {
      gte: q.from ? new Date(q.from + 'T00:00:00+08:00') : undefined,
      lte: q.to ? new Date(q.to + 'T23:59:59.999+08:00') : undefined,
    },
  }
  if (q.view === 'collaborating') {
    human(a)
    where.participants = { some: { kind: 'collaborator', userId: BigInt(a.id) } }
  }
  if (q.risk) {
    // 风险筛选也不能用来推断仅参与的需求的内部评估。
    if (!a.global) {
      const scopes: Prisma.RequirementWhereInput[] = []
      if (a.manager) scopes.push({ domainId: { in: a.domains.map(BigInt) } })
      if (a.handleOwn && !a.agent) scopes.push({ ownerId: BigInt(a.id) })
      if (!scopes.length) where.id = -1n
      else
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : []),
          ...(scopes.length === 1 ? scopes : [{ OR: scopes }]),
        ]
    }
  }
  if (q.view === 'owned' || q.view === 'submitted') {
    human(a)
    if (q.view === 'owned') where.ownerId = BigInt(a.id)
    else where.submitterId = BigInt(a.id)
  }
  if (q.ownerId && q.view === 'owned' && q.ownerId !== a.id) where.id = -1n
  if (q.ownerId && q.view !== 'owned') where.ownerId = BigInt(q.ownerId)
  if (q.submitterName) where.submitterName = { contains: q.submitterName }
  if (q.domainId) where.domainId = BigInt(q.domainId)
  if (q.tagId) where.tags = { some: { tagId: BigInt(q.tagId) } }
  if (q.planned) where.plannedOnlineDate = q.planned === 'true' ? { not: null } : null
  if (q.isHeld) where.isHeld = q.isHeld === 'true'
  if (q.completionType) where.completionType = q.completionType
  if (q.unlinked) where.links = { none: {} }
  if (q.q)
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      { OR: ['title', 'originalContent', 'reqNo'].map((k) => ({ [k]: { contains: q.q } })) },
    ]
  if (q.updatedSince) where.updatedAt = { gte: new Date(q.updatedSince) }
  const incremental = !!(q.updatedSince || q.cursor)
  if (q.cursor) {
    const [iso, last] = Buffer.from(q.cursor, 'base64url').toString().split('|')
    const time = new Date(z.string().datetime().parse(iso))
    where.AND = [
      ...(where.AND ? [where.AND as Prisma.RequirementWhereInput] : []),
      { OR: [{ updatedAt: { gt: time } }, { updatedAt: time, id: { gt: BigInt(id.parse(last)) } }] },
    ]
  }
  const page = q.page ?? 1,
    pageSize = q.pageSize ?? 30,
    skip = (page - 1) * pageSize
  const paged = mode === 'list' && !q.todo
  // 工作台和统计只需要概要数据，避免为每个计数加载所有长文本。
  const summary = mode === 'dashboard' || mode === 'stats'
  const audiences: Prisma.FollowUpWhereInput[] = []
  if (!a.agent) {
    audiences.push(
      { sharedAt: { not: null }, requirement: { submitterId: BigInt(a.id) } },
      { requirement: { participants: { some: { kind: 'collaborator', userId: BigInt(a.id) } } } },
    )
    if (a.manager)
      audiences.push({ requirement: a.global ? {} : { domainId: { in: a.domains.map(BigInt) } } })
    if (a.handleOwn) audiences.push({ requirement: { ownerId: BigInt(a.id) } })
  }
  const [rows, c] = await Promise.all([
    db.requirement.findMany({
      where,
      include: {
        ...relations,
        ...(mode === 'stats' || a.agent
          ? {}
          : {
              followUps: {
                where: { OR: audiences },
                take: 1,
                orderBy: [{ occurredOn: 'desc' as const }, { id: 'desc' as const }],
                select: { content: true, sharedAt: true, occurredOn: true },
              },
            }),
      },
      ...(summary
        ? {
            omit: {
              originalContent: true,
              description: true,
              goal: true,
              evaluationSummary: true,
              remark: true,
              riskDesc: true,
            },
          }
        : {}),
      orderBy: [{ updatedAt: incremental ? 'asc' : 'desc' }, { id: incremental ? 'asc' : 'desc' }],
      ...(paged ? { take: pageSize, skip } : {}),
    }),
    config(),
  ])
  const data: Row[] = rows
    .map((r) => decorate(a, r, c))
    .filter((r) => !q.todo || r.todos.includes(q.todo))
  if (mode === 'export') return data
  if (mode === 'dashboard') {
    const counts = Object.fromEntries(
      Object.keys(tasks).map((k) => [k, data.filter((r) => r.todos.includes(k)).length]),
    )
    const pending = data
      .filter((r) => r.todos.length)
      .sort(
        (x, y) =>
          y.overdueDays - x.overdueDays ||
          Number(y.todos.includes('today')) - Number(x.todos.includes('today')) ||
          x.priority.localeCompare(y.priority),
      )
    const activity = await db.history.findMany({
      where: {
        requirement: where,
        OR: [{ action: { in: ['创建需求', '认领需求', '发布业务反馈'] } }, { action: { contains: ' → ' } }],
      },
      select: {
        id: true,
        reqId: true,
        createdAt: true,
        action: true,
        actorName: true,
        requirement: { select: { title: true } },
      },
      orderBy: { id: 'desc' },
      take: 10,
    })
    return {
      counts,
      total: data.length,
      pending: pending.slice(0, 12),
      items: data,
      pendingCount: pending.length,
      activity,
      held: data.filter((r) => r.isHeld).slice(0, 10),
    }
  }
  if (mode === 'stats') {
    const group = (key: string, list = data) =>
      list.reduce(
        (o, r) => {
          const value = key === 'day' ? day(r.createdAt) : String(r[key] ?? '-')
          o[value] = (o[value] || 0) + 1
          return o
        },
        {} as Record<string, number>,
      )
    const closed = data.filter((r) => r.closedAt)
    return {
      total: data.length,
      overdue: data.filter((r) => r.overdueDays).length,
      average: closed.length
        ? (closed.reduce((n, r) => n + (+r.closedAt - +r.createdAt), 0) / 86400000 / closed.length).toFixed(1)
        : null,
      status: group('status'),
      completion: group('completionName', closed),
      delivered: closed.filter((r) => r.countsAsDelivery).length,
      domain: group('domainId'),
      owner: group(
        'ownerId',
        data.filter((r) => r.status !== 'DONE'),
      ),
      trend: group('day'),
    }
  }
  const items = paged ? data : data.slice(skip, skip + pageSize),
    last = items.at(-1)
  return {
    items,
    total: paged ? await db.requirement.count({ where }) : data.length,
    page,
    pageSize,
    nextCursor:
      incremental && last
        ? Buffer.from(last.updatedAt.toISOString() + '|' + last.id).toString('base64url')
        : undefined,
  }
}
