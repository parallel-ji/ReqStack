import { ConflictException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { permissionLabels, type Row } from '../../../packages/shared'
import { db, found, need, short, type Tx } from './core'

export const ROLE_PERMISSIONS = Object.keys(permissionLabels)
export const BUILTIN_ADMIN_ROLE = 'ADMIN'
const roleInclude = {
  permissions: { include: { permission: { select: { code: true } } } },
  _count: { select: { users: true } },
} satisfies Prisma.RoleInclude
type RoleWithRelations = Prisma.RoleGetPayload<{ include: typeof roleInclude }>
type RoleDb = Tx | typeof db

export type RoleView = {
  code: string
  name: string
  color: string | null
  sort: number
  active: boolean
  builtin: boolean
  permissions: string[]
  userCount: number
  loginReferenced: boolean
}

const hasAdminRole = (role: RoleWithRelations) =>
  role.permissions.some((p) => p.permission.code === 'admin')

export async function loginRoleReferences(tx: RoleDb = db) {
  const providers = await tx.authProvider.findMany({ select: { config: true } })
  const codes = new Set<string>()
  for (const provider of providers) {
    const list = (provider.config as any)?.provisioning?.defaultRoles
    if (Array.isArray(list))
      for (const code of list) if (typeof code === 'string') codes.add(code)
  }
  return codes
}

function roleView(role: RoleWithRelations, referenced: Set<string>): RoleView {
  return {
    code: role.code,
    name: role.name,
    color: role.color,
    sort: role.sort,
    active: role.active,
    builtin: role.builtin,
    permissions: ROLE_PERMISSIONS.filter((code) =>
      role.permissions.some((permission) => permission.permission.code === code),
    ),
    userCount: role._count.users,
    loginReferenced: referenced.has(role.code),
  }
}

export async function listRoles(tx: RoleDb = db) {
  const [rows, referenced] = await Promise.all([
    tx.role.findMany({ include: roleInclude, orderBy: [{ sort: 'asc' }, { code: 'asc' }] }),
    loginRoleReferences(tx),
  ])
  return rows.map((role) => roleView(role, referenced))
}

export async function lockRoleCodes(tx: Tx, codes: string[]) {
  const unique = [...new Set(codes)].sort()
  if (!unique.length) return
  await tx.$queryRaw`SELECT code FROM reqstack_role WHERE code IN (${Prisma.join(unique)}) ORDER BY code FOR UPDATE`
}

export async function validateExistingRoles(
  tx: Tx,
  codes: string[],
  messages: { empty?: string; missing?: string } = {},
) {
  const unique = [...new Set(codes)]
  if (!unique.length) {
    if (messages.empty) need(false, messages.empty)
    return []
  }
  await lockRoleCodes(tx, unique)
  const rows = await tx.role.findMany({ where: { code: { in: unique } }, include: roleInclude })
  const byCode = new Map(rows.map((role) => [role.code, role]))
  need(unique.every((code) => byCode.has(code)), messages.missing ?? '角色不存在，请重新选择')
  return unique.map((code) => byCode.get(code)!)
}

export async function validateActiveRoles(
  tx: Tx,
  codes: string[],
  messages: { empty?: string; missing?: string; inactive?: string } = {},
) {
  const list = await validateExistingRoles(tx, codes, {
    empty: messages.empty,
    missing: messages.missing,
  })
  need(list.every((role) => role.active), messages.inactive ?? '角色已停用，请重新选择')
  return list
}

export async function resolveProvisioningRoles(tx: Tx, codes: string[]) {
  const unique = [...new Set(codes)]
  if (!unique.length) return { ok: false as const, message: '自动开通至少需要选择一个默认角色' }
  await lockRoleCodes(tx, unique)
  const rows = await tx.role.findMany({ where: { code: { in: unique } }, include: roleInclude })
  const byCode = new Map(rows.map((role) => [role.code, role]))
  if (unique.some((code) => !byCode.has(code)))
    return { ok: false as const, message: '自动开通的默认角色不存在，请重新选择' }
  const roles = unique.map((code) => byCode.get(code)!)
  if (roles.some((role) => !role.active))
    return { ok: false as const, message: '自动开通的默认角色已停用，请重新选择' }
  if (roles.some(hasAdminRole))
    return { ok: false as const, message: '自动开通不能选择拥有系统管理权限的角色' }
  return { ok: true as const, roles }
}

async function ensureAdminRemains(tx: Tx) {
  const count = await tx.user.count({
    where: {
      active: true,
      roles: {
        some: {
          role: {
            active: true,
            permissions: { some: { permission: { code: 'admin' } } },
          },
        },
      },
    },
  })
  need(count > 0, '至少保留一个启用且拥有系统管理权限的管理员账号')
}

const roleColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/i, '显示颜色格式不正确')
  .nullable()

