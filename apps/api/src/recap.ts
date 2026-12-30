import { z } from 'zod'
import { Actor, db, visible, id, human, need, date, canManageRequirement } from './core'
import { inside, submitted } from './progress'
import { Row, day, states } from '../../../packages/shared'

export const scopeFilter = z.object({
  domainId: id.optional(),
  ownerId: id.optional(),
  scope: z.enum(['team', 'mine']).default('team'),
})
export const period = z.enum(['week', 'month'])
export const range = scopeFilter.extend({ period: period.default('week'), from: date, to: date })
export const scheduleSchema = scopeFilter.extend({
  period,
  clock: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  weekday: z.number().int().min(0).max(31),
  enabled: z.boolean().default(true),
})
export function periodRange(period: string, now = new Date()) {
  const start = new Date(day(now))
  if (period === 'month') start.setUTCDate(1)
  else start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
  const end = new Date(start)
  if (period === 'month') end.setUTCMonth(end.getUTCMonth() + 1, 0)
  else end.setUTCDate(end.getUTCDate() + 6)
  return { from: day(start), to: day(end) }
}
export function nextTime(s: Row, after = new Date()) {
  const date = new Date(day(after))
  for (let n = 0; n < 63; n++) {
    const last = new Date(+date + 86400000).getUTCDate() === 1
    const match =
      s.period === 'week'
        ? s.weekday === (date.getUTCDay() || 7)
        : s.weekday === date.getUTCDate() || (last && (!s.weekday || s.weekday > date.getUTCDate()))
    const at = new Date(day(date) + 'T' + s.clock + ':00+08:00')
    if (match && at > after) return at
    date.setUTCDate(date.getUTCDate() + 1)
  }
  throw new Error('没有可用的执行时间')
}
export async function recap(a: Actor, raw: Row, cutoff = new Date()) {
  human(a)
  const q = range.parse(raw)
  need(q.from <= q.to, '开始日期应早于结束日期')
  const from = new Date(q.from + 'T00:00:00+08:00'),
    end = new Date(q.to + 'T23:59:59.999+08:00')
  const time = { gte: from, lte: end > cutoff ? cutoff : end }
  const progress = { occurredOn: { gte: q.from, lte: q.to }, createdAt: { lte: cutoff } }
  const changes = {
    createdAt: time,
    OR: [{ action: { contains: ' → ' } }, { action: { in: ['创建需求', '认领需求', '发布业务反馈'] } }],
  }
  const names = Object.fromEntries(
    (await db.dictionary.findMany({ where: { kind: 'status' } })).map((d) => [d.code, d.name]),
  )
  const rows = await db.requirement.findMany({
    where: {
      ...visible(a),
      AND: [{ OR: [{ createdAt: time }, { history: { some: changes } }, { followUps: { some: progress } }] }],
    },
    select: {
      updatedAt: true,
      id: true,
      reqNo: true,
      title: true,
      status: true,
      isHeld: true,
      ownerId: true,
      domainId: true,
      submitterId: true,
      nextStep: true,
      nextFollowUpAt: true,
      risk: true,
      riskDesc: true,
      participants: true,
      createdAt: true,
      history: { where: changes },
      followUps: { where: progress },
    },
  })
  const domains = new Map((await db.domain.findMany()).map((d) => [String(d.id), d.name]))
  const items: Row[] = []
  for (const r of rows) {
    const team = inside(a, r),
      manager = canManageRequirement(a, r)
    const events: Row[] = []
    function push(e: Row, meta: Row) {
      const fallback =
        meta.ownerAt === undefined || (meta.ownerAt === null && meta.domainAt === null && e.label === '进展')
      const ownerId = fallback ? r.ownerId : meta.ownerAt,
        domainId = fallback ? r.domainId : meta.domainAt
      if ((q.domainId && String(domainId) !== q.domainId) || (q.ownerId && String(ownerId) !== q.ownerId))
        return
      if (
        q.scope === 'mine' &&
        String(ownerId) !== a.id &&
        e.actor !== a.key &&
        !r.participants.some((p) => p.kind === 'collaborator' && String(p.userId) === a.id)
      )
        return
      const domain = domains.get(String(domainId)) || '未分类'
      events.push({ ...e, ownerId, domainId, domain, fallback })
    }
    for (const h of r.history) {
      const c = h.changes as Row
      if (!c.status && !['创建需求', '认领需求', '发布业务反馈'].includes(h.action)) continue
      if (c.autoStart) continue
      const status = c.status?.after
      push(
        {
          date: day(h.createdAt),
          actor: h.actor,
          actorName: h.actorName,
          label: h.action,
          historyId: String(h.id),
          kind: h.action === '创建需求' ? 'new' : status === 'DONE' ? 'closed' : 'move',
          delivery: status === 'DONE' && !!c.outcome?.delivery,
          outcome: c.outcome?.name,
          text: c.outcome?.name || c.businessFeedback?.after || '',
        },
        c,
      )
    }
    for (const f of r.followUps)
      if (team || (submitted(a, r) && f.sharedAt && f.sharedAt <= cutoff))
        push(
          {
            date: f.occurredOn,
            actor: f.actor,
            actorName: f.actorName,
            label: '进展',
            kind: 'move',
            text: [f.content, f.conclusion].filter(Boolean).join(' · '),
          },
          f,
        )
    if (!events.length) continue
    // 补生成历史周期时，不能混入截止日期之后才变更的当前计划和风险。
    const current = r.updatedAt <= cutoff
    events.sort((a, b) => b.date.localeCompare(a.date))
    // 同周期反复重开和办结时，按最后一次办结的类型统计一次。
    const completed = events
      .filter((e) => e.kind === 'closed')
      .sort((a, b) => Number(BigInt(b.historyId) - BigInt(a.historyId)))
    for (const [index, event] of completed.entries()) {
      event.delivery = index === 0 && event.delivery
      event.other = index === 0 && !event.delivery
    }
    items.push({
      id: r.id,
      reqNo: r.reqNo,
      title: r.title,
      status: r.status,
      state: current ? (names[r.status] ?? states[r.status]) : undefined,
      domain: events[0].domain,
      domainId: r.domainId,
      access: manager ? 'manage' : team ? 'team' : submitted(a, r) ? 'submit' : 'basic',
      events,
      nextStep: current && team ? r.nextStep : null,
      nextFollowUpAt: current && team ? r.nextFollowUpAt : null,
      risk: current && manager ? r.risk : null,
      riskDesc: current && manager ? r.riskDesc : null,
      attention:
        current &&
        r.status !== 'DONE' &&
        ((manager && r.risk === 'HIGH') ||
          r.isHeld ||
          !!(team && r.nextFollowUpAt && r.nextFollowUpAt < day(cutoff) && r.status !== 'DONE')),
    })
  }
  items.sort((a, b) => b.events[0].date.localeCompare(a.events[0].date))
  const counts = Object.fromEntries(
    ['new', 'move', 'delivered', 'closed', 'other', 'attention'].map((k) => [
      k,
      items.filter((i) =>
        k === 'attention'
          ? i.attention
          : i.events.some((e: Row) =>
              k === 'delivered' ? e.delivery : k === 'other' ? e.other : e.kind === k,
            ),
      ).length,
    ]),
  )
  return { items, counts, filters: q, takenAt: cutoff }
}
