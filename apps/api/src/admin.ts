import {
  Body,
  Inject,
  Controller,
  Delete,
  Get,
  Post,
  UseGuards,
  UnauthorizedException,
  ForbiddenException,
  Param,
  Query,
  HttpException,
  ConflictException,
} from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Prisma } from '@prisma/client'
import { compare, hash } from 'bcryptjs'
import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { Row, scopes, completionFields, workflowDefaults, workflow } from '../../../packages/shared'
import {
  Actor,
  allow,
  Current,
  db,
  digest,
  found,
  Guard,
  human,
  id,
  ids,
  includeUser,
  jwt,
  need,
  profile,
  short,
} from './core'
import { AiService } from './ai'
import { AuthService, providerTypes } from './auth/service'
import { secretsReady } from './secrets'
import { config } from './requirement-view'
import { checkDomainScope, deleteDirectory } from './directory'
import {
  canOwnAnyRequirement,
  deleteRole,
  listRoles,
  saveRole,
  validateActiveRoles,
  validateExistingRoles,
} from './roles'
const failures = new Map<string, { count: number; until: number }>()
@Controller('auth')
export class Login {
  constructor(@Inject(AuthService) private auth: AuthService) {}
  @Post('login') async login(@Body() b: Row) {
    if (!(await this.auth.settings()).localEnabled)
      throw new ForbiddenException('系统已关闭账号密码登录，请使用其他登录方式')
    const username = short.parse(b.username),
      password = z.string().max(128).parse(b.password)
    const key = username.toLowerCase()
    const item = failures.get(key)
    if (item && item.until > Date.now() && item.count >= 10)
      throw new HttpException('登录失败次数过多，请稍后重试', 429)
    const u = await db.user.findUnique({ where: { username } })
    if (!u?.active || !u.password || !(await compare(password, u.password))) {
      failures.set(
        key,
        item && item.until > Date.now()
          ? { ...item, count: item.count + 1 }
          : { count: 1, until: Date.now() + 60000 },
      )
      throw new UnauthorizedException('账号或密码不正确')
    }
    failures.delete(key)
    return {
      token: jwt.sign({ sub: String(u.id), session: u.session, via: 'local' }, { expiresIn: '12h' }),
    }
  }
}
const adminUserInclude = {
  ...includeUser,
  roles: {
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  },
  identities: true,
} satisfies Prisma.UserInclude
const connects = (list: string[]) => list.map((id) => ({ id: BigInt(id) }))
const fresh = () => 'rs_' + randomBytes(32).toString('hex')
const userView = (u: any) => {
  const p = profile(u)
  return {
    ...p,
    inactiveRoles: u.roles.filter((r: any) => !r.role.active).map((r: any) => r.role.code),
    canOwn: canOwnAnyRequirement(p),
    hasPassword: !!u.password,
    identities: u.identities.map((i: any) => ({
      id: String(i.id),
      providerId: String(i.providerId),
      subject: i.subject,
      email: i.email,
      lastLoginAt: i.lastLoginAt,
    })),
  }
}
@ApiBearerAuth()
@ApiTags('系统与账号')
@UseGuards(Guard)
@Controller()
export class Admin {
  constructor(
    @Inject(AiService) private ai: AiService,
    @Inject(AuthService) private auth: AuthService,
  ) {}
  @Get('meta') async meta(@Current() a: Actor) {
    scopeMeta(a)
    const domains = await db.domain.findMany({
      where: a.agent && !a.global ? { id: { in: a.domains.map(BigInt) } } : {},
    })
    const dict = await db.dictionary.findMany({ orderBy: { sort: 'asc' } }),
      tags = await db.tag.findMany()
    if (a.agent) return { domains, tags, dict }
    const users = await db.user.findMany({ include: adminUserInclude })
    const filters = await db.filter.findMany({ where: { userId: BigInt(a.id) } })
    return {
      me: a,
      ai: await this.ai.status(),
      users: users
        .map(userView)
        .map((p) =>
          a.admin ? p : { id: p.id, name: p.name, active: p.active, roles: p.roles, canOwn: p.canOwn },
        ),
      roles: await listRoles(),
      domains,
      tags,
      dict,
      filters,
      config: await config(),
      loginVia: a.via,
      logoutUrl: await this.auth.logoutUrl(a.via),
    }
  }
  @Post('auth/password') async password(@Current() a: Actor, @Body() b: Row) {
    human(a)
    const u = found(await db.user.findUnique({ where: { id: BigInt(a.id) } }))
    if (u.password) allow(await compare(short.parse(b.old), u.password))
    await db.user.update({
      where: { id: u.id },
      data: {
        password: await hash(z.string().min(12).max(64).parse(b.password), 12),
        session: { increment: 1 },
      },
    })
    return true
  }
  @Get('admin/auth-settings') async authSettings(@Current() a: Actor) {
    allow(a.admin)
    return this.auth.settings()
  }
  @Post('admin/auth-settings') async saveAuthSettings(@Current() a: Actor, @Body() b: Row) {
    allow(a.admin)
    return this.auth.saveSettings(b)
  }
  @Get('admin/auth-providers') async authProviders(@Current() a: Actor) {
    allow(a.admin)
    return {
      types: providerTypes,
      secretsReady: secretsReady(),
      providers: await this.auth.providers(),
    }
  }
  @Post('admin/auth-providers') async saveAuthProvider(@Current() a: Actor, @Body() b: Row) {
    allow(a.admin)
    return this.auth.saveProvider(b)
  }
  @Post('admin/auth-providers/:id/check') async checkAuthProvider(
    @Current() a: Actor,
    @Param('id') pid: string,
  ) {
    allow(a.admin)
    return this.auth.checkProvider(pid)
  }
  @Post('admin/auth-identity') async bindIdentity(@Current() a: Actor, @Body() b: Row) {
    allow(a.admin)
    human(a)
    return this.auth.bindIdentity(b)
  }
  @Post('filters') async filters(@Current() a: Actor, @Body() b: Row) {
    human(a)
    const userId = BigInt(a.id),
      name = short.parse(b.name)
    if (b.remove) return db.filter.deleteMany({ where: { name, userId } })
    const criteria = z.record(z.string()).parse(b.criteria)
    return db.filter.upsert({
      where: { userId_name: { userId, name } },
      create: { userId, name, criteria },
      update: { criteria },
    })
  }
  @Post('admin/users/batch-roles')
  async batchRoles(@Current() a: Actor, @Body() b: Row) {
    allow(a.admin)
    const parsed = z
      .object({
        ids: z
          .array(id)
          .min(1, '请选择用户')
          .max(200, '一次最多调整 200 个用户')
          .transform((v) => [...new Set(v)]),
        operation: z.enum(['add', 'remove', 'replace'], {
          errorMap: () => ({ message: '调整方式不正确' }),
        }),
        roles: z
          .array(short)
          .min(1, '请选择角色')
          .transform((v) => [...new Set(v)]),
      })
      .parse(b)
    need(!parsed.ids.includes(a.id), '不能调整当前登录管理员自己的角色')
    const targets = parsed.ids.map((value) => BigInt(value)).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))
    return db.$transaction(async (tx) => {
      if (parsed.operation === 'remove')
        await validateExistingRoles(tx, parsed.roles, {
          empty: '请选择角色',
          missing: '所选角色不存在，请重新选择',
        })
      else
        await validateActiveRoles(tx, parsed.roles, {
          empty: '请选择角色',
          missing: '所选角色不存在，请重新选择',
          inactive: '所选角色已停用，请重新选择',
        })
      await tx.$queryRaw`SELECT id FROM reqstack_user WHERE id IN (${Prisma.join(targets)}) ORDER BY id FOR UPDATE`
      const users = await tx.user.findMany({
        where: { id: { in: targets } },
        select: { id: true, roles: { select: { roleCode: true } } },
      })
      need(users.length === targets.length, '所选用户不存在，请刷新后重试')
      const changes: { id: bigint; roles: string[] }[] = []
      for (const user of users) {
        const current = user.roles.map((role) => role.roleCode)
        const next =
          parsed.operation === 'add'
            ? [...new Set([...current, ...parsed.roles])]
            : parsed.operation === 'remove'
              ? current.filter((code) => !parsed.roles.includes(code))
              : parsed.roles
        need(next.length > 0, '调整后每个用户至少保留一个角色')
        const currentSet = new Set(current),
          nextSet = new Set(next)
        if (currentSet.size !== nextSet.size || [...nextSet].some((code) => !currentSet.has(code)))
          changes.push({ id: user.id, roles: next })
      }
      for (const change of changes)
        await tx.user.update({
          where: { id: change.id },
          data: {
            session: { increment: 1 },
            roles: {
              deleteMany: {},
              create: change.roles.map((code) => ({ role: { connect: { code } } })),
            },
          },
        })
      return { updated: changes.length, skipped: targets.length - changes.length }
    })
  }
  @Get('admin/:resource') async list(
    @Current() a: Actor,
    @Param('resource') resource: string,
    @Query() q: Row,
  ) {
    allow(a.admin)
    const page = z.coerce
      .number()
      .int()
      .positive()
      .parse(q.page || 1)
    if (resource === 'tokens') return db.token.findMany({ omit: { digest: true }, orderBy: { id: 'desc' } })
    if (resource === 'logs')
      return {
        items: await db.requestLog.findMany({ orderBy: { id: 'desc' }, skip: (page - 1) * 50, take: 50 }),
        total: await db.requestLog.count(),
      }
    if (resource === 'roles') return listRoles()
    if (resource === 'users')
      return (await db.user.findMany({ include: adminUserInclude })).map(userView)
    need(false)
  }
  @Delete('admin/:resource/:id')
  async remove(@Current() a: Actor, @Param('resource') resource: string, @Param('id') target: string) {
    allow(a.admin)
    if (resource === 'roles') return deleteRole(target)
    if (resource === 'users') return deleteUser(a, BigInt(id.parse(target)))
    return deleteDirectory(resource, BigInt(id.parse(target)))
  }
  @Post('admin/:resource') async save(
    @Current() a: Actor,
    @Param('resource') resource: string,
    @Body() b: Row,
  ) {
    allow(a.admin)
    if (resource === 'roles') return saveRole(b)
    const target = b.id ? BigInt(id.parse(b.id)) : undefined
    const active = z.boolean().default(true).parse(b.active)
    if (resource === 'workflow') {
      const allowed = Object.keys(completionFields)
      const rules = z
        .object({
          ...Object.fromEntries(Object.keys(workflowDefaults).map((k) => [k, z.boolean()])),
          requiredFields: z
            .array(z.string().refine((k) => allowed.includes(k), '未知必填字段'))
            .max(allowed.length),
        })
        .strict()
        .parse(b)
      const entries = [
        ...Object.keys(workflowDefaults).map((k) => [k, Number(b[k])] as const),
        ...allowed.map((k) => ['field.' + k, Number(rules.requiredFields.includes(k))] as const),
      ]
      await db.$transaction(
        entries.map(([name, value]) => {
          const key = 'workflow.' + name
          return db.config.upsert({ where: { key }, create: { key, value }, update: { value } })
        }),
      )
      return workflow(await config())
    }
    if (resource === 'config') {
      const range = z.number().int().min(1).max(365)
      const settings = z.object({ stale: range, soon: range }).parse(b)
      await db.$transaction(
        Object.entries(settings).map(([key, value]) => db.config.update({ where: { key }, data: { value } })),
      )
      return true
    }
    if (resource === 'tokens') {
      const token = fresh(),
        hashValue = digest(token)
      if (target) {
        await db.token.update({
          where: { id: target },
          data: b.rotate ? { digest: hashValue, active: true } : { active: false },
        })
        return b.rotate ? { token } : true
      }
      const data = {
        name: short.parse(b.name),
        digest: hashValue,
        global: z.boolean().default(false).parse(b.global),
        domains: ids.default([]).parse(b.domains),
        scopes: z.array(short).min(1).parse(b.scopes),
        expiresAt: z.coerce.date().parse(b.expiresAt),
      }
      need(
        data.expiresAt > new Date() &&
          data.scopes.every((s) => scopes.includes(s)) &&
          (data.global || data.domains.length),
        '请检查密钥有效期、权限及板块',
      )
      await db.$transaction(async (tx) => {
        await checkDomainScope(tx, data.domains)
        await tx.token.create({ data })
      })
      return { token }
    }
    const name = short.parse(b.name)
    if (resource === 'users') {
      need(target !== BigInt(a.id), '不能在此修改当前管理员')
      const list = z
        .array(short)
        .min(1)
        .transform((v) => [...new Set(v)])
        .parse(b.roles)
      const roleRefs = list.map((code) => ({ code })),
        domains = connects(ids.default([]).parse(b.domains))
      const data = { name, active, global: z.boolean().default(false).parse(b.global) }
      const email =
        b.email === undefined
          ? undefined
          : !b.email
            ? null
            : z.string().trim().toLowerCase().email().max(191).parse(b.email)
      const password = b.password ? await hash(z.string().min(12).max(64).parse(b.password), 12) : undefined
      if (!target) need(password, '请设置初始密码')
      await db.$transaction(async (tx) => {
        await validateActiveRoles(tx, list, {
          empty: '请选择角色',
          missing: '所选角色不存在，请重新选择',
          inactive: '所选角色已停用，请重新选择',
        })
        if (target)
          await tx.user.update({
            where: { id: target },
            data: {
              ...data,
              ...(email !== undefined ? { email } : {}),
              password,
              session: { increment: 1 },
              roles: {
                deleteMany: {},
                create: roleRefs.map(({ code }) => ({ role: { connect: { code } } })),
              },
              domains: {
                deleteMany: {},
                create: domains.map(({ id }) => ({ domain: { connect: { id } } })),
              },
            },
          })
        else
          await tx.user.create({
            data: {
              ...data,
              email: email ?? null,
              password: password!,
              username: short.parse(b.username),
              roles: { create: roleRefs.map(({ code }) => ({ role: { connect: { code } } })) },
              domains: {
                create: domains.map(({ id }) => ({ domain: { connect: { id } } })),
              },
            },
          })
      })
      return true
    }
    if (resource === 'domains')
      return target
        ? db.domain.update({ where: { id: target }, data: { name, active } })
        : db.domain.create({ data: { name, active } })
    if (resource === 'tags')
      return target
        ? db.tag.update({ where: { id: target }, data: { name, active } })
        : db.tag.create({ data: { name, active } })
    if (resource === 'dict') {
      const data = {
        name,
        active,
        color: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .nullish()
          .parse(b.color || null),
        sort: z.number().int().default(0).parse(b.sort),
      }
      if (target) {
        const old = found(await db.dictionary.findUnique({ where: { id: target } }))
        if (old.kind === 'completion') {
          return db.$transaction(async (tx) => {
            const rows = await tx.$queryRaw<
              { id: bigint }[]
            >`SELECT id FROM reqstack_dictionary_item WHERE kind='completion' AND active=1 FOR UPDATE`
            need(active || rows.some((i) => i.id !== target), '至少保留一个启用的完成类型')
            return tx.dictionary.update({
              where: { id: target },
              data: { ...data, delivery: z.boolean().optional().parse(b.delivery) },
            })
          })
        }
        need(active || old.kind === 'type', '固定字典不可停用')
        return db.dictionary.update({ where: { id: target }, data })
      }
      const kind = z.enum(['type', 'completion']).default('type').parse(b.kind)
      return db.dictionary.create({
        data: {
          ...data,
          kind,
          delivery: kind === 'completion' && z.boolean().default(false).parse(b.delivery),
          code: randomUUID(),
        },
      })
    }
    need(false)
  }
}
function scopeMeta(a: Actor) {
  allow(!a.agent || a.scopes.includes('read') || a.scopes.includes('create'))
}
async function deleteUser(actor: Actor, target: bigint) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM \`reqstack_user\` WHERE id = ${target} FOR UPDATE`
    const user = found(await tx.user.findUnique({ where: { id: target } }))
    need(String(target) !== actor.id, '不能删除当前登录账号')
    need(!user.active, '仅可删除已停用的用户，请先停用该账号')
    const owned = await tx.requirement.count({
      where: { OR: [{ submitterId: target }, { ownerId: target }] },
    })
    if (owned)
      throw new ConflictException(
        '该用户仍是需求提报人或负责人（含回收站），无法删除。请先调整相关需求，或保持停用。',
      )
    if (await tx.participant.count({ where: { userId: target } }))
      throw new ConflictException('该用户仍是需求参与人，无法删除。请先调整相关需求，或保持停用。')
    await tx.reportRevision.deleteMany({ where: { report: { userId: target } } })
    await tx.report.deleteMany({ where: { userId: target } })
    await tx.reportSchedule.deleteMany({ where: { userId: target } })
    await tx.notification.deleteMany({ where: { userId: target } })
    await tx.filter.deleteMany({ where: { userId: target } })
    await tx.loginTicket.deleteMany({ where: { userId: target } })
    await tx.userIdentity.deleteMany({ where: { userId: target } })
    await tx.user.delete({ where: { id: target } })
    return true
  })
}