export async function saveRole(body: Row) {
  const code = body.code ? z.string().trim().min(1).max(191).parse(body.code) : undefined
  const name = short.parse(body.name)
  const color = roleColor.parse(body.color || null)?.toLowerCase() ?? null
  const sort = z.coerce.number().int().min(0).max(100000).default(0).parse(body.sort ?? 0)
  const active = z.boolean().default(true).parse(body.active)
  const requested = z.array(z.string()).min(1, '至少选择一个权限').parse(body.permissions)
  need(
    requested.every((permission) => Object.hasOwn(permissionLabels, permission)),
    '权限项不正确',
  )
  const permissions = ROLE_PERMISSIONS.filter((permission) => requested.includes(permission))
  return db.$transaction(async (tx) => {
    const duplicate = await tx.role.findFirst({
      where: { name, ...(code ? { code: { not: code } } : {}) },
      select: { code: true },
    })
    need(!duplicate, '角色名称已存在')
    if (code) {
      await lockRoleCodes(tx, [code])
      const existing = found(await tx.role.findUnique({ where: { code }, include: roleInclude }))
      if (existing.code === BUILTIN_ADMIN_ROLE) {
        need(active, '管理员角色不能停用')
        need(permissions.includes('admin'), '管理员角色必须保留系统管理权限')
      }
      if (existing.active && !active)
        need(existing._count.users === 0, '该角色仍分配给用户，请先调整用户角色后再停用')
      const references = await loginRoleReferences(tx)
      if (references.has(code) && !active)
        need(false, '该角色仍被登录方式的自动开通配置引用，无法停用')
      if (references.has(code) && permissions.includes('admin'))
        need(false, '该角色被登录方式的自动开通配置引用，不能授予系统管理权限')
      await tx.role.update({
        where: { code },
        data: { name, color, sort, active },
      })
      await tx.permissionRole.deleteMany({ where: { roleCode: code } })
      await tx.permissionRole.createMany({
        data: permissions.map((permission) => ({ permissionCode: permission, roleCode: code })),
      })
      const result = found(await tx.role.findUnique({ where: { code }, include: roleInclude }))
      await ensureAdminRemains(tx)
      return roleView(result, references)
    }
    const created = await tx.role.create({
      data: { code: randomUUID(), name, color, sort, active, builtin: false },
    })
    await tx.permissionRole.createMany({
      data: permissions.map((permission) => ({
        permissionCode: permission,
        roleCode: created.code,
      })),
    })
    const result = found(
      await tx.role.findUnique({ where: { code: created.code }, include: roleInclude }),
    )
    await ensureAdminRemains(tx)
    return roleView(result, new Set())
  })
}

export async function deleteRole(rawCode: string) {
  const code = z.string().trim().min(1).max(191).parse(rawCode)
  return db.$transaction(async (tx) => {
    await lockRoleCodes(tx, [code])
    const existing = found(
      await tx.role.findUnique({ where: { code }, include: { _count: { select: { users: true } } } }),
    )
    need(!existing.builtin, '内置角色不能删除，可以改为停用')
    if (existing._count.users)
      throw new ConflictException('该角色仍分配给用户，请先调整用户角色后再删除')
    if ((await loginRoleReferences(tx)).has(code))
      throw new ConflictException('该角色仍被登录方式的自动开通配置引用，无法删除')
    await tx.role.delete({ where: { code } })
    return true
  })
}

type OwnerCandidate = {
  global: boolean
  domains: Array<{ id: bigint } | string | bigint>
  permissions: string[]
}

function ownerEligible(user: OwnerCandidate, domain?: unknown, anyDomain = false) {
  if (user.permissions.includes('admin') || user.permissions.includes('handle_own')) return true
  if (!user.permissions.includes('manage')) return false
  if (user.global) return true
  const domains = user.domains.map((item) =>
    typeof item === 'object' && item !== null ? item.id : item,
  )
  if (anyDomain) return domains.length > 0
  return domain != null && domains.some((item) => String(item) === String(domain))
}

export const canOwnRequirement = (user: OwnerCandidate, domain: unknown) =>
  ownerEligible(user, domain)
export const canOwnAnyRequirement = (user: OwnerCandidate) => ownerEligible(user, undefined, true)
