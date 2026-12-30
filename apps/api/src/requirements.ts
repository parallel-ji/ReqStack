import { leads, inside } from './progress'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { Row, day, workflow, moves, states, suggestions } from '../../../packages/shared'
import {
  Actor,
  allow,
  author,
  conflict,
  date,
  found,
  human,
  id,
  ids,
  inDomain,
  json,
  owns,
  need,
  replay,
  scope,
  short,
  visible,
  version,
} from './core'
import { config, decorate, relations, privateFields, tagList } from './requirement-view'
import { analysis, fields, prepare, text } from './requirement-input'

export function add(
  a: Actor,
  body: Row | Row[],
  key?: string,
  source = 'MANUAL',
  analysisRequest?: {
    plan?: Row
    requested: boolean
    skip?: string
    providerId?: string
    enqueue?: (id: bigint, taskId: string) => void
  },
) {
  scope(a, 'create')
  const batch = Array.isArray(body),
    list = batch ? body : [body]
  need(list.length && list.length <= 500, '每批限 1 到 500 条')
  return replay(a, 'create:' + source, key, { body, analyze: analysisRequest?.requested }, async (tx) => {
    const cfg = await config(tx)
    const currentDay = day()
    const today = currentDay.replaceAll('-', '')
    await tx.$executeRaw`INSERT INTO reqstack_requirement_sequence (day,count) VALUES (${today},${list.length}) ON DUPLICATE KEY UPDATE count=count+${list.length}`
    const seq = await tx.sequence.findUniqueOrThrow({ where: { day: today } })
    const result = []
    const rules = workflow(cfg)
    for (const [i, item] of list.entries()) {
      const { initialProgress, ...data } = await prepare(tx, a, item)
      let initial: { content: string; occurredOn: string } | undefined
      if (initialProgress) {
        const occurredOn = initialProgress.occurredOn ?? currentDay
        need(occurredOn <= currentDay, '进展日期不能晚于今天')
        initial = { content: initialProgress.content, occurredOn }
      }
      const started = !!initial && rules.autoStart
      const lastFollowUpAt = initial
        ? initial.occurredOn === currentDay
          ? new Date()
          : new Date(initial.occurredOn + 'T00:00:00+08:00')
        : undefined
      const reqNo = 'REQ-' + today + '-' + String(seq.count - list.length + i + 1).padStart(4, '0')
      const r = await tx.requirement.create({
        data: {
          ...data,
          ...(started ? { status: 'IN_PROGRESS' } : {}),
          ...(lastFollowUpAt ? { lastFollowUpAt } : {}),
          reqNo,
          source: a.agent ? (a.scopes.includes('analyze') ? 'AGENT' : 'API') : source,
          creator: a.key,
          creatorName: a.name,
          history: {
            create: {
              ...author(a),
              action: '创建需求',
              changes: json({
                ...item,
                assessmentDomain: data.domainId,
                ownerAt: data.ownerId ?? null,
                domainAt: data.domainId ?? null,
              }),
            },
          },
        } as Prisma.RequirementUncheckedCreateInput,
        include: relations,
      })
      if (initial) {
        const entry = await tx.followUp.create({
          data: {
            ...author(a),
            reqId: r.id,
            occurredOn: initial.occurredOn,
            content: initial.content,
            ownerAt: r.ownerId,
            domainAt: r.domainId,
            nextStep: (data as Row).nextStep ?? null,
            nextFollowUpAt: (data as Row).nextFollowUpAt ?? null,
          },
        })
        await tx.history.create({
          data: {
            ...author(a),
            reqId: r.id,
            action: started ? '待跟进 → 跟进中（首次进展）' : '记录进展',
            changes: json({
              ...(started ? { autoStart: true } : {}),
              entryId: String(entry.id),
              assessmentDomain: r.domainId,
              ownerAt: r.ownerId,
              domainAt: r.domainId,
              ...(started ? { status: { before: 'PENDING', after: 'IN_PROGRESS' } } : {}),
            }),
          },
        })
      }
      if (analysisRequest?.enqueue) {
        const task = await tx.aiTask.create({
          data: {
            id: crypto.randomUUID(),
            actor: a.key,
            reqId: r.id,
            activeReqId: r.id,
            sourceVersion: r.version,
            state: 'QUEUED',
            plan: analysisRequest.plan,
            providerId: analysisRequest.providerId ? BigInt(analysisRequest.providerId) : null,
          },
        })
        r.tasks.push(task)
        analysisRequest.enqueue(r.id, task.id)
      }
      result.push({ ...decorate(a, r, cfg), analysisSkipped: analysisRequest?.skip })
    }
    return batch ? result : result[0]
  })
}
export async function change(a: Actor, reqId: string, op: string, b: Row, key?: string) {
  const rid = BigInt(id.parse(reqId))
  if (op === 'agent-results') {
    allow(a.agent)
    scope(a, 'analyze')
    b = analysis.parse(b)
    key = b.analysisId
  } else if (op === 'external-links') scope(a, 'link')
  else if (op === 'attachments') scope(a, 'attach')
  else human(a)
  return replay(a, reqId + ':' + op, key, b, async (tx) => {
    const append = op === 'follow-ups' && !('nextStep' in b || 'nextFollowUpAt' in b)
    if (append) await tx.$queryRaw`SELECT id FROM reqstack_requirement WHERE id=${rid} FOR UPDATE`
    const r = found(
      await tx.requirement.findFirst({
        where: { ...visible(a, op === 'restore'), id: rid },
        include: relations,
      }),
    )
    const cfg = await config(tx),
      rules = workflow(cfg)
    const access = decorate(a, r, cfg)
    const manager = access.canManage
    if (!['delete', 'restore', 'transitions'].includes(op))
      need(r.status !== 'DONE', '需求已完成，请先重新打开')
    if (!a.agent) {
      const expected = version.parse(b.version)
      if (expected !== r.version && (!append || expected > r.version)) conflict()
    }
    const data: Prisma.RequirementUncheckedUpdateInput = {}
    const child = { ...author(a), reqId: rid }
    let action = '',
      extra: Row = {},
      result: Row | undefined
    switch (op) {
      case 'claim':
        allow(manager)
        if (r.ownerId) conflict()
        data.ownerId = BigInt(a.id)
        action = '认领需求'
        break
      case 'edit': {
        const { version: _, ...patch } = b
        need(Object.keys(patch).length)
        Object.assign(data, await fields(tx, a, patch, r))
        action = '修改需求'
        break
      }
      case 'delete':
      case 'restore': {
        allow(a.admin)
        data.deletedAt = op === 'delete' ? new Date() : null
        data.deletedBy = op === 'delete' ? a.key : null
        action = op === 'delete' ? '移入回收站' : '恢复需求'
        break
      }
      case 'transitions': {
        const target = short.parse(b.status)
        need(moves[r.status]?.includes(target), '不允许该状态流转，目标仅支持跟进中或已完成')
        allow(leads(a, r))
        need(access.moves.includes(target), '当前流程配置不允许该操作')
        if (target === 'DONE') {
          need(!access.gaps.length, '请先补齐' + access.gaps.join('、'))
          const reason = text.parse(b.reason ?? '')
          need(!rules.requireNote || reason, '请填写完成说明')
          const code = short.parse(b.completionType)
          const [item] = await tx.$queryRaw<
            { name: string; delivery: boolean }[]
          >`SELECT name,delivery FROM reqstack_dictionary_item WHERE kind='completion' AND code=${code} AND active=1 FOR UPDATE`
          need(item, '请选择有效的完成类型')
          await tx.dictionary.update({
            where: { kind_code: { kind: 'completion', code } },
            data: { used: true },
          })
          const now = new Date()
          Object.assign(data, {
            completionType: code,
            completionName: item.name,
            countsAsDelivery: !!item.delivery,
            closedAt: now,
            deliveredAt: item.delivery ? now : null,
            reason: reason || null,
            nextFollowUpAt: null,
            isHeld: false,
            holdReason: null,
          })
          extra = { outcome: { code, name: item.name, delivery: !!item.delivery } }
        } else if (r.status === 'DONE') {
          Object.assign(data, {
            completionType: null,
            completionName: null,
            countsAsDelivery: false,
            closedAt: null,
            deliveredAt: null,
            reason: null,
          })
        }
        data.status = target
        action = states[r.status] + ' → ' + states[target]
        break
      }
      case 'hold': {
        allow(access.canPlan)
        const hold = z.boolean().parse(b.isHeld)
        need(r.isHeld !== hold, '挂起状态已变化，请刷新')
        if (hold) {
          const reason = text.parse(b.holdReason ?? '')
          const reviewDate = date.nullish().parse(b.nextFollowUpAt)
          need(!rules.requireHoldReason || reason, '请填写挂起原因')
          need(!rules.requireReviewDate || reviewDate, '请设置复看日期')
          need(!reviewDate || reviewDate >= day(), '复看日期不能早于今天')
          data.holdReason = reason || null
          if (reviewDate !== undefined) data.nextFollowUpAt = reviewDate
        } else data.holdReason = null
        data.isHeld = hold
        action = hold ? '挂起需求' : '解除挂起'
        break
      }
      case 'plan':
      case 'follow-ups': {
        const entry = op === 'follow-ups'
        allow(entry ? access.canProgress : access.canPlan)
        if (!append) allow(access.canPlan)
        const nextStep = text.nullish().parse(b.nextStep)
        const nextFollowUpAt = date.nullish().parse(b.nextFollowUpAt)
        if (nextStep !== undefined) data.nextStep = nextStep || null
        if (nextFollowUpAt !== undefined) data.nextFollowUpAt = nextFollowUpAt

        if (!entry) {
          if (b.plannedOnlineDate !== undefined)
            data.plannedOnlineDate = date.nullable().parse(b.plannedOnlineDate)
          need(Object.keys(data).length, '请指定下一步或提醒时间')
          action = '调整跟进计划'
          break
        }
        const occurredOn = date.parse(b.occurredOn ?? day())
        need(occurredOn <= day(), '进展日期不能晚于今天')
        const notify = (ids.optional().parse(b.notifyUserIds) ?? []).filter((v) => v !== a.id)
        if (notify.length) {
          const valid = await tx.participant.count({
            where: {
              reqId: rid,
              kind: 'collaborator',
              userId: { in: notify.map(BigInt) },
              user: { is: { active: true } },
            },
          })
          need(valid === notify.length, '只能通知当前需求的活跃协同人')
        }
        const f = await tx.followUp.create({
          data: {
            ...child,
            occurredOn,
            content: text.min(1).parse(b.content),
            conclusion: text.optional().parse(b.conclusion),
            ownerAt: r.ownerId,
            domainAt: r.domainId,
            nextStep,
            nextFollowUpAt,
          },
        })
        if (notify.length)
          await tx.notification.createMany({
            data: notify.map((userId) => ({
              userId: BigInt(userId),
              reqId: rid,
              followUpId: f.id,
              ...author(a),
            })),
          })
        if (occurredOn >= day(r.lastFollowUpAt))
          data.lastFollowUpAt = occurredOn === day() ? new Date() : new Date(occurredOn + 'T00:00:00+08:00')
        extra = { entryId: String(f.id) }
        action = '记录进展'
        if (r.status === 'PENDING' && rules.autoStart) {
          data.status = 'IN_PROGRESS'
          extra.autoStart = true
          action = '待跟进 → 跟进中（首次进展）'
        }
        break
      }
      case 'share': {
        allow(access.canPlan)
        need(r.submitterId, '请先关联提报账号')
        const entryId = BigInt(id.parse(b.entryId))
        const item = found(await tx.followUp.findFirst({ where: { id: entryId, reqId: rid } }))
        if (item.sharedAt) conflict()
        await tx.followUp.update({ where: { id: entryId }, data: { sharedAt: new Date(), sharedBy: a.key } })
        extra = { entryId: String(entryId) }
        action = '同步进展'
        break
      }
      case 'feedback': {
        allow(manager)
        data.businessFeedback = text.min(1).parse(b.content)
        data.feedbackAt = new Date()
        action = '发布业务反馈'
        break
      }
      case 'agent-results': {
        need(b.sourceVersion <= r.version, '来源版本不存在')
        result = await tx.agentResult.create({
          data: {
            ...child,
            sourceDomain: r.domainId,
            analysisId: b.analysisId,
            sourceVersion: b.sourceVersion,
            payload: json(b),
          },
          select: { id: true, reqId: true, analysisId: true },
        })
        extra = result
        action = 'Agent 回写'
        break
      }
      case 'adopt': {
        allow(manager)
        const res = found(
          await tx.agentResult.findFirst({ where: { reqId: rid, id: BigInt(id.parse(b.resultId)) } }),
        )
        allow(owns(a, r) || inDomain(a, res.sourceDomain))
        const options = suggestions(
          res.payload as Row,
          json(await tx.domain.findMany({ where: { active: true } })),
          await tx.dictionary.findMany({ where: { active: true } }),
        )
        const keys = z.array(short).min(1).parse(b.fields)
        need(
          keys.every((k) => Object.hasOwn(options, k)),
          '分析字段不可用',
        )
        Object.assign(data, await fields(tx, a, Object.fromEntries(keys.map((k) => [k, options[k]])), r))
        await tx.agentResult.update({
          where: { id: res.id },
          data: { adopted: [...new Set([...((res.adopted as string[]) ?? []), ...keys])] },
        })
        action = '采纳分析'
        extra = { analysisId: res.analysisId, fields: keys }
        break
      }
      case 'external-links': {
        allow(a.agent || manager)
        need(r.status === 'IN_PROGRESS' && rules.allowLinks, '当前状态或流程配置不允许关联工单')
        const link = {
          ticket: short.parse(b.ticket),
          url: z
            .string()
            .url()
            .regex(/^https?:\/\//i)
            .max(2000)
            .parse(b.url),
        }
        result = await tx.link.create({ data: { ...child, ...link } })
        action = '关联工单'
        extra = link
        break
      }
      case 'attachments':
      case 'removeFile': {
        allow(a.agent || access.canEdit || access.canProgress)
        if (op === 'attachments') {
          const followUpId = b.followUpId ? BigInt(id.parse(b.followUpId)) : null
          if (followUpId) {
            const f = found(await tx.followUp.findFirst({ where: { id: followUpId, reqId: rid } }))
            allow(access.canProgress && (access.canPlan || f.actor === a.key))
            need(!f.sharedAt, '已同步进展不能追加资料')
          }
          const audience = !followUpId && !inside(a, r) && !a.agent ? 'BUSINESS' : 'INTERNAL'
          result = await tx.attachment.create({
            data: {
              ...child,
              followUpId,
              audience,
              filename: b.filename,
              size: b.size,
              storageKey: b.storageKey,
            },
            omit: { storageKey: true },
          })
          action = '上传附件'
          extra = { filename: b.filename }
        } else {
          const file = found(
            await tx.attachment.findFirst({
              where: { id: BigInt(id.parse(b.fileId)), reqId: rid, deletedAt: null },
            }),
          )
          allow(manager || file.actor === a.key)
          await tx.attachment.update({ where: { id: file.id }, data: { deletedAt: new Date() } })
          action = '删除附件'
          extra = { filename: file.filename }
        }
        break
      }
      default:
        need(false, '未知操作')
    }
    if (r.isHeld && rules.requireReviewDate && data.isHeld !== false)
      need(data.nextFollowUpAt !== null, '请保留挂起复看日期')
    // 变更板块后不把旧板块内部评估带到新板块。
    if (data.domainId !== undefined && data.domainId !== r.domainId) {
      need(!privateFields.some((k) => Object.hasOwn(data, k)), '请先调整板块，再单独确认目标板块的评估')
      Object.assign(data, { risk: null, riskDesc: null, workload: null, evaluationSummary: null })
    }
    // 子记录与主表在同一事务中。并发冲突回滚全部写入，分析回写仅更新同步时间。
    const updated = await tx.requirement.updateMany({
      where: { id: rid, version: r.version, updatedAt: r.updatedAt },
      data: { updatedAt: new Date(), ...(op === 'agent-results' ? {} : { version: { increment: 1 } }) },
    })
    if (!updated.count) conflict()
    // 更换提报账号时撤回旧授权，修改需求提出人姓名不影响授权。
    if (data.submitterId !== undefined && data.submitterId !== r.submitterId) {
      await tx.followUp.updateMany({
        where: { reqId: rid, sharedAt: { not: null } },
        data: { sharedAt: null, sharedBy: null },
      })
      await tx.attachment.updateMany({
        where: { reqId: rid, audience: 'BUSINESS' },
        data: { audience: 'INTERNAL' },
      })
    }
    const after = await tx.requirement.update({ where: { id: rid }, data, include: relations })
    const changes: Row = {
      ...extra,
      assessmentDomain: r.domainId,
      ownerAt: after.ownerId,
      domainAt: after.domainId,
    }
    const beforeRow: Row = { ...r, tags: tagList(r.tags) }
    const afterRow: Row = { ...after, tags: tagList(after.tags) }
    for (const k of Object.keys(data)) {
      const before = json(beforeRow[k] ?? null),
        value = json(afterRow[k] ?? null)
      if (JSON.stringify(before) !== JSON.stringify(value)) changes[k] = { before, after: value }
    }
    await tx.history.create({ data: { ...child, action, changes: json(changes) } })
    return result ?? { ...decorate(a, after, cfg), entryId: extra.entryId }
  })
}
