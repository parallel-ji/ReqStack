import { Row, day } from '../../../packages/shared'
import { Actor, manage, inDomain, owns, canManageRequirement } from './core'

export const isCollaborator = (a: Actor, r: Row) =>
  !a.agent && !!r.participants?.some((p: Row) => p.kind === 'collaborator' && String(p.userId) === a.id)
export const leads = (a: Actor, r: Row) =>
  canManageRequirement(a, r) && (a.admin || String(r.ownerId) === a.id || !r.ownerId)
export const inside = (a: Actor, r: Row) => canManageRequirement(a, r) || isCollaborator(a, r)
export const submitted = (a: Actor, r: Row) => !a.agent && String(r.submitterId) === a.id
export function fileAccess(a: Actor, r: Row, f: Row, entry?: Row | null) {
  if (inside(a, r)) return true
  if (f.followUpId) return submitted(a, r) && !!entry?.sharedAt
  return f.actor === a.key || (f.audience === 'BUSINESS' && submitted(a, r))
}
export function project(a: Actor, r: Row, display: Row) {
  const team = inside(a, r),
    mine = submitted(a, r)
  if (!team) {
    for (const k of ['nextStep', 'nextFollowUpAt', 'lastFollowUpAt', 'reason', 'holdReason'])
      delete display[k]
  }
  const entries = (r.followUps ?? [])
    .filter((f: Row) => team || (mine && f.sharedAt))
    .map((f: Row) =>
      team
        ? f
        : {
            id: f.id,
            reqId: f.reqId,
            occurredOn: f.occurredOn,
            createdAt: f.createdAt,
            actorName: f.actorName,
            content: f.content,
            conclusion: f.conclusion,
            sharedAt: f.sharedAt,
          },
    )
  display.latestProgress = entries[0]?.content?.slice(0, 180)
  if (!r.history) {
    delete display.followUps
    return
  }
  display.followUps = entries
  const byId = new Map<string, Row>(entries.map((f: Row) => [String(f.id), f]))
  const files: Row[] = (display.attachments = r.attachments.filter((f: Row) =>
    fileAccess(a, r, f, byId.get(String(f.followUpId))),
  ))
  const events: Row[] = []
  const linked = new Map<string, Row[]>()
  for (const f of files) {
    if (f.followUpId) {
      const key = String(f.followUpId)
      linked.set(key, [...(linked.get(key) ?? []), f])
    } else
      events.push({
        key: 'file-' + f.id,
        kind: 'file',
        label: '添加资料',
        date: day(f.createdAt),
        createdAt: f.createdAt,
        actorName: f.actorName,
        files: [f],
      })
  }
  for (const f of entries)
    events.push({
      ...f,
      key: 'entry-' + f.id,
      kind: 'progress',
      label: '记录进展',
      date: f.occurredOn,
      files: linked.get(String(f.id)) ?? [],
    })
  // 审计明细与时间线均在服务端投影。旧日志中的进展正文不能绕过同步权限。
  display.history = r.history.flatMap((h: Row) => {
    if (h.action.includes('评审')) return []
    const { assessmentDomain, ...values } = h.changes
    const transition = !!values.status?.after
    const basic = ['创建需求', '认领需求', '发布业务反馈'].includes(h.action) || transition
    if (!basic && !team) return []
    if (
      !(values.autoStart && byId.has(String(values.entryId))) &&
      (basic || ['调整跟进计划', '同步进展', '挂起需求', '解除挂起', '关联工单'].includes(h.action))
    ) {
      events.push({
        key: 'event-' + h.id,
        kind: transition ? 'status' : 'event',
        label: h.action,
        date: day(h.createdAt),
        createdAt: h.createdAt,
        actorName: h.actorName,
        content:
          h.action === '发布业务反馈'
            ? values.businessFeedback?.after
            : team && h.action === '挂起需求'
              ? values.holdReason?.after
              : team && transition
                ? values.reason?.after
                : undefined,
        status: values.status?.after,
        ownerAt: values.ownerAt,
        domainAt: values.domainAt,
      })
    }
    const changes: Row = {}
    if ((manage(a, r) && inDomain(a, assessmentDomain)) || owns(a, r)) {
      Object.assign(changes, values)
      delete changes.reviewerIds
      if (changes.participants)
        for (const k of ['before', 'after'])
          if (Array.isArray(changes.participants[k]))
            changes.participants[k] = changes.participants[k].filter((x: Row) =>
              ['collaborator', 'stakeholder'].includes(x.kind),
            )
    } else
      for (const k of [
        'status',
        'plannedOnlineDate',
        'deliveredAt',
        'closedAt',
        'businessFeedback',
        'completionType',
        'completionName',
        'isHeld',
      ])
        if (values[k]) changes[k] = values[k]
    return [{ ...h, changes }]
  })
  display.timeline = events.sort(
    (x, y) =>
      y.date.localeCompare(x.date) ||
      +new Date(y.createdAt) - +new Date(x.createdAt) ||
      y.key.localeCompare(x.key),
  )
}
