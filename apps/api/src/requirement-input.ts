import { leads } from './progress'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { Row } from '../../../packages/shared'
import {
  Actor,
  allow,
  date,
  found,
  id,
  ids,
  includeUser,
  inDomain,
  canManageRequirement,
  need,
  profile,
  short,
  Tx,
  version,
} from './core'
import { canOwnRequirement } from './roles'

export const text = z.string().trim().max(12000)
const priority = z.enum(['P0', 'P1', 'P2', 'P3'])
const risk = z.enum(['HIGH', 'MEDIUM', 'NONE'])
const base = z
  .object({
    title: short,
    description: text.nullable(),
    goal: text.nullable(),
    remark: text.nullable(),
    domainId: id.nullable(),
    type: short.nullable(),
    submitterId: id.nullable(),
    submitterName: z
      .string()
      .trim()
      .max(180)
      .nullable()
      .transform((name) => name || null),
    expectedOnlineDate: date.nullable(),
    priority,
    tagIds: ids,
    ownerId: id.nullable(),
    collaboratorIds: ids,
    stakeholderIds: ids,
    nextFollowUpAt: date.nullable(),
    risk: risk.nullable(),
    riskDesc: text.nullable(),
    workload: z.number().min(0).max(100000).nullable(),
    evaluationSummary: text.nullable(),
  })
  .partial()
  .strict()
const create = base.extend({
  title: short,
  originalContent: z.string().max(200000).optional().default(''),
  nextStep: text.nullable().optional(),
  initialProgress: z
    .object({
      content: text.min(1),
      occurredOn: date.optional(),
    })
    .strict()
    .optional(),
  externalId: short.optional(),
})
export async function fields(tx: Tx, a: Actor, raw: Row, old?: Row) {
  return validateFields(tx, a, base.parse(raw), old)
}

async function validateFields(tx: Tx, a: Actor, input: z.infer<typeof base>, old?: Row) {
  const { ownerId, domainId, submitterId, tagIds, collaboratorIds, stakeholderIds, ...rest } = input
  const domain = domainId === undefined ? old?.domainId : domainId
  const owner = ownerId === undefined ? old?.ownerId : ownerId
  const manager = old ? canManageRequirement(a, old) : a.manager
  if (a.agent)
    allow(
      inDomain(a, domain) &&
        !ownerId &&
        !collaboratorIds &&
        !stakeholderIds &&
        ['evaluationSummary', 'risk', 'riskDesc', 'workload', 'nextFollowUpAt'].every((k) => !(k in rest)),
    )
  else if (manager) {
    if (domainId !== undefined && (!old || String(domainId) !== String(old.domainId)))
      allow(a.manager && inDomain(a, domain))
    if (old && (collaboratorIds || 'nextFollowUpAt' in rest)) allow(leads(a, old))
  } else {
    allow(!old || (String(old.submitterId) === a.id && old.status === 'PENDING'))
    const permitted = [
      'title',
      'description',
      'goal',
      'remark',
      'submitterName',
      'expectedOnlineDate',
      'type',
      'priority',
      'tagIds',
      ...(!old || !old.domainId ? ['domainId'] : []),
      ...(!old ? ['nextFollowUpAt'] : []),
    ]
    allow(Object.keys(input).every((k) => permitted.includes(k)))
  }
  if (domainId) need(await tx.domain.count({ where: { id: BigInt(domainId), active: true } }), '板块不可用')
  if (rest.type) {
    // 需求类型按编码存储，没有外键，保存期间防止字典项被并发删除。
    const types = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM reqstack_dictionary_item
      WHERE kind = 'type' AND code = ${rest.type} AND active = 1 FOR SHARE`
    need(types.length, '类型不可用')
  }
  if (tagIds)
    need(
      (await tx.tag.count({ where: { id: { in: tagIds.map(BigInt) }, active: true } })) === tagIds.length,
      '标签不可用',
    )
  if (owner) {
    const u = found(
      await tx.user.findFirst({
        where: { id: BigInt(owner), active: true },
        include: includeUser,
      }),
    )
    need(canOwnRequirement(profile(u), domain), '负责人未获该板块授权')
  }
  const data: Prisma.RequirementUncheckedUpdateInput = { ...rest }
  if (ownerId !== undefined) data.ownerId = ownerId ? BigInt(ownerId) : null
  if (domainId !== undefined) data.domainId = domainId ? BigInt(domainId) : null
  // 普通用户代录时始终绑定本人。管理人员和外部接口仍可只传姓名，记录无账号需求。
  if (!old && !a.agent && submitterId === undefined && (!manager || !rest.submitterName)) {
    data.submitterId = BigInt(a.id)
    data.submitterName = rest.submitterName ?? a.name
  } else if (submitterId) {
    const u = found(
      await tx.user.findFirst({
        where: { id: BigInt(submitterId), active: true },
        select: { id: true, name: true },
      }),
    )
    data.submitterId = u.id
    if (old?.submitterId !== u.id || rest.submitterName !== undefined)
      data.submitterName = rest.submitterName ?? u.name
  } else if (submitterId === null) {
    data.submitterId = null
    data.submitterName = rest.submitterName ?? null
  } else if (old?.submitterId && rest.submitterName === null) {
    // 仅清空姓名时恢复账号姓名，不改变原有授权。
    data.submitterName = found(
      await tx.user.findUnique({ where: { id: old.submitterId }, select: { name: true } }),
    ).name
  }
  if (tagIds)
    data.tags = {
      ...(old ? { deleteMany: {} } : {}),
      create: tagIds.map((v) => ({ tag: { connect: { id: BigInt(v) } } })),
    }
  const participants: { kind: string; userId: bigint }[] = [],
    replace: string[] = []
  for (const [kind, list] of [
    ['collaborator', collaboratorIds],
    ['stakeholder', stakeholderIds],
  ] as const) {
    if (!list) continue
    const count = await tx.user.count({
      where: {
        active: true,
        id: { in: list.map(BigInt) },
      },
    })
    need(count === list.length, '参与人不可用')
    replace.push(kind)
    for (const userId of list) participants.push({ kind, userId: BigInt(userId) })
  }
  if (replace.length)
    data.participants = { ...(old ? { deleteMany: { kind: { in: replace } } } : {}), create: participants }
  return data
}
export async function prepare(tx: Tx, a: Actor, body: Row) {
  const { originalContent, externalId, nextStep, initialProgress, ...input } = create.parse(body)
  const data = await validateFields(tx, a, input)
  return {
    ...data,
    originalContent,
    externalId,
    title: input.title,
    ...(nextStep === undefined ? {} : { nextStep: nextStep || null }),
    initialProgress,
  }
}
export const analysis = z
  .object({
    analysisId: short,
    sourceVersion: version,
    schemaVersion: z.literal('1.0'),
    summary: text.optional(),
    goals: z.array(text).optional(),
    suggestedTitle: short.optional(),
    priorityBasis: text.optional(),
    workloadBasis: text.optional(),
    sources: z.array(text).optional(),
    similar: z.array(z.object({ reqNo: short, reason: text })).optional(),
    businessDomain: short.optional(),
    requirementType: short.optional(),
    risk: z.object({ level: risk, description: text.optional() }).passthrough().optional(),
    estimatedWorkload: z.number().nonnegative().optional(),
    suggestedPriority: priority.optional(),
    evaluation: text.optional(),
  })
  .passthrough()
