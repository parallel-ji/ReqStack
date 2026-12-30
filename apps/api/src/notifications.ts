import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { Row } from '../../../packages/shared'
import { Actor, Current, Guard, db, found, human, id, visible } from './core'

const filterSchema = z.enum(['all', 'unread'])

function notificationWhere(a: Actor): Prisma.NotificationWhereInput {
  if (a.manager && a.global) return { userId: BigInt(a.id), requirement: visible(a) }
  const inside: Prisma.RequirementWhereInput[] = []
  if (a.manager) inside.push({ domainId: { in: a.domains.map(BigInt) } })
  if (a.handleOwn) inside.push({ ownerId: BigInt(a.id) })
  inside.push({ participants: { some: { kind: 'collaborator', userId: BigInt(a.id) } } })
  return {
    userId: BigInt(a.id),
    AND: [
      { requirement: visible(a) },
      {
        OR: [
          { requirement: { OR: inside } },
          { requirement: { submitterId: BigInt(a.id) }, followUp: { sharedAt: { not: null } } },
        ],
      },
    ],
  }
}

@ApiTags('站内信')
@ApiBearerAuth()
@UseGuards(Guard)
@Controller()
export class Notifications {
  @Get('notifications')
  async list(@Current() a: Actor, @Query() q: Row) {
    human(a)
    const filter = filterSchema.parse(q.filter ?? 'all'),
      page = z.coerce.number().int().min(1).parse(q.page ?? 1),
      pageSize = z.coerce.number().int().min(1).max(100).parse(q.pageSize ?? 20),
      base = notificationWhere(a),
      where: Prisma.NotificationWhereInput = {
        AND: [base, ...(filter === 'unread' ? [{ readAt: null }] : [])],
      }
    const [rows, total, unread] = await Promise.all([
      db.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          reqId: true,
          actorName: true,
          readAt: true,
          createdAt: true,
          requirement: { select: { reqNo: true, title: true } },
          followUp: { select: { occurredOn: true, content: true } },
        },
      }),
      db.notification.count({ where }),
      db.notification.count({ where: { AND: [base, { readAt: null }] } }),
    ])
    return {
      items: rows.map((n) => ({
        id: n.id,
        reqId: n.reqId,
        reqNo: n.requirement.reqNo,
        title: n.requirement.title,
        actorName: n.actorName,
        occurredOn: n.followUp.occurredOn,
        snippet: n.followUp.content.slice(0, 180),
        createdAt: n.createdAt,
        readAt: n.readAt,
      })),
      total,
      unread,
      page,
      pageSize,
    }
  }

  @Get('notifications/count')
  async count(@Current() a: Actor) {
    human(a)
    return {
      unread: await db.notification.count({
        where: { AND: [notificationWhere(a), { readAt: null }] },
      }),
    }
  }

  @Post('notifications/read-all')
  async readAll(@Current() a: Actor) {
    human(a)
    const result = await db.notification.updateMany({
      where: { AND: [notificationWhere(a), { readAt: null }] },
      data: { readAt: new Date() },
    })
    return { count: result.count }
  }

  @Post('notifications/:id/read')
  async read(@Current() a: Actor, @Param('id') rid: string) {
    human(a)
    const n = found(
      await db.notification.findFirst({
        where: { AND: [notificationWhere(a), { id: BigInt(id.parse(rid)) }] },
        select: { id: true, readAt: true },
      }),
    )
    if (n.readAt) return { id: n.id, readAt: n.readAt }
    const readAt = new Date()
    await db.notification.update({ where: { id: n.id }, data: { readAt } })
    return { id: n.id, readAt }
  }
}
