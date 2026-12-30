import 'dotenv/config'
import { PrismaClient, Prisma } from '@prisma/client'
import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
  createParamDecorator,
  ExecutionContext,
  CanActivate,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Request } from 'express'
import { Row } from '../../../packages/shared'
export const db = new PrismaClient()
export const json = (v: any) =>
  JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x)))
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export const need = (ok: unknown, m = '参数不正确') => {
  if (!ok) throw new BadRequestException(m)
}
export const allow = (ok: unknown) => {
  if (!ok) throw new ForbiddenException('没有操作权限')
}
export const found = <T>(o: T | null): T => {
  if (!o) throw new NotFoundException('记录不存在或无权访问')
  return o
}
export const conflict = () => {
  throw new ConflictException('记录已变化或请求重复，请刷新后重试')
}
export const id = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((s) => s.length < 19 || s <= '9223372036854775807')
export const ids = z
  .array(id)
  .max(100)
  .transform((v) => [...new Set(v)])
export const short = z.string().trim().min(1).max(180)
export const date = z.string().date()
export const version = z.number().int().positive()
export const jwt = new JwtService({ secret: process.env.JWT_SECRET })
export const includeUser = {
  roles: {
    where: { role: { active: true } },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  },
  domains: true,
}
export const profile = (u: Prisma.UserGetPayload<{ include: typeof includeUser }>) => {
  const activeRoles = u.roles.filter((r) => r.role.active)
  return {
    id: String(u.id),
    username: u.username,
    name: u.name,
    email: u.email,
    active: u.active,
    global: u.global,
    roles: activeRoles.map((r) => r.role.code),
    permissions: [
      ...new Set(activeRoles.flatMap((r) => r.role.permissions.map((p) => p.permission.code))),
    ],
    domains: u.domains.map((d) => String(d.domainId)),
  }
}
export const capabilities = (p: { global: boolean; permissions: string[] }) => {
  const admin = p.permissions.includes('admin'),
    manager = admin || p.permissions.includes('manage')
  return {
    admin,
    manager,
    global: admin || (manager && p.global),
    viewAll: admin || p.permissions.includes('view_all'),
    handleOwn: p.permissions.includes('handle_own'),
  }
}
export type Actor = {
  id: string
  name: string
  key: string
  global: boolean
  domains: string[]
  permissions: string[]
  agent: boolean
  admin: boolean
  manager: boolean
  viewAll: boolean
  handleOwn: boolean
  scopes: string[]
  via?: string
}
export function userActor(user: Parameters<typeof profile>[0], via?: string): Actor {
  const p = profile(user)
  return { ...p, ...capabilities(p), key: 'user:' + p.id, agent: false, scopes: [], via }
}
export type Authed = Request & { actor: Actor; requestId: string }
export const Current = createParamDecorator(
  (_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Authed>().actor,
)
export const human = (a: Actor) => allow(!a.agent)
export function scope(a: Actor, s: string) {
  if (a.agent) allow(a.scopes.includes(s))
}
export class Guard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Authed>()
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
    if (!token) throw new UnauthorizedException('请先登录')
    if (token.startsWith('rs_')) {
      const t = await db.token.findUnique({ where: { digest: digest(token) } })
      if (!t?.active || t.expiresAt <= new Date()) throw new UnauthorizedException('密钥失效')
      req.actor = {
        id: '',
        key: 'token:' + t.id,
        name: t.name,
        global: t.global,
        domains: t.domains as string[],
        agent: true,
        admin: false,
        manager: false,
        viewAll: false,
        handleOwn: false,
        permissions: [],
        scopes: t.scopes as string[],
      }
    } else {
      let payload
      try {
        payload = jwt.verify(token)
      } catch {
        throw new UnauthorizedException('登录已过期')
      }
      const u = await db.user.findUnique({ where: { id: BigInt(payload.sub) }, include: includeUser })
      if (!u?.active || u.session !== payload.session) throw new UnauthorizedException('账号或会话已失效')
      req.actor = userActor(u, typeof payload.via === 'string' ? payload.via : 'local')
    }
    return true
  }
}
export const inDomain = (a: Actor, d: unknown) => a.global || a.domains.includes(String(d))
export const manage = (a: Actor, r: Row) => a.manager && inDomain(a, r.domainId)
export const owns = (a: Actor, r: Row) =>
  a.handleOwn && !a.agent && r.ownerId != null && String(r.ownerId) === a.id
export const canManageRequirement = (a: Actor, r: Row) => manage(a, r) || owns(a, r)
export function visible(a: Actor, trash = false): Prisma.RequirementWhereInput {
  if (trash) allow(a.admin)
  // 外部调用方只能按密钥板块取数，不能从代录、提报或参与关系扩展范围。
  const OR: Prisma.RequirementWhereInput[] = []
  if (a.agent || a.manager) OR.push({ domainId: { in: a.domains.map(BigInt) } })
  if (!a.agent)
    OR.push(
      { creator: a.key },
      { submitterId: BigInt(a.id) },
      { participants: { some: { userId: BigInt(a.id) } } },
    )
  return {
    deletedAt: trash ? { not: null } : null,
    ...(a.global || a.viewAll ? {} : { OR }),
  }
}
export type Tx = Prisma.TransactionClient
export const author = (a: Actor) => ({ actor: a.key, actorName: a.name })
export async function replay(
  a: Actor,
  action: string,
  key: string | undefined,
  body: unknown,
  fn: (tx: Tx) => Promise<any>,
) {
  const hash = key && digest(JSON.stringify([a.key, action, key])),
    fingerprint = digest(JSON.stringify(body))
  const prior = async () => {
    if (!hash) return
    const record = await db.replay.findUnique({ where: { key: hash } })
    if (record) {
      if (record.digest !== fingerprint) conflict()
      const result = json(record.result)
      const list = Array.isArray(result) ? result : [result]
      const reqIds = list.map((v) => BigInt(v.reqId ?? v.id))
      allow((await db.requirement.count({ where: { ...visible(a), id: { in: reqIds } } })) === reqIds.length)
      // 重放旧响应前重新确认内部字段的当前授权，防止角色降级后读取缓存快照。
      const internal = list.filter((v) => v.canManage)
      if (internal.length && !a.global) {
        const ids = internal.map((v) => BigInt(v.id))
        const current = await db.requirement.findMany({
          where: { id: { in: ids } },
          select: { id: true, domainId: true, ownerId: true },
        })
        const rows = new Map(current.map((r) => [String(r.id), r]))
        allow(
          internal.every((v) => {
            const r = rows.get(String(v.id))
            return !!r && canManageRequirement(a, r)
          }),
        )
      }
      // 协同关系可能在重试前被收回，禁止重放包含内部计划的旧响应。
      for (const v of list)
        if (v.canSeeInternal && !v.canManage)
          allow(
            !a.agent &&
              (await db.participant.count({
                where: { reqId: BigInt(v.id), kind: 'collaborator', userId: BigInt(a.id) },
              })),
          )
      return result
    }
  }
  const cached = await prior()
  if (cached) return cached
  try {
    return await db.$transaction(
      async (tx) => {
        const result = json(await fn(tx))
        if (hash) await tx.replay.create({ data: { key: hash, digest: fingerprint, result } })
        return result
      },
      { timeout: 30000 },
    )
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(e.code))
      return (await prior()) ?? conflict()
    throw e
  }
}
